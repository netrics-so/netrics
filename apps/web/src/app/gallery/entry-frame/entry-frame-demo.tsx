"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PasswordInput } from "@netrics/ui/components/password-input";
import { TextLink } from "@netrics/ui/components/text-link";

import { SetupBlock, type SetupSender } from "@/app/(entry)/setup/setup-block";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { useT } from "@/lib/i18n/client";

/*
 * The forms of the entry frame's gallery page, on the app's EntryBlock
 * and useEntryForm with a pretend request that never leaves the page:
 * the short form (a sign-in) says which field is missing, or, with both
 * filled, the one Banner ("do not match"), and empties the password; the
 * long form (a first setup) opens with a Banner and two field errors.
 * Links point at this page's own anchors.
 */

/** A request's wait, so the pending state shows. */
const pretend = () => new Promise((resolve) => setTimeout(resolve, 300));

function ShortForm() {
  const t = useT("gallery.entryFrame");
  const auth = useT("entryFrame");
  const form = useEntryForm<"email" | "password">({
    clearOnFormError: "password",
    submit: async (data) => {
      await pretend();
      if (!String(data.get("email") ?? "").trim())
        return { field: "email", message: t("short.emailMissing") };
      if (!String(data.get("password") ?? ""))
        return { field: "password", message: t("short.passwordMissing") };
      return { message: t("short.wrong") };
    },
  });
  return (
    <EntryBlock
      title={t("short.title")}
      description={t("short.description")}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
      links={
        <>
          {t("short.noAccount")}{" "}
          <TextLink href="#signup">{t("short.createOne")}</TextLink>
        </>
      }
    >
      <form
        {...form.formProps}
        data-testid="entry-demo-form"
        className="flex flex-col gap-5"
      >
        <Field label={t("short.email")} error={form.fieldError("email")}>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            disabled={form.pending}
          />
        </Field>
        <Field
          label={t("short.password")}
          error={form.fieldError("password")}
          actionsAfterControl
          actions={
            <TextLink href="#forgot" size="small">
              {t("short.forgot")}
            </TextLink>
          }
        >
          <PasswordInput
            name="password"
            autoComplete="current-password"
            revealLabel={auth("showPassword")}
            disabled={form.pending}
          />
        </Field>
        <Button
          type="submit"
          size="form"
          loading={form.pending}
          data-testid="entry-demo-submit"
        >
          {form.pending ? t("short.pending") : t("short.submit")}
        </Button>
      </form>
    </EntryBlock>
  );
}

function LongForm() {
  const t = useT("gallery.entryFrame");
  const auth = useT("entryFrame");
  const form = useEntryForm<"email" | "password">({
    clearOnFormError: "password",
    submit: async () => {
      await pretend();
      return { message: t("long.banner") };
    },
  });
  // As the page opens: the state after a refused attempt (the Banner
  // and two field errors), until the form is sent again.
  const sent = form.formError !== null || form.pending;
  const banner = sent ? form.formError : t("long.banner");
  return (
    <EntryBlock
      title={t("long.title")}
      description={t("long.description")}
      banner={
        banner ? (
          <EntryBanner message={banner} bannerRef={form.bannerRef} />
        ) : null
      }
      links={
        <>
          {t("long.haveAccount")}{" "}
          <TextLink href="#signin">{t("long.signIn")}</TextLink>
        </>
      }
    >
      <form
        {...form.formProps}
        data-testid="entry-demo-form"
        className="flex flex-col gap-5"
      >
        <Field label={t("long.name")}>
          <Input
            name="name"
            autoComplete="name"
            defaultValue="Dana Beispiel"
            disabled={form.pending}
          />
        </Field>
        <Field
          label={t("long.email")}
          error={sent ? undefined : t("long.emailError")}
        >
          <Input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue="dana.beispiel@example"
            disabled={form.pending}
          />
        </Field>
        <Field
          label={t("long.password")}
          description={t("long.passwordDescription")}
          error={sent ? undefined : t("long.passwordError")}
        >
          <PasswordInput
            name="password"
            autoComplete="new-password"
            revealLabel={auth("showPassword")}
            defaultValue="kurz"
            disabled={form.pending}
          />
        </Field>
        <Field label={t("long.token")} description={t("long.tokenDescription")}>
          <PasswordInput
            name="token"
            autoComplete="off"
            revealLabel={auth("showPassword")}
            disabled={form.pending}
          />
        </Field>
        <Field label={t("long.workspace")}>
          <Input
            name="workspace"
            autoComplete="organization"
            defaultValue="Beispiel GmbH"
            disabled={form.pending}
          />
        </Field>
        <Button
          type="submit"
          size="form"
          loading={form.pending}
          data-testid="entry-demo-submit"
        >
          {form.pending ? t("long.pending") : t("long.submit")}
        </Button>
      </form>
    </EntryBlock>
  );
}

export function EntryFrameDemo({ state }: { state: "short" | "long" }) {
  return state === "long" ? <LongForm /> : <ShortForm />;
}

/**
 * The first setup's sender on this page: it sends nothing, waits as a
 * request would and answers as the API does for a token it refuses, so
 * the real block shows its pending state and the token field's error and
 * never navigates.
 */
const pretendSetup: SetupSender = async () => {
  await pretend();
  return { error: { status: 403, code: "SIGNUP_DISABLED" } };
};

/**
 * `?example=setup`: the app's own first-setup block (SetupBlock, the one
 * `/setup` renders) on the pretend sender, its token field empty as with
 * NETRICS_SETUP_TOKEN set. Inert: no request leaves the page.
 */
export function SetupExample() {
  return <SetupBlock initialToken="" send={pretendSetup} />;
}
