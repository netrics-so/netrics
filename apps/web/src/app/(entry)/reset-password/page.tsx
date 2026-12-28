import type { Metadata } from "next";

import { ResetPasswordForm, ResetLinkUnusable } from "./reset-password-form";
import { getCurrentMe } from "@/lib/current-user";
import { getT } from "@/lib/i18n/server";
import { readResetLink } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("passwordReset");
  return { title: `${t("resetTitle")} · netrics` };
}

/**
 * New password (spec "Forgot password and new password"), reached from
 * the emailed link: the API checks the token and redirects here with
 * `?token=…`, or with `?error=INVALID_TOKEN` for an unknown, used or
 * expired one. Without either it says the page needs the link. Reachable
 * signed out; opened signed in, the form knows the address this browser
 * is signed in as, for its finished state.
 *
 * The URL holds a single-use token: next.config.ts serves this route with
 * `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The token
 * goes from the query to the form's props and from there into the request
 * body only: no link, `next`, storage or attribute of the page repeats it.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{
    token?: string | string[];
    error?: string | string[];
  }>;
}) {
  const link = readResetLink(await searchParams);
  if (link.kind === "ready") {
    const me = await getCurrentMe();
    return (
      <ResetPasswordForm
        token={link.token}
        signedIn={me ? me.user.email : null}
      />
    );
  }
  return <ResetLinkUnusable reason={link.kind} />;
}
