import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { LoginForm } from "./login-form";
import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { getSetupStatus } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { loginHref, setupHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";
import { safeNextPath } from "@/lib/next-path";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("login");
  return { title: `${t("title")} · netrics` };
}

/**
 * Sign in (spec "Sign in"). `?next=` is read once, through safeNextPath:
 * signed in already, the browser goes on to it (or `/`); while the first
 * setup is pending, to `/setup`. An API that cannot be reached while the
 * page renders is the error state in the block, with "Try again".
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const safe = safeNextPath((await searchParams).next);
  const next = safe ?? "/";
  const forwarded = forwardedHeaders(await headers());
  if (await getSessionUser(forwarded)) {
    redirect(next);
  }
  const setup = await getSetupStatus().catch(() => null);
  if (!setup) {
    return (
      <EntryUnavailable retryHref={loginHref(safe ? { next: safe } : {})} />
    );
  }
  if (setup.setupRequired) {
    redirect(setupHref());
  }
  return <LoginForm next={next} signupOpen={setup.signup === "open"} />;
}
