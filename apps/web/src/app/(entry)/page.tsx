import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ConfirmStep } from "@/components/entry/confirm-step";
import { getSetupStatus, listWorkspaces } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { getCurrentSession } from "@/lib/current-user";
import { loginHref } from "@/lib/entry-links";
import { homeStep } from "@/lib/home-step";
import { getT } from "@/lib/i18n/server";

import { NameWorkspace } from "./name-workspace";

export const dynamic = "force-dynamic";

type Query = Record<string, string | string[] | undefined>;

/**
 * Who is asking, read once for the title and the page, through the one
 * reader that knows three states (`getCurrentSession`, `/v1/me`):
 *
 * - signed out: sign in;
 * - unknown (the API could not be asked): the page fails into the entry
 *   frame's error state on this same URL, with "Try again". It never
 *   counts as signed out, so nothing moves to `/login`, the query
 *   (`?new`, `?oauth`) stays, and the person's notices stay;
 * - signed in: the person, and the headers to forward.
 */
const signedIn = cache(async () => {
  const session = await getCurrentSession();
  if (session.state === "signed-out") redirect(loginHref());
  if (session.state === "unknown")
    throw new Error("The session could not be read.");
  return { me: session.me, forwarded: forwardedHeaders(await headers()) };
});

/** The person's workspaces, read once for the title and the page. */
const ownWorkspaces = cache(async () => {
  const { forwarded } = await signedIn();
  return (await listWorkspaces(forwarded)).workspaces;
});

/**
 * What decides "Confirm your address", read once for the title and the
 * page: the account's address and flag (`/v1/me`) and whether the
 * installation asks for confirmation (the setup status). An API that
 * cannot be asked fails the page, as the workspaces' read does.
 */
const confirmation = cache(async () => {
  const [{ me }, setup] = await Promise.all([signedIn(), getSetupStatus()]);
  return {
    email: me.user.email,
    emailConfirmed: me.user.emailConfirmed,
    emailConfirmation: setup.emailConfirmation,
  };
});

async function step(query: Query) {
  const [workspaces, account] = await Promise.all([
    ownWorkspaces(),
    confirmation(),
  ]);
  return homeStep({ workspaces, query, ...account });
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Query>;
}): Promise<Metadata> {
  const current = await step(await searchParams);
  if (current.kind === "confirm") {
    const confirm = await getT("confirmAddress");
    return { title: `${confirm("title")} · netrics` };
  }
  const t = await getT("home");
  const again = current.kind === "name" && current.again;
  return { title: `${again ? t("newTitle") : t("title")} · netrics` };
}

/**
 * `/` (spec "Name your workspace"): a signed-in person's start. With
 * workspaces it goes on to the first one (carrying `?oauth=`); with
 * `?new`, or without a workspace, it is the entry frame's "Name your
 * workspace" (lib/home-step.ts decides). An account that must confirm its
 * address first sees "Confirm your address" in its place, also with
 * `?new`. Signed out: sign in. An API that cannot be asked: the entry
 * frame's error state on this URL (signedIn above).
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const current = await step(await searchParams);
  if (current.kind === "redirect") redirect(current.to);
  if (current.kind === "confirm") return <ConfirmStep email={current.email} />;
  return (
    <NameWorkspace
      again={current.again}
      back={current.back}
      oauthFailed={current.oauth === "failed"}
    />
  );
}
