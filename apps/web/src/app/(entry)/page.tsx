import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ConfirmStep } from "@/components/entry/confirm-step";
import { getSetupStatus, listWorkspaces } from "@/lib/api";
import { getCurrentSession } from "@/lib/current-user";
import { loginHref } from "@/lib/entry-links";
import { homeStep } from "@/lib/home-step";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { NameWorkspace } from "./name-workspace";

export const dynamic = "force-dynamic";

type Query = Record<string, string | string[] | undefined>;

/** The person's workspaces, read once for the title and the page. */
const ownWorkspaces = cache(async () => {
  const { forwarded } = await requireSession();
  return (await listWorkspaces(forwarded)).workspaces;
});

/**
 * What decides "Confirm your address", read once for the title and the
 * page: the account's address and flag (`/v1/me`) and whether the
 * installation asks for confirmation (the setup status). An API that
 * cannot be asked fails the page, as the workspaces' read does.
 */
const confirmation = cache(async () => {
  await requireSession();
  const [session, setup] = await Promise.all([
    getCurrentSession(),
    getSetupStatus(),
  ]);
  if (session.state === "signed-out") redirect(loginHref());
  if (session.state === "unknown")
    throw new Error("The account could not be read.");
  return {
    email: session.me.user.email,
    emailConfirmed: session.me.user.emailConfirmed,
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
 * `?new`. Signed out: sign in.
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
