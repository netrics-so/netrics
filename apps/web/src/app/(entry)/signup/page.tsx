import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { SignupForm } from "./signup-form";
import { EntryUnavailable } from "@/components/entry/entry-unavailable";
import { getSetupStatus } from "@/lib/api";
import { forwardedHeaders } from "@/lib/api-fetch";
import { homeHref, loginHref, setupHref, signupHref } from "@/lib/entry-links";
import { getT } from "@/lib/i18n/server";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("signup");
  return { title: `${t("title")} · netrics` };
}

/**
 * Create account (spec "Create account"). Signed in already: `/`; while
 * the first setup is pending: `/setup`. Closed sign-up shows no form, only
 * that it is closed and the way to sign in. On an installation that
 * publishes terms (`setup.terms`) the form carries the box.
 */
export default async function SignupPage() {
  const forwarded = forwardedHeaders(await headers());
  if (await getSessionUser(forwarded)) {
    redirect(homeHref());
  }
  const setup = await getSetupStatus().catch(() => null);
  if (!setup) {
    return <EntryUnavailable retryHref={signupHref()} />;
  }
  if (setup.setupRequired) {
    redirect(setupHref());
  }
  if (setup.signup === "closed") {
    const t = await getT("signup");
    return (
      <PageState
        kind="no-access"
        headingLevel={1}
        title={t("closedTitle")}
        description={t("closedText")}
        action={
          <Button asChild>
            <Link href={loginHref()}>{t("signIn")}</Link>
          </Button>
        }
        data-testid="signup-closed"
      />
    );
  }
  return <SignupForm terms={setup.terms} />;
}
