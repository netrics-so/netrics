"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import type { Terms } from "@netrics/contracts";
import { TextLink } from "@netrics/ui/components/text-link";

import {
  AccountBlock,
  type AccountSender,
} from "@/components/entry/account-block";
import { signUp } from "@/lib/auth";
import { homeHref, loginHref } from "@/lib/entry-links";
import { useT } from "@/lib/i18n/client";

/** The sign-up's request: the account and the terms header, nothing else. */
export const sendSignUp: AccountSender = async (account, headers) => {
  const result = await signUp.email(account, { headers });
  return { error: result.error ?? null };
};

/*
 * Create account (spec "Create account"): the account form
 * (components/entry/account-block.tsx) with an address to fill in, under
 * "Create your account", then "Already have an account? Sign in".
 *
 * - Its fields, checks, terms box and failures are AccountBlock's.
 * - Success: `/`, which is "Confirm your address" on an installation
 *   that sends mail and "Name your workspace" on one that does not; this
 *   history entry is replaced.
 */
export function SignupForm({ terms }: { terms: Terms | null }) {
  const t = useT("signup");
  const router = useRouter();
  return (
    <AccountBlock
      title={t("heading")}
      description={t("subtitle")}
      links={t.rich("haveAccount", {
        link: (
          <TextLink key="link" asChild>
            <Link href={loginHref()}>{t("signIn")}</Link>
          </TextLink>
        ),
      })}
      email={null}
      terms={terms}
      send={sendSignUp}
      onCreated={async () => {
        router.replace(homeHref());
        router.refresh();
        return null;
      }}
      submitLabel={t("submit")}
      pendingLabel={t("pending")}
      testId="signup-form"
    />
  );
}
