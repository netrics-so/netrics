"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ZodError } from "zod";

import {
  ApiError,
  changeUnconfirmedEmail,
  confirmEmail,
  resendConfirmation,
} from "@/lib/api";
import { confirmEmailHref } from "@/lib/entry-links";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

import { sessionEnded } from "./session-ended";
import type { EntryFailure } from "./use-entry-form";

/*
 * Confirm your address (spec "Confirm your address"): the state of the
 * step on `/` (useAddressConfirmation) and of the mailed link's page
 * (useConfirmLink). The server decides everything: the budget (5 mails in
 * 15 minutes per account and per client address, shared by resend and
 * change; 3 changes in 24 hours), whether an address can be used, and
 * whose address a token proves. Every request goes through the web app's
 * /v1 proxy (lib/api.ts), never to the API directly.
 */

/** "Send the link again" waits this long after a mail went out. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * The longest address the server takes (apps/server's readNewEmail): a
 * longer one could never be confirmed, so it is refused here with the
 * one sentence and sends nothing.
 */
const MAX_EMAIL_LENGTH = 254;

export type AddressConfirmation = {
  /** The address the server holds after the last call, never the one typed. */
  email: string;
  /** Reads the account again (router.refresh()). */
  check(): void;
  checking: boolean;
  /** A check came back and the step is still shown. */
  notYet: boolean;
  resend(): Promise<void>;
  resending: boolean;
  /** Seconds until "Send the link again" may be pressed; 0: now. */
  cooldown: number;
  /**
   * Changes the address and sends a link to it. The outcome is for the
   * form's lifecycle (useEntryForm): "changed"; "busy" (another change
   * runs: nothing sent); "leaving" (the step is over or the session gone:
   * the page is being read again); or the failure to show, on the field
   * ("email") or the form's Banner.
   */
  change(email: string): Promise<ChangeOutcome>;
  changing: boolean;
  /** A failed resend: too many mails, the mail not sent (the Banner). */
  error: string | null;
};

export type ChangeOutcome =
  "changed" | "busy" | "leaving" | EntryFailure<"email">;

function code(cause: unknown): string | null {
  return cause instanceof ApiError ? cause.code : null;
}

/**
 * The step's state for the signed-in account whose address is `email`:
 *
 * - `check` refreshes the page (the server decides the step); one that
 *   came back with the step still there sets `notYet`. The window's focus
 *   coming back (`visibilitychange` to visible, `focus`: the person
 *   returns from their mail) refreshes as well, quietly; no timer ever
 *   does.
 * - `resend` sends one request at a time; after a mail went out, the
 *   notice "Sent again to {email}." and the cooldown of 60 seconds. 429
 *   is "Too many mails for now" and starts no cooldown; 502 "The email
 *   could not be sent."
 * - `change` sends one request at a time; an empty address and one over
 *   254 characters are the field's error without a request. The answer's
 *   address becomes `email` (and the page is refreshed, so the footer
 *   names it too); `email_unusable` (taken, or no address: one sentence)
 *   and `email_change_limit` are the field's error, too many mails and a
 *   mail not sent the form's. The step's form takes its lifecycle from
 *   useEntryForm, as every entry form does.
 * - A 403 that says the step is over (confirmed meanwhile, or the
 *   installation stopped sending mail) refreshes the page, which then
 *   shows what is true. A 401 (the session ended meanwhile) is the
 *   Banner's "Your session has expired — sign in again.", the one way an
 *   entry form says so (sessionEnded): the typed address stays, nothing
 *   is sent again by itself.
 */
export function useAddressConfirmation(input: {
  email: string;
}): AddressConfirmation {
  const t = useT("confirmAddress");
  const errors = useT("authErrors");
  const router = useRouter();
  const notify = useNotify();
  const [answered, setAnswered] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  const [checked, setChecked] = useState(0);
  const [notYet, setNotYet] = useState(false);
  const [resending, setResending] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // Refs as well as state: two calls in one frame see the first.
  const sending = useRef(false);
  const moving = useRef(false);

  // The server's address replaces the one an answer gave, once a refresh
  // brought it (both are the server's; the newer wins).
  const serverEmail = input.email;
  useEffect(() => {
    setAnswered(null);
  }, [serverEmail]);
  const email = answered ?? serverEmail;

  // A manual check that came back, the step still shown: not yet.
  useEffect(() => {
    if (checked > 0 && !checking) setNotYet(true);
  }, [checked, checking]);

  // Back from the mail: read again. Never on a timer.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  // The cooldown's seconds, counted from its end (a throttled tab
  // catches up).
  useEffect(() => {
    if (cooldownUntil === null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldown(left);
      if (left === 0) setCooldownUntil(null);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  function startCooldown() {
    setCooldownUntil(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  }

  /**
   * A failure both requests share: its words, "leaving" when the page is
   * read again instead (the step is over, or the session), or null.
   */
  function common(cause: unknown): string | "leaving" | null {
    const failure = code(cause);
    if (failure === "email_send_limit") return t("tooMany");
    if (failure === "email_delivery_failed") return t("sendFailed");
    // The session ended meanwhile: said in the Banner, as on every entry
    // and account form, so the typed address stays and nothing is sent
    // again by itself (sessionEnded).
    if (sessionEnded(cause)) return errors("sessionExpired");
    if (
      failure === "email_already_confirmed" ||
      failure === "email_confirmation_off"
    ) {
      // The step is over: the page tells what is true.
      router.refresh();
      return "leaving";
    }
    return null;
  }

  function generalFailure(cause: unknown): string {
    if (
      cause instanceof TypeError ||
      code(cause) === "api_unreachable" ||
      !(cause instanceof ApiError)
    )
      return errors("network");
    return errors("generic");
  }

  return {
    email,
    check() {
      setNotYet(false);
      setChecked((count) => count + 1);
      startCheck(() => router.refresh());
    },
    checking,
    notYet,
    async resend() {
      if (sending.current || cooldown > 0) return;
      sending.current = true;
      setResending(true);
      setError(null);
      try {
        await resendConfirmation();
        startCooldown();
        notify({ kind: "success", title: t("resent", { email }) });
      } catch (cause) {
        const told = common(cause);
        if (told !== "leaving") setError(told ?? generalFailure(cause));
      } finally {
        sending.current = false;
        setResending(false);
      }
    },
    resending,
    cooldown,
    async change(typed) {
      if (moving.current) return "busy";
      const wanted = typed.trim();
      setError(null);
      if (wanted === "")
        return { field: "email", message: errors("emailMissing") };
      if (wanted.length > MAX_EMAIL_LENGTH)
        return { field: "email", message: t("unusable") };
      moving.current = true;
      setChanging(true);
      try {
        const me = await changeUnconfirmedEmail(wanted);
        setAnswered(me.user.email);
        startCooldown();
        // The footer ("Signed in as …") reads the server's address.
        router.refresh();
        return "changed";
      } catch (cause) {
        const failure = code(cause);
        if (failure === "email_unusable")
          return { field: "email", message: t("unusable") };
        if (failure === "email_change_limit")
          return { field: "email", message: t("changeLimit") };
        if (failure === "email_delivery_failed") {
          // Changed, but not mailed: the refresh brings the new address.
          router.refresh();
          return { message: t("sendFailed") };
        }
        const told = common(cause);
        if (told === "leaving") return "leaving";
        return { message: told ?? generalFailure(cause) };
      } finally {
        moving.current = false;
        setChanging(false);
      }
    },
    changing,
    error,
  };
}

export type ConfirmLinkState = "ready" | "same" | "none" | "other" | "invalid";

export type ConfirmLink = {
  state: ConfirmLinkState;
  /** The address the token proved; only after a successful press. */
  confirmedEmail: string | null;
  /**
   * Presses "Confirm address" (the form's `submit`, useEntryForm, which
   * sends one at a time): null once it was answered and the page shows
   * the answer's state, or the failure to show when the press could not
   * be answered (the network, the server failing): the link may still
   * work, so the page stays ready and says so in the form's Banner.
   */
  confirm(): Promise<EntryFailure<never> | null>;
};

/**
 * The mailed link's page (`/confirm-email?token=…`): opening it confirms
 * nothing; `confirm` posts the token in the request's body. Without a
 * token the state is `invalid` from the start. One answer for a wrong,
 * used or expired token and for an address confirmed already
 * (`confirmation_link_invalid`): `invalid`, which names nobody. A
 * success says whose address it was and whether this browser's session
 * is that account (`same`), another (`other`) or none (`none`).
 *
 * Once the press is answered, the history entry is replaced through the
 * router (`router.replace`): by `/` for `same` (the page does that), by
 * `/confirm-email` otherwise. A router navigation writes the entry anew,
 * so neither the URL nor Next's own state of the entry (which a raw
 * `history.replaceState` would carry over, `?token=` included) holds the
 * token afterwards. The token is never put in a link, a `next`, storage,
 * an attribute or an error.
 */
export function useConfirmLink(token: string | null): ConfirmLink {
  const errors = useT("authErrors");
  const router = useRouter();
  const [state, setState] = useState<ConfirmLinkState>(
    token ? "ready" : "invalid",
  );
  const [confirmedEmail, setConfirmedEmail] = useState<string | null>(null);

  /** The entry without the token, written anew by the router. */
  function forgetToken() {
    router.replace(confirmEmailHref());
  }

  return {
    state,
    confirmedEmail,
    async confirm() {
      if (!token || state !== "ready") return null;
      try {
        const answer = await confirmEmail(token);
        // `same`: the page replaces the entry by `/` itself.
        if (answer.session !== "same") forgetToken();
        setConfirmedEmail(answer.confirmedEmail);
        setState(answer.session);
        return null;
      } catch (cause) {
        if (
          code(cause) === "confirmation_link_invalid" ||
          // A token the contract refuses (too long) is no token.
          cause instanceof ZodError
        ) {
          forgetToken();
          setState("invalid");
          return null;
        }
        return {
          message:
            cause instanceof ApiError && code(cause) !== "api_unreachable"
              ? errors("generic")
              : errors("network"),
        };
      }
    },
  };
}
