"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type FormEvent } from "react";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { homeHref, loginHref } from "@/lib/entry-links";
import { useT } from "@/lib/i18n/client";
import { useSignOut } from "@/lib/use-sign-out";

import { EntryBanner, EntryBlock } from "./entry-block";
import { useConfirmLink } from "./use-address-confirmation";

/*
 * The mailed link's page (`/confirm-email?token=…`, spec "Confirm your
 * address"), signed in or not. Opening it confirms nothing (a mail
 * scanner opens every link): "One more press and your address is
 * confirmed." and "Confirm address", which posts the token. Before the
 * press nothing on the page says whose address it is.
 *
 * - `same` (this browser is that account): on to `/`, replacing the
 *   entry, where "Name your workspace" now is.
 * - `none` (signed out here): "Address confirmed", "{confirmed} is
 *   confirmed. Sign in to go on." and "Sign in". Nobody is signed in by
 *   the link.
 * - `other` (signed in here as someone else): both addresses whole, each
 *   on its own line saying what it is ("{confirmed} is now confirmed.",
 *   "This browser is signed in as {signedIn}."), then "Continue with
 *   this account" (`/`) and "Switch account" (signs out through the leave
 *   check, then sign in). Never on by itself.
 * - `invalid` (wrong, used or expired, confirmed already, or no token):
 *   one page that names nobody, "Sign in" (signed in: "Send a new link",
 *   to the step).
 *
 * `signedIn`: the address this browser is signed in as (the server's
 * render), or null. `method="post"`: a press before the script loads
 * posts to this page (served no-store, no-referrer) and confirms nothing.
 */
export function ConfirmLanding({
  token,
  signedIn,
}: {
  token: string | null;
  signedIn: string | null;
}) {
  const t = useT("confirmAddress");
  const link = useConfirmLink(token);
  const router = useRouter();
  const banner = useRef<HTMLDivElement>(null);

  const { state, error } = link;
  useEffect(() => {
    if (state !== "same") return;
    // In place of the link's entry: Back does not return to it.
    router.replace(homeHref());
    router.refresh();
  }, [state, router]);
  useEffect(() => {
    if (error !== null) banner.current?.focus();
  }, [error]);

  if (state === "invalid")
    // With a token, it replaced the form after the press: focus its way on.
    return <LinkInvalid signedIn={signedIn !== null} focus={token !== null} />;
  if (state === "none" || state === "other" || state === "same")
    return (
      <AddressConfirmed
        state={state}
        confirmed={link.confirmedEmail ?? ""}
        signedIn={signedIn}
      />
    );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    link.confirm();
  }

  const pending = state === "confirming";
  return (
    <EntryBlock
      title={t("title")}
      description={t("landingText")}
      banner={error ? <EntryBanner message={error} bannerRef={banner} /> : null}
    >
      <form
        method="post"
        noValidate
        aria-busy={pending}
        onSubmit={submit}
        data-testid="confirm-landing"
      >
        <Button type="submit" size="form" loading={pending}>
          {t("confirm")}
        </Button>
      </form>
    </EntryBlock>
  );
}

function AddressConfirmed({
  state,
  confirmed,
  signedIn,
}: {
  state: "same" | "none" | "other";
  confirmed: string;
  signedIn: string | null;
}) {
  const t = useT("confirmAddress");
  const entry = useT("entryFrame");
  const out = useSignOut();
  const first = useRef<HTMLAnchorElement>(null);
  const value = (text: string) => <Verbatim key="value">{text}</Verbatim>;

  // The state took the form's place: its first way on takes the focus.
  useEffect(() => {
    first.current?.focus();
  }, []);

  if (state === "same")
    // On the way to `/` (ConfirmLanding replaces the entry).
    return (
      <PageState
        kind="success"
        headingLevel={1}
        title={t("doneTitle")}
        data-testid="confirm-done"
      />
    );

  if (state === "other" && signedIn !== null)
    return (
      <PageState
        kind="success"
        headingLevel={1}
        title={t("doneTitle")}
        description={
          // Each address whole, on a line of its own that says what it is.
          <>
            {t.rich("doneOther", { confirmed: value(confirmed) })}
            <br />
            {t.rich("signedInHere", { signedIn: value(signedIn) })}
            {out.failed ? (
              <>
                <br />
                <span role="alert">{entry("signOutFailed")}</span>
              </>
            ) : null}
          </>
        }
        action={
          <Button asChild>
            <Link ref={first} href={homeHref()}>
              {t("stay")}
            </Link>
          </Button>
        }
        secondaryAction={
          <Button
            variant="secondary"
            loading={out.pending}
            onClick={() => void out.signOut()}
          >
            {t("switchAccount")}
          </Button>
        }
        data-testid="confirm-done"
      />
    );

  return (
    <PageState
      kind="success"
      headingLevel={1}
      title={t("doneTitle")}
      description={
        state === "other"
          ? t.rich("doneOther", { confirmed: value(confirmed) })
          : t.rich("doneSignedOut", { confirmed: value(confirmed) })
      }
      action={
        <Button asChild>
          <Link ref={first} href={loginHref()}>
            {t("signIn")}
          </Link>
        </Button>
      }
      data-testid="confirm-done"
    />
  );
}

function LinkInvalid({
  signedIn,
  focus,
}: {
  signedIn: boolean;
  focus: boolean;
}) {
  const t = useT("confirmAddress");
  const action = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (focus) action.current?.focus();
  }, [focus]);
  return (
    <PageState
      kind="error"
      headingLevel={1}
      title={t("invalidTitle")}
      description={t("invalidText")}
      action={
        <Button asChild>
          <Link ref={action} href={signedIn ? homeHref() : loginHref()}>
            {signedIn ? t("sendNew") : t("signIn")}
          </Link>
        </Button>
      }
      data-testid="confirm-invalid"
    />
  );
}
