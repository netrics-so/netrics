"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PasswordInput } from "@netrics/ui/components/password-input";
import { TextLink } from "@netrics/ui/components/text-link";

import { authFailure } from "@/components/entry/auth-failure";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { signIn } from "@/lib/auth";
import { forgotPasswordHref, signupHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * Sign in (spec "Sign in"): Email, Password with "Forgot password?" as the
 * field's own link (after the field in the tab order), "Sign in", and
 * "No account yet? Create one" while sign-up is open. A wrong address and
 * a wrong password are one Banner (the server's one code, worded by the
 * catalog); 429 and the network are the Banner too; the password is
 * emptied after each of them, the email kept.
 *
 * `next` is the page's, already through safeNextPath (a path of this
 * origin, or "/"): success replaces this history entry with it, so Back
 * does not return to a sign-in page that would only send the person on.
 * It is carried to nothing else: the links to sign-up and reset do not
 * repeat it.
 *
 * `method="post"`: a submit before the page is hydrated (or without
 * JavaScript) posts to this page, which ignores it, instead of putting
 * the address and the password in the URL.
 */
export function LoginForm({
  next,
  signupOpen,
}: {
  next: string;
  signupOpen: boolean;
}) {
  const locale = useLocale();
  const t = useT("login");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const router = useRouter();
  const form = useEntryForm<"email" | "password">({
    clearOnFormError: "password",
    submit: async (data) => {
      const email = String(data.get("email") ?? "").trim();
      const password = String(data.get("password") ?? "");
      if (!email) return { field: "email", message: errors("emailMissing") };
      if (!password)
        return { field: "password", message: errors("passwordMissing") };
      let result: Awaited<ReturnType<typeof signIn.email>>;
      try {
        result = await signIn.email({ email, password });
      } catch {
        return { message: errors("network") };
      }
      if (result.error) {
        const { field, message } = authFailure(result.error, locale, "signIn");
        // Sign-in has no terms, token or password rule: those are the
        // Banner's.
        return field === "email" ? { field, message } : { message };
      }
      // In place of the sign-in entry: Back from where it lands does not
      // return here.
      router.replace(next);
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
      links={
        signupOpen
          ? t.rich("noAccount", {
              link: (
                <TextLink key="link" asChild>
                  <Link href={signupHref()}>{t("createOne")}</Link>
                </TextLink>
              ),
            })
          : null
      }
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="login-form"
        className="flex flex-col gap-5"
      >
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
          error={form.fieldError("password")}
          actionsAfterControl
          actions={
            <TextLink size="small" asChild>
              <Link href={forgotPasswordHref()}>{t("forgot")}</Link>
            </TextLink>
          }
        >
          <PasswordInput
            name="password"
            autoComplete="current-password"
            revealLabel={entry("showPassword")}
            required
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
