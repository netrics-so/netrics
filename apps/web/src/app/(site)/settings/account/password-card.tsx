"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { PasswordInput } from "@netrics/ui/components/password-input";

import { changePassword } from "@/lib/auth";
import { authErrorMessage } from "@/lib/auth-errors";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { PASSWORD_MIN_LENGTH, newPasswordProblem } from "@/lib/password-reset";

import { CardBanner, useCardBanner } from "./card-banner";

/*
 * The Password card (spec "Account"): "Current password", "New password"
 * (typed once, its rule under it: newPasswordProblem, the API's own) and
 * "Change password".
 *
 * - The request asks the API to revoke the account's other sessions
 *   (better-auth 1.7.25 `change-password` with `revokeOtherSessions`:
 *   every session of the account is deleted and a new one is set for
 *   this browser in the same answer), so the success notice says so.
 * - A wrong current password is that field's error and takes the focus;
 *   that field is emptied and the new one kept. A new password the rule
 *   refuses (here or by the API) is the new field's; both are kept.
 *   429, an ended session (401), the network and anything else are the
 *   card's error line (card-banner.tsx), which takes the focus; both
 *   fields are emptied (the entry forms' rule).
 * - Success empties both fields and says it in the notice bar.
 * - Typed text is unsaved work: leaving asks first (useLeaveGuard), and
 *   so does signing out (useSignOut).
 *
 * The values are read once from the form into the request's body: never
 * rendered, put in a URL, history state, storage, a `data-` attribute or
 * a log; messages come from the catalogs only. `method="post"`: a submit
 * before hydration posts to this page instead of putting the passwords
 * in the URL.
 */

type PasswordField = "currentPassword" | "newPassword";

export function PasswordCard() {
  const locale = useLocale();
  const t = useT("account");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const common = useT("common");
  const notify = useNotify();
  const banner = useCardBanner("password");
  const form = useRef<HTMLFormElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [fieldError, setFieldError] = useState<{
    field: PasswordField;
    message: string;
    seq: number;
  } | null>(null);
  const [done, setDone] = useState(0);
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });

  // After a field's error is drawn (the fields enabled again): its field.
  useLayoutEffect(() => {
    if (!fieldError) return;
    const control = form.current?.elements.namedItem(fieldError.field);
    if (control instanceof HTMLElement) control.focus();
  }, [fieldError]);

  // After a change: back on the button, which was disabled meanwhile.
  useLayoutEffect(() => {
    if (done > 0) submitButton.current?.focus();
  }, [done]);

  function failField(field: PasswordField, message: string) {
    setFieldError((last) => ({ field, message, seq: (last?.seq ?? 0) + 1 }));
  }

  function readDirty() {
    // The inputs' values, not FormData: a disabled input (while a request
    // runs) is left out of FormData but still holds what was typed.
    const typed = (field: PasswordField) => {
      const control = form.current?.elements.namedItem(field);
      return control instanceof HTMLInputElement && control.value !== "";
    };
    setDirty(typed("currentPassword") || typed("newPassword"));
  }

  /**
   * Empties the named fields (the entry forms' rule: a failure that
   * belongs to no field empties the passwords; a wrong current password
   * empties that one) and counts the unsaved work again, so the leave
   * guard stops asking for a form that is empty.
   */
  function empty(...fields: PasswordField[]) {
    for (const field of fields) {
      const control = form.current?.elements.namedItem(field);
      if (control instanceof HTMLInputElement) control.value = "";
    }
    readDirty();
  }

  /** A failure that belongs to no field: both emptied, the card's line. */
  function failCard(message: string) {
    empty("currentPassword", "newPassword");
    banner.show(message);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const element = event.currentTarget;
    const data = new FormData(element);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    banner.clear();
    setFieldError(null);
    if (currentPassword === "") {
      failField("currentPassword", t("currentPasswordMissing"));
      return;
    }
    const problem = newPasswordProblem(newPassword, locale);
    if (problem) {
      failField("newPassword", problem);
      return;
    }
    running.current = true;
    setPending(true);
    let result: Awaited<ReturnType<typeof changePassword>> | null;
    try {
      result = await changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
    } catch {
      // Deliberately not shown or logged: it may hold what was typed.
      result = null;
    }
    running.current = false;
    setPending(false);
    if (result === null) {
      failCard(errors("network"));
      return;
    }
    const error = result.error;
    if (error) {
      if (error.status === 429) {
        failCard(authErrorMessage(error, locale, "changePassword"));
      } else if (error.status === 401) {
        failCard(errors("sessionExpired"));
      } else if (error.code === "INVALID_PASSWORD") {
        // It must be typed again anyway; the new one is kept.
        empty("currentPassword");
        failField(
          "currentPassword",
          authErrorMessage(error, locale, "changePassword"),
        );
      } else if (
        error.code === "PASSWORD_TOO_SHORT" ||
        error.code === "PASSWORD_TOO_LONG"
      ) {
        failField(
          "newPassword",
          authErrorMessage(error, locale, "changePassword"),
        );
      } else {
        failCard(authErrorMessage(error, locale, "changePassword"));
      }
      return;
    }
    element.reset();
    setDirty(false);
    setDone((count) => count + 1);
    notify({ kind: "success", title: t("passwordChanged") });
  }

  const errorOf = (field: PasswordField) =>
    fieldError?.field === field ? fieldError.message : undefined;

  return (
    <Card title={t("password")} description={t("passwordDescription")}>
      <form
        ref={form}
        method="post"
        noValidate
        aria-busy={pending}
        aria-label={t("password")}
        onSubmit={(event) => void onSubmit(event)}
        onInput={readDirty}
        data-testid="password-form"
        className="flex min-w-0 flex-col gap-5"
      >
        <CardBanner banner={banner} data-testid="password-error" />
        <Field
          label={t("currentPassword")}
          {...(errorOf("currentPassword")
            ? { error: errorOf("currentPassword") }
            : {})}
        >
          <PasswordInput
            name="currentPassword"
            autoComplete="current-password"
            revealLabel={entry("showPassword")}
            required
            disabled={pending}
          />
        </Field>
        <Field
          label={t("newPassword")}
          description={fields("passwordRule", { count: PASSWORD_MIN_LENGTH })}
          {...(errorOf("newPassword") ? { error: errorOf("newPassword") } : {})}
        >
          <PasswordInput
            name="newPassword"
            autoComplete="new-password"
            revealLabel={entry("showPassword")}
            required
            minLength={PASSWORD_MIN_LENGTH}
            disabled={pending}
          />
        </Field>
        <Actions>
          <Button ref={submitButton} type="submit" loading={pending}>
            {pending ? t("changing") : t("changePassword")}
          </Button>
        </Actions>
      </form>
      {leaveDialog}
    </Card>
  );
}
