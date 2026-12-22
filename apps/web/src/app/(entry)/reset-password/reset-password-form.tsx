"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { PageState } from "@netrics/ui/components/page-state";
import { PasswordInput } from "@netrics/ui/components/password-input";

import { authFailure } from "@/components/entry/auth-failure";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { resetPassword } from "@/lib/auth";
import { forgotPasswordHref, loginHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  PASSWORD_MIN_LENGTH,
  isInvalidTokenError,
  newPasswordProblem,
} from "@/lib/password-reset";

/*
 * New password (spec "Forgot password and new password"): "Choose a new
 * password", one "New password" field (typed once, shown on request, its
 * rule from the start), "Set new password".
 *
 * - The rule is newPasswordProblem's, the API's own: a password it would
 *   refuse is the field's error and no request is sent.
 * - A token the API refuses on submit (used, expired, made up:
 *   isInvalidTokenError) turns the block into "This link no longer works".
 * - 429 (the reset's limit, worded without saying which), the network and
 *   anything else are the Banner; the password is emptied.
 * - Success: "Password changed", "Other sessions were signed out." (the
 *   API deletes every session of the account before it answers), and
 *   "Sign in", which replaces this history entry, so Back does not
 *   return to the used link.
 *
 * The token arrives as a prop (the page's query) and goes into the
 * request's body only: it is never rendered, put in a link, a `next`,
 * storage or a log. `method="post"`: a submit before hydration posts to
 * this page instead of putting the password in the URL.
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const [state, setState] = useState<"form" | "done" | "invalid">("form");

  if (state === "done") return <PasswordChanged />;
  if (state === "invalid") return <ResetLinkUnusable reason="invalid" focus />;
  return (
    <NewPasswordForm
      token={token}
      onDone={() => setState("done")}
      onInvalid={() => setState("invalid")}
    />
  );
}

function NewPasswordForm({
  token,
  onDone,
  onInvalid,
}: {
  token: string;
  onDone: () => void;
  onInvalid: () => void;
}) {
  const locale = useLocale();
  const t = useT("passwordReset");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const form = useEntryForm<"password">({
    clearOnFormError: "password",
    submit: async (data) => {
      const newPassword = String(data.get("password") ?? "");
      const problem = newPasswordProblem(newPassword, locale);
      if (problem) return { field: "password", message: problem };
      let result: Awaited<ReturnType<typeof resetPassword>>;
      try {
        result = await resetPassword({ newPassword, token });
      } catch {
        return { message: errors("network") };
      }
      if (result.error) {
        if (isInvalidTokenError(result.error)) {
          onInvalid();
          return null;
        }
        const { field, message } = authFailure(
          result.error,
          locale,
          "changePassword",
        );
        return field === "password" ? { field, message } : { message };
      }
      onDone();
      return null;
    },
  });

  return (
    <EntryBlock
      title={t("resetTitle")}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="reset-password-form"
        className="flex flex-col gap-5"
      >
        <Field
          label={t("newPassword")}
          description={fields("passwordRule", { count: PASSWORD_MIN_LENGTH })}
          error={form.fieldError("password")}
        >
          <PasswordInput
            name="password"
            autoComplete="new-password"
            revealLabel={entry("showPassword")}
            required
            minLength={PASSWORD_MIN_LENGTH}
            disabled={form.pending}
          />
        </Field>
        <Button type="submit" size="form" loading={form.pending}>
          {form.pending ? t("saving") : t("submit")}
        </Button>
      </form>
    </EntryBlock>
  );
}

function PasswordChanged() {
  const t = useT("passwordReset");
  const router = useRouter();
  const signIn = useRef<HTMLButtonElement>(null);

  // The state takes the focus on its next step.
  useEffect(() => {
    signIn.current?.focus();
  }, []);

  return (
    <PageState
      kind="success"
      headingLevel={1}
      title={t("doneTitle")}
      description={t("doneText")}
      action={
        <Button
          ref={signIn}
          onClick={() => {
            // In place of the used link's entry: Back from sign-in does
            // not return to it.
            router.replace(loginHref());
          }}
        >
          {t("signIn")}
        </Button>
      }
      data-testid="reset-password-done"
    />
  );
}

/**
 * A link that cannot be used: `invalid` (used, expired or made up, from
 * the API's redirect or its answer on submit) or `missing` (the page
 * opened without one). The error state, "Request a new link" and,
 * quieter, "Back to sign in". `focus`: it replaced the form after a
 * submit, so its first way on takes the focus.
 */
export function ResetLinkUnusable({
  reason,
  focus = false,
}: {
  reason: "invalid" | "missing";
  focus?: boolean;
}) {
  const t = useT("passwordReset");
  const requestNew = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (focus) requestNew.current?.focus();
  }, [focus]);

  return (
    <PageState
      kind="error"
      headingLevel={1}
      title={t("invalidTitle")}
      description={reason === "invalid" ? t("invalidLink") : t("missingLink")}
      action={
        <Button asChild>
          <Link ref={requestNew} href={forgotPasswordHref()}>
            {t("requestNew")}
          </Link>
        </Button>
      }
      secondaryAction={
        <Button variant="secondary" asChild>
          <Link href={loginHref()}>{t("backToSignIn")}</Link>
        </Button>
      }
      data-testid="reset-password-invalid"
    />
  );
}
