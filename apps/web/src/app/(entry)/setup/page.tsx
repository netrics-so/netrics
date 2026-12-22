import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { SetupForm } from "./setup-form";
import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { getSetupStatus } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { homeHref, loginHref, setupHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("setup");
  return { title: `${t("title")} · netrics` };
}

/**
 * First setup (spec "First setup"): the operator of a new installation
 * with closed sign-up creates the owner account with the setup token,
 * from the URL the API prints in its log (`?token=` prefills the field;
 * with NETRICS_SETUP_TOKEN set the URL has none and it is typed).
 *
 * - Signed in already: `/`. Not needed (an account exists, or sign-up is
 *   open): `/login`, before any form; nothing else about the
 *   installation is said.
 * - An API that cannot be reached while the page renders is the error
 *   state with "Try again", a full load of `/setup` without the token
 *   (the token is put in no link).
 *
 * The URL holds the token: next.config.ts serves this route with
 * `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The
 * token goes from the query to the form's field and from there into the
 * request's `x-netrics-setup-token` header only; success replaces this
 * history entry (setup-form.tsx).
 */
export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const forwarded = forwardedHeaders(await headers());
  if (await getSessionUser(forwarded)) {
    redirect(homeHref());
  }
  const setup = await getSetupStatus().catch(() => null);
  if (!setup) {
    return <EntryUnavailable retryHref={setupHref()} />;
  }
  if (!setup.setupRequired) {
    redirect(loginHref());
  }
  const { token } = await searchParams;
  return <SetupForm initialToken={typeof token === "string" ? token : ""} />;
}
