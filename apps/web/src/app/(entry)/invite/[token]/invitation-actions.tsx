"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Terms, WorkspaceRole } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PageState } from "@netrics/ui/components/page-state";
import { PasswordInput } from "@netrics/ui/components/password-input";
import { TextLink } from "@netrics/ui/components/text-link";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { authFailure } from "@/components/entry/auth-failure";
import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { TermsField, termsHeaders } from "@/components/entry/terms-field";
import { useEntryForm } from "@/components/entry/use-entry-form";
import { overviewHref } from "@/lib/admin-links";
import { acceptInvitation, ApiError, apiErrorMessage } from "@/lib/api";
import { signOut, signUp } from "@/lib/auth";
import { homeHref, inviteHref, loginHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { endNoticeSession } from "@/lib/notify/notify-provider";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-reset";

// Must match INVITATION_TOKEN_HEADER in apps/server/src/auth/index.ts.
const INVITATION_TOKEN_HEADER = "x-netrics-invitation-token";

/** What the API's public preview shows of a pending invitation. */
export type InvitationPreview = {
  workspace: string;
  email: string;
  role: WorkspaceRole;
};

/** The states of an invitation that is no longer open. */
export type InvitationClosedStatus = "accepted" | "revoked" | "expired";

/** The accept call's 410 codes, as the preview's states. */
const CLOSED_OF_CODE: Partial<Record<string, InvitationClosedStatus>> = {
  invitation_used: "accepted",
  invitation_revoked: "revoked",
  invitation_expired: "expired",
};

/** How an accept call ended, when it did not go on to the workspace. */
type AcceptFailure =
  { closed: InvitationClosedStatus | "not-found" } | { message: string };

/**
 * An invitation's open blocks (spec "Invitation"). Each opens the same
 * way: "Join {workspace}", "You were invited as {role} with {email}."
 * and the role's sentence (common.roleSentences), the address a
 * Verbatim. Then, by this browser's session:
 *
 * - signed out: the account form for the invited address (read-only
 *   email, name, a new password, the terms box where the installation
 *   has terms), "Create account and join", and the way to sign in with
 *   an account that exists (`/login?next=/invite/<token>`, as today).
 *   The sign-up carries the token in its header (and the terms header),
 *   then the accept call follows. If the account was made and the
 *   accept fails, the block becomes the signed-in one with the failure
 *   as its Banner: nothing is typed twice.
 * - signed in as the invited address: "Accept invitation" and "Not now"
 *   (`/`). Success replaces this entry with the workspace's Overview, so
 *   Back does not return to the token's URL.
 * - signed in as someone else: a warning naming both addresses, each
 *   whole and on its own line, and "Sign out and continue", which signs
 *   out here (the session's notices go with it) and shows the signed-out
 *   block in place, its Name field focused.
 *
 * Accept failures: 410 switches to the used, withdrawn or expired state,
 * 404 to "not found", 403 `invitation_email_mismatch` and anything else
 * are the Banner in the catalog's words.
 *
 * The token reaches only the sign-up's header, the accept call's path and
 * the sign-in link's `next` (the invitation's own path). Forms use
 * `method="post"`: a submit before the script loads posts to this page
 * (no-store, no-referrer) and never puts a value in a URL.
 */
export function InvitationActions({
  token,
  invitation,
  signedIn,
  terms,
}: {
  token: string;
  invitation: InvitationPreview;
  /** The address this browser is signed in as, or null. */
  signedIn: string | null;
  /** The installation's terms (for the account form), or null. */
  terms: Terms | null;
}) {
  const locale = useLocale();
  const errors = useT("authErrors");
  const title = useT("invite")("title", { workspace: invitation.workspace });
  // "Sign out and continue" was pressed: the signed-out block, in place.
  const [signedOut, setSignedOut] = useState(false);
  // The account was made here and the accept failed: the signed-in block.
  const [joinedWith, setJoinedWith] = useState<string | null>(null);
  const [closed, setClosed] = useState<
    InvitationClosedStatus | "not-found" | null
  >(null);

  const router = useRouter();

  /**
   * The accept call; null once it went on to the workspace (in place of
   * this entry, so Back does not return to the token's URL).
   */
  async function accept(): Promise<AcceptFailure | null> {
    try {
      const { workspaceId } = await acceptInvitation(token);
      router.replace(overviewHref(workspaceId));
      router.refresh();
      return null;
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 410)
          return { closed: CLOSED_OF_CODE[cause.code] ?? "expired" };
        if (cause.status === 404) return { closed: "not-found" };
        return { message: apiErrorMessage(cause, locale) };
      }
      return { message: errors("network") };
    }
  }

  if (closed === "not-found") return <InvitationNotFound />;
  if (closed)
    return (
      <InvitationClosed
        workspace={invitation.workspace}
        status={closed}
        focus
      />
    );

  const account =
    joinedWith !== null ? invitation.email : signedOut ? null : signedIn;
  const intro = <InvitationIntro invitation={invitation} />;

  if (account === null)
    return (
      <SignUpBlock
        title={title}
        intro={intro}
        token={token}
        invitation={invitation}
        terms={terms}
        focusName={signedOut}
        accept={accept}
        onClosed={setClosed}
        onJoined={(message) => {
          setJoinedWith(message);
          // The footer names the new account.
          router.refresh();
        }}
      />
    );

  if (account.toLowerCase() === invitation.email.toLowerCase())
    return (
      <AcceptBlock
        title={title}
        intro={intro}
        initialError={joinedWith}
        accept={accept}
        onClosed={setClosed}
      />
    );

  return (
    <OtherAccountBlock
      title={title}
      intro={intro}
      signedIn={account}
      invited={invitation.email}
      onSignedOut={() => {
        setSignedOut(true);
        // The footer and the server's render drop the old session.
        router.refresh();
      }}
    />
  );
}

/** "You were invited as {role} with {email}." and the role's sentence. */
function InvitationIntro({ invitation }: { invitation: InvitationPreview }) {
  const t = useT("invite");
  const roles = useT("common.roles");
  const sentences = useT("common.roleSentences");
  return (
    <>
      {t.rich("invitedAs", {
        role: roles(invitation.role),
        email: <Verbatim key="email">{invitation.email}</Verbatim>,
      })}
      <br />
      {sentences(invitation.role)}
    </>
  );
}

type SignUpField = "name" | "email" | "password" | "terms";

function SignUpBlock({
  title,
  intro,
  token,
  invitation,
  terms,
  focusName,
  accept,
  onClosed,
  onJoined,
}: {
  title: string;
  intro: ReactNode;
  token: string;
  invitation: InvitationPreview;
  terms: Terms | null;
  /** The block replaced another one: its Name field takes the focus. */
  focusName: boolean;
  accept: () => Promise<AcceptFailure | null>;
  onClosed: (status: InvitationClosedStatus | "not-found") => void;
  /** The account was made and the accept failed with `message`. */
  onJoined: (message: string) => void;
}) {
  const locale = useLocale();
  const t = useT("invite");
  const signup = useT("signup");
  const fields = useT("authFields");
  const errors = useT("authErrors");
  const entry = useT("entryFrame");
  const router = useRouter();
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusName) name.current?.focus();
  }, [focusName]);

  const form = useEntryForm<SignUpField>({
    clearOnFormError: "password",
    submit: async (data) => {
      const typedName = String(data.get("name") ?? "").trim();
      const password = String(data.get("password") ?? "");
      if (!typedName) return { field: "name", message: errors("nameMissing") };
      if (password.length < PASSWORD_MIN_LENGTH)
        return {
          field: "password",
          message: errors("passwordTooShort", { count: PASSWORD_MIN_LENGTH }),
        };
      if (terms && data.get("terms") === null)
        return { field: "terms", message: signup("termsMissing") };
      let result: Awaited<ReturnType<typeof signUp.email>>;
      try {
        result = await signUp.email(
          // The invited address, never what the page's field holds.
          { name: typedName, email: invitation.email, password },
          {
            headers: {
              ...termsHeaders(terms),
              [INVITATION_TOKEN_HEADER]: token,
            },
          },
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
      // The account exists and is signed in here: join.
      const failure = await accept();
      if (failure === null) return null;
      if ("closed" in failure) onClosed(failure.closed);
      else onJoined(failure.message);
      return "done";
    },
  });

  return (
    <EntryBlock
      title={title}
      description={intro}
      banner={
        form.formError ? (
          <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
        ) : null
      }
      links={t.rich("haveAccount", {
        email: <Verbatim key="email">{invitation.email}</Verbatim>,
        link: (
          <TextLink key="link" asChild>
            <Link href={loginHref({ next: inviteHref(token) })}>
              {t("signIn")}
            </Link>
          </TextLink>
        ),
      })}
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="invite-signup-form"
        className="flex flex-col gap-5"
      >
        <Field
          label={fields("email")}
          description={t("emailDescription")}
          error={form.fieldError("email")}
        >
          <Input
            name="email"
            type="email"
            autoComplete="email"
            value={invitation.email}
            readOnly
          />
        </Field>
        <Field label={fields("name")} error={form.fieldError("name")}>
          <Input
            ref={name}
            name="name"
            autoComplete="name"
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
          {form.pending ? t("creating") : t("createAndJoin")}
        </Button>
      </form>
    </EntryBlock>
  );
}

function AcceptBlock({
  title,
  intro,
  initialError,
  accept,
  onClosed,
}: {
  title: string;
  intro: ReactNode;
  /** Why the accept after this page's sign-up failed, or null. */
  initialError: string | null;
  accept: () => Promise<AcceptFailure | null>;
  onClosed: (status: InvitationClosedStatus | "not-found") => void;
}) {
  const t = useT("invite");
  const [carried, setCarried] = useState(initialError);
  const form = useEntryForm<never>({
    submit: async () => {
      setCarried(null);
      const failure = await accept();
      if (failure === null) return null;
      if ("closed" in failure) {
        onClosed(failure.closed);
        return "done";
      }
      return { message: failure.message };
    },
  });
  // The block took the account form's place with a failure: it is read
  // out and takes the focus, as the form's own Banner would.
  const { bannerRef } = form;
  useEffect(() => {
    if (initialError !== null) bannerRef.current?.focus();
  }, [initialError, bannerRef]);

  const message = form.formError ?? carried;
  return (
    <EntryBlock
      title={title}
      description={intro}
      banner={
        message ? (
          <EntryBanner message={message} bannerRef={form.bannerRef} />
        ) : null
      }
    >
      <form
        {...form.formProps}
        method="post"
        data-testid="invite-accept"
        className="flex flex-col gap-3"
      >
        <Button type="submit" size="form" loading={form.pending}>
          {form.pending ? t("joining") : t("accept")}
        </Button>
        <Button variant="secondary" size="form" asChild>
          <Link href={homeHref()}>{t("notNow")}</Link>
        </Button>
      </form>
    </EntryBlock>
  );
}

function OtherAccountBlock({
  title,
  intro,
  signedIn,
  invited,
  onSignedOut,
}: {
  title: string;
  intro: ReactNode;
  signedIn: string;
  invited: string;
  onSignedOut: () => void;
}) {
  const t = useT("invite");
  const entry = useT("entryFrame");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOutHere() {
    setPending(true);
    setFailed(false);
    try {
      const result = (await signOut()) as { error?: unknown } | undefined;
      if (result?.error) throw result.error;
    } catch {
      setPending(false);
      setFailed(true);
      return;
    }
    // The session's notices go with it (as useSignOut does), and the
    // signed-out block takes this one's place: no page to wait for.
    endNoticeSession();
    onSignedOut();
  }

  return (
    <EntryBlock
      title={title}
      description={intro}
      banner={
        <Banner
          tone="warning"
          title={t("otherAccount")}
          data-testid="invite-other-account"
        >
          {t.rich("signedInAs", {
            signedIn: <Verbatim key="signedIn">{signedIn}</Verbatim>,
          })}
          <br />
          {t.rich("invitationFor", {
            invited: <Verbatim key="invited">{invited}</Verbatim>,
          })}
          {failed ? (
            <>
              <br />
              <span role="alert">{entry("signOutFailed")}</span>
            </>
          ) : null}
        </Banner>
      }
    >
      <form
        method="post"
        noValidate
        aria-busy={pending}
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) void signOutHere();
        }}
      >
        <Button type="submit" size="form" loading={pending}>
          {t("signOutAndContinue")}
        </Button>
      </form>
    </EntryBlock>
  );
}

/**
 * A used, withdrawn or expired invitation: the workspace's name, the
 * state's sentence and "Sign in". `focus`: it took a block's place after
 * a press, so its way on takes the focus.
 */
export function InvitationClosed({
  workspace,
  status,
  focus = false,
}: {
  workspace: string;
  status: InvitationClosedStatus;
  focus?: boolean;
}) {
  const t = useT("invite");
  const action = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (focus) action.current?.focus();
  }, [focus]);
  return (
    <PageState
      kind="no-access"
      headingLevel={1}
      title={workspace}
      description={t(status)}
      action={
        <Button asChild>
          <Link ref={action} href={loginHref()}>
            {t("signIn")}
          </Link>
        </Button>
      }
      data-testid="invite-closed"
    />
  );
}

/** A link the API knows nothing of: one page, whatever the reason. */
export function InvitationNotFound() {
  const t = useT("invite");
  return (
    <PageState
      kind="not-found"
      headingLevel={1}
      title={t("notFoundTitle")}
      description={t("notFoundText")}
      data-testid="invite-not-found"
    />
  );
}
