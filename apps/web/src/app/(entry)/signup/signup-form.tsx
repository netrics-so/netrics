"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import type { Terms } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PasswordInput } from "@netrics/ui/components/password-input";
import { TextLink } from "@netrics/ui/components/text-link";

import { authFailure } from "@/components/entry/auth-failure";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { TermsField, termsHeaders } from "@/components/entry/terms-field";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { signUp } from "@/lib/auth";
import { homeHref, loginHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-reset";

type SignupField = "name" | "email" | "password" | "terms";

/*
 * Create account (spec "Create account"): Name, Email, Password (a new
 * one, typed once, with its rule from the start), the terms box between
 * the password and the button on an installation with terms, "Create
 * account", then "Already have an account? Sign in".
 *
 * - An unticked box is the box's own error with the focus on it, and no
 *   request is sent. A ticked one sends the two addresses it showed
 *   (termsHeaders); without terms nothing is sent for them.
 * - TERMS_NOT_ACCEPTED (the addresses changed while the page was open):
 *   the box's error, and the page refreshes to load the new links, which
 *   untick the box (TermsField).
 * - An address that has an account is the Email field's error with
 *   today's wording (the leak the spec keeps); a short password the
 *   Password field's; 429, the network and anything else the Banner,
 *   which empties the password.
 * - Success: `/`, which is "Confirm your address" on an installation
 *   that sends mail and "Name your workspace" on one that does not; this
 *   history entry is replaced.
 *
 * `method="post"`: a submit before hydration posts to this page instead
 * of putting the password in the URL.
 */
export function SignupForm({ terms }: { terms: Terms | null }) {
  const locale = useLocale();
  const t = useT("signup");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const router = useRouter();
  const form = useEntryForm<SignupField>({
    clearOnFormError: "password",
    submit: async (data) => {
      const name = String(data.get("name") ?? "").trim();
      const email = String(data.get("email") ?? "").trim();
      const password = String(data.get("password") ?? "");
      if (!name) return { field: "name", message: errors("nameMissing") };
      if (!email) return { field: "email", message: errors("emailMissing") };
      if (password.length < PASSWORD_MIN_LENGTH)
        return {
          field: "password",
          message: errors("passwordTooShort", { count: PASSWORD_MIN_LENGTH }),
        };
      if (terms && data.get("terms") === null)
        return { field: "terms", message: t("termsMissing") };
      let result: Awaited<ReturnType<typeof signUp.email>>;
      try {
        result = await signUp.email(
          { name, email, password },
          { headers: termsHeaders(terms) },
        );
      } catch {
        return { message: errors("network") };
      }
      if (result.error) {
        const { field, message } = authFailure(result.error, locale, "signUp");
        if (field === "terms") {
          // Load the addresses the server holds now.
          router.refresh();
          return terms ? { field, message } : { message };
        }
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
      title={t("heading")}
      description={t("subtitle")}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
      links={t.rich("haveAccount", {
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
        data-testid="signup-form"
        className="flex flex-col gap-5"
      >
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
        {terms ? (
          <TermsField
            terms={terms}
            disabled={form.pending}
            {...(form.fieldError("terms")
              ? { error: form.fieldError("terms")! }
              : {})}
          />
        ) : null}
        <Button type="submit" size="form" loading={form.pending}>
          {form.pending ? t("pending") : t("submit")}
        </Button>
      </form>
    </EntryBlock>
  );
}
