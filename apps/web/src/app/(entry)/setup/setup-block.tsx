"use client";

import { useRouter } from "next/navigation";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PasswordInput } from "@netrics/ui/components/password-input";

import { authFailure } from "@/components/entry/auth-failure";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { useEntryForm } from "@/components/entry/use-entry-form";
import type { AuthErrorLike } from "@/lib/auth-errors";
import { homeHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { PASSWORD_MIN_LENGTH, newPasswordProblem } from "@/lib/password-reset";

type SetupField = "token" | "name" | "email" | "password";

/** What the first setup sends: the account and the setup token. */
export type SetupRequest = {
  name: string;
  email: string;
  password: string;
  token: string;
};

/**
 * Sends a SetupRequest: resolves with the API's error, or null when the
 * account was created; throws when the API cannot be reached. The page's
 * is sendSetup (setup-form.tsx); the gallery hands a pretend one that
 * sends nothing.
 */
export type SetupSender = (
  request: SetupRequest,
) => Promise<{ error: AuthErrorLike | null }>;

/*
 * First setup (spec "First setup"): "Set up netrics", the setup token
 * (a PasswordInput with autocomplete off, prefilled from `?token=`, the
 * hint where to find it as its description), Name, Email, Password (a
 * new one, typed once, its rule from the start), "Create owner account".
 * No terms box: the operator publishes the terms, and the server exempts
 * the account the token was used up for.
 *
 * - An empty field and a password the API would refuse are that field's
 *   error and no request is sent.
 * - 403 (a wrong token, a used one, or an owner made meanwhile) is the
 *   token field's error with the focus: "The setup token is invalid or
 *   was already used.".
 * - 429, the network and anything else are the Banner; the password is
 *   emptied, the token and the rest kept.
 * - Success: `/` replaces this history entry (never a push), so Back
 *   does not return to the URL that held the used token. The account is
 *   confirmed at creation (the server marks it so), so `/` is "Name your
 *   workspace", also on an installation that sends mail.
 *
 * The block sends through `send` and nothing else (no import of
 * lib/auth here): the page wires it to the API (SetupForm), the entry
 * frame's gallery page to a pretend sender.
 *
 * The token goes into the request's header only: never into an error, a
 * notice, a link, a `next`, storage or a log. `method="post"`: a submit
 * before hydration posts to this page instead of putting the token and
 * the password in the URL.
 */
export function SetupBlock({
  initialToken,
  send,
}: {
  initialToken: string;
  send: SetupSender;
}) {
  const locale = useLocale();
  const t = useT("setup");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const router = useRouter();
  const form = useEntryForm<SetupField>({
    clearOnFormError: "password",
    submit: async (data) => {
      const token = String(data.get("token") ?? "").trim();
      const name = String(data.get("name") ?? "").trim();
      const email = String(data.get("email") ?? "").trim();
      const password = String(data.get("password") ?? "");
      if (!token) return { field: "token", message: t("tokenMissing") };
      if (!name) return { field: "name", message: errors("nameMissing") };
      if (!email) return { field: "email", message: errors("emailMissing") };
      const problem = newPasswordProblem(password, locale);
      if (problem) return { field: "password", message: problem };
      let result: Awaited<ReturnType<SetupSender>>;
      try {
        result = await send({ name, email, password, token });
      } catch {
        return { message: errors("network") };
      }
      if (result.error) {
        const { field, message } = authFailure(result.error, locale, "setup");
        if (field === "token") return { field, message: t("invalidToken") };
        return field === "email" || field === "password"
          ? { field, message }
          : { message };
      }
      router.replace(homeHref());
      router.refresh();
      return null;
    },
  });

  return (
    <EntryBlock
      title={t("title")}
      description={t("subtitle")}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="setup-form"
        className="flex flex-col gap-5"
      >
        <Field
          label={t("token")}
          description={t("tokenHint")}
          error={form.fieldError("token")}
        >
          <PasswordInput
            name="token"
            autoComplete="off"
            revealLabel={t("showToken")}
            defaultValue={initialToken}
            required
            disabled={form.pending}
          />
        </Field>
        <Field label={fields("name")} error={form.fieldError("name")}>
          <Input
            name="name"
            autoComplete="name"
            required
            disabled={form.pending}
          />
        </Field>
        <Field label={fields("email")} error={form.fieldError("email")}>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={form.pending}
          />
        </Field>
        <Field
          label={fields("password")}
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
          {form.pending ? t("pending") : t("submit")}
        </Button>
      </form>
    </EntryBlock>
  );
}
