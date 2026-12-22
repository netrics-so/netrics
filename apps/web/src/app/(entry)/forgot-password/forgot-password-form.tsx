"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PageState } from "@netrics/ui/components/page-state";
import { TextLink } from "@netrics/ui/components/text-link";

import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { requestPasswordReset } from "@/lib/auth";
import { authErrorMessage } from "@/lib/auth-errors";
import { loginHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  RESET_LINK_LIFETIME_HOURS,
  resetPasswordRedirect,
} from "@/lib/password-reset";

/*
 * Forgot password (spec "Forgot password and new password"): Email, "Send
 * reset link", then "Remembered it? Sign in".
 *
 * - After sending, whatever the address: the success state in place of
 *   the block, "Check your inbox" with today's sentence. The API answers
 *   an address without an account as it answers one with an account (200,
 *   same body), and the page reads nothing of the answer but its success:
 *   the state, its text and its timing are the same for both.
 * - "Use another address" brings the form back, empty, with the focus in
 *   Email (a new form: nothing of the last address is kept).
 * - 429 (the reset request's limit, worded without saying which), a
 *   request that fails itself (a server error) and the network are the
 *   Banner; the form and the typed address are kept. A mail that cannot
 *   be sent does not reach the page: the API sends it after its answer,
 *   so the answer is the same and as fast for every address. An address the API cannot read is the Email field's
 *   error. Empty: the field's error, no request.
 *
 * `method="post"`: a submit before hydration posts to this page instead
 * of putting the address in the URL.
 */
export function ForgotPasswordForm() {
  const t = useT("passwordReset");
  const [sent, setSent] = useState(false);
  // Counts the forms shown: a new one after "Use another address".
  const [round, setRound] = useState(0);
  const backToSignIn = useRef<HTMLAnchorElement>(null);

  // The sent state takes the focus on its next step, so the keyboard does
  // not start over at the top of the page.
  useEffect(() => {
    if (sent) backToSignIn.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <PageState
        kind="success"
        headingLevel={1}
        title={t("sentTitle")}
        description={t("sent", { hours: RESET_LINK_LIFETIME_HOURS })}
        action={
          <Button asChild>
            <Link ref={backToSignIn} href={loginHref()}>
              {t("backToSignIn")}
            </Link>
          </Button>
        }
        secondaryAction={
          <Button
            variant="secondary"
            onClick={() => {
              setSent(false);
              setRound((count) => count + 1);
            }}
          >
            {t("anotherAddress")}
          </Button>
        }
        data-testid="forgot-password-sent"
      />
    );
  }

  return (
    <RequestForm
      key={round}
      focusEmail={round > 0}
      onSent={() => setSent(true)}
    />
  );
}

function RequestForm({
  focusEmail,
  onSent,
}: {
  focusEmail: boolean;
  onSent: () => void;
}) {
  const locale = useLocale();
  const t = useT("passwordReset");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusEmail) email.current?.focus();
  }, [focusEmail]);

  const form = useEntryForm<"email">({
    submit: async (data) => {
      const address = String(data.get("email") ?? "").trim();
      if (!address) return { field: "email", message: errors("emailMissing") };
      let result: Awaited<ReturnType<typeof requestPasswordReset>>;
      try {
        result = await requestPasswordReset({
          email: address,
          redirectTo: resetPasswordRedirect(window.location.origin),
        });
      } catch {
        return { message: errors("network") };
      }
      const failure = result.error;
      if (failure) {
        if (failure.status === 429)
          return { message: authErrorMessage(failure, locale) };
        // The body's one value the person typed: the address.
        if (failure.status === 400 && failure.code === "VALIDATION_ERROR")
          return { field: "email", message: errors("invalidEmail") };
        return { message: t("requestFailed") };
      }
      onSent();
      return null;
    },
  });

  return (
    <EntryBlock
      title={t("forgotTitle")}
      description={t("forgotSubtitle")}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
      links={t.rich("remembered", {
        link: (
          <TextLink key="link" asChild>
            <Link href={loginHref()}>{t("signIn")}</Link>
          </TextLink>
        ),
      })}
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="forgot-password-form"
        className="flex flex-col gap-5"
      >
        <Field label={fields("email")} error={form.fieldError("email")}>
          <Input
            ref={email}
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={form.pending}
          />
        </Field>
        <Button type="submit" size="form" loading={form.pending}>
          {form.pending ? t("sending") : t("send")}
        </Button>
      </form>
    </EntryBlock>
  );
}
