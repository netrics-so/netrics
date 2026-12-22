"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

import type { Terms } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PasswordInput } from "@netrics/ui/components/password-input";

import type { AuthErrorLike } from "@/lib/auth-errors";
import { useLocale, useT } from "@/lib/i18n/client";
import { PASSWORD_MIN_LENGTH, newPasswordProblem } from "@/lib/password-reset";

import { authFailure } from "./auth-failure";
import { EntryBanner, EntryBlock } from "./entry-block";
import { TermsField, termsHeaders } from "./terms-field";
import { useEntryForm, type EntryFailure } from "./use-entry-form";

/** The account a form that creates one sends. */
export type AccountRequest = { name: string; email: string; password: string };

/**
 * Sends an AccountRequest with `headers` (the terms acceptance, when the
 * form showed terms): resolves with the API's error, or null when the
 * account was created; throws when the API cannot be reached. The
 * sign-up page's sends it as it is; the invitation's adds its own
 * header. A pretend one sends nothing.
 */
export type AccountSender = (
  request: AccountRequest,
  headers: Record<string, string>,
) => Promise<{ error: AuthErrorLike | null }>;

/**
 * What happens once the account exists: navigate and resolve null (the
 * form stays pending until the page is gone), or resolve "done" when the
 * caller shows the next step itself, or a failure for the Banner.
 */
export type AccountCreated = () => Promise<EntryFailure<never> | null | "done">;

type AccountField = "name" | "email" | "password" | "terms";

/*
 * A form that creates an account (spec "Create account", "Invitation",
 * "Terms acceptance"), in its entry block: Name, Email, Password (a new
 * one, typed once, with its rule from the start), the terms box between
 * the password and the button on an installation with terms, the
 * button, then the block's line of links.
 *
 * - `email`: null for a field the person fills in (after Name, as on
 *   the sign-up page); `{ value, description }` for an address that is
 *   given (an invitation's): a read-only field first, and the request
 *   carries that value, never what the field holds.
 * - An empty name or address and a short password are that field's
 *   error, and no request is sent. An unticked box is the box's own
 *   error with the focus on it, and no request is sent either.
 * - A ticked box sends the two addresses it showed (termsHeaders);
 *   without terms nothing is sent for them.
 * - TERMS_NOT_ACCEPTED (the addresses changed while the page was open):
 *   the box's error, and the page refreshes to load the new links,
 *   which untick the box (TermsField).
 * - An address that has an account is the Email field's error with
 *   today's wording (the leak the spec keeps); a short password the
 *   Password field's; 429, the network and anything else the Banner,
 *   which empties the password.
 * - Created: `onCreated`, the caller's next step.
 *
 * The block sends through `send` and nothing else (no import of
 * lib/auth here). `method="post"`: a submit before hydration posts to
 * the page instead of putting a value in the URL.
 */
export function AccountBlock({
  title,
  description,
  links,
  email,
  terms,
  send,
  onCreated,
  submitLabel,
  pendingLabel,
  focusName = false,
  testId,
}: {
  /** The page's h1. */
  title: string;
  /** One sentence (or two lines) under the title. */
  description: ReactNode;
  /** The line of quiet links under the form. */
  links: ReactNode;
  /** A given address (read-only, first), or null for a field to fill. */
  email: { value: string; description: string } | null;
  terms: Terms | null;
  send: AccountSender;
  onCreated: AccountCreated;
  submitLabel: string;
  pendingLabel: string;
  /** The block replaced another one: its Name field takes the focus. */
  focusName?: boolean;
  testId: string;
}) {
  const locale = useLocale();
  const signup = useT("signup");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const router = useRouter();
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusName) name.current?.focus();
  }, [focusName]);

  const form = useEntryForm<AccountField>({
    clearOnFormError: "password",
    submit: async (data) => {
      const typedName = String(data.get("name") ?? "").trim();
      const address = email
        ? email.value
        : String(data.get("email") ?? "").trim();
      const password = String(data.get("password") ?? "");
      if (!typedName) return { field: "name", message: errors("nameMissing") };
      if (!address) return { field: "email", message: errors("emailMissing") };
      // The one rule for a new password (setup and reset use it too).
      const problem = newPasswordProblem(password, locale);
      if (problem) return { field: "password", message: problem };
      if (terms && data.get("terms") === null)
        return { field: "terms", message: signup("termsMissing") };
      let result: Awaited<ReturnType<AccountSender>>;
      try {
        result = await send(
          { name: typedName, email: address, password },
          termsHeaders(terms),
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
      return onCreated();
    },
  });

  const emailField = (
    <Field
      label={fields("email")}
      error={form.fieldError("email")}
      {...(email ? { description: email.description } : {})}
    >
      {email ? (
        <Input
          name="email"
          type="email"
          autoComplete="email"
          value={email.value}
          readOnly
        />
      ) : (
        <Input
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={form.pending}
        />
      )}
    </Field>
  );

  return (
    <EntryBlock
      title={title}
      description={description}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
      links={links}
    >
      <form
        {...form.formProps}
        method="post"
        data-testid={testId}
        className="flex flex-col gap-5"
      >
        {email ? emailField : null}
        <Field label={fields("name")} error={form.fieldError("name")}>
          <Input
            ref={name}
            name="name"
            autoComplete="name"
            required
            disabled={form.pending}
          />
        </Field>
        {email ? null : emailField}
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
          {form.pending ? pendingLabel : submitLabel}
        </Button>
      </form>
    </EntryBlock>
  );
}
