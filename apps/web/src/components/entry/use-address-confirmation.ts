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
import { useT } from "@/lib/i18n/client";
import { replacePageState } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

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
  /** Changes the address and sends a link to it; true when it was changed. */
  change(email: string): Promise<boolean>;
  changing: boolean;
  /** The address field's error: unusable, or the changes of a day used up. */
  changeError: string | null;
  /** Too many mails, or the mail could not be sent (the step's Banner). */
  error: string | null;
};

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
 *   and `email_change_limit` are the field's error.
 * - A 403 that says the step is over (confirmed meanwhile, or the
 *   installation stopped sending mail) and a 401 refresh the page, which
 *   then shows what is true.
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
  const [changeError, setChangeError] = useState<string | null>(null);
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

  /** A failure both requests share; true when it was told here. */
  function common(cause: unknown): boolean {
    const failure = code(cause);
    if (failure === "email_send_limit") {
      setError(t("tooMany"));
      return true;
    }
    if (failure === "email_delivery_failed") {
      setError(t("sendFailed"));
      return true;
    }
    if (
      failure === "email_already_confirmed" ||
      failure === "email_confirmation_off" ||
      (cause instanceof ApiError && cause.status === 401)
    ) {
      // The step is over (or the session): the page tells what is true.
      router.refresh();
      return true;
    }
    return false;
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
        if (!common(cause)) setError(generalFailure(cause));
      } finally {
        sending.current = false;
        setResending(false);
      }
    },
    resending,
    cooldown,
    async change(typed) {
      if (moving.current) return false;
      const wanted = typed.trim();
      setError(null);
      setChangeError(null);
      if (wanted === "") {
        setChangeError(errors("emailMissing"));
        return false;
      }
      if (wanted.length > MAX_EMAIL_LENGTH) {
        setChangeError(t("unusable"));
        return false;
      }
      moving.current = true;
      setChanging(true);
      try {
        const me = await changeUnconfirmedEmail(wanted);
        setAnswered(me.user.email);
        startCooldown();
        // The footer ("Signed in as …") reads the server's address.
        router.refresh();
        return true;
      } catch (cause) {
        const failure = code(cause);
        if (failure === "email_unusable") setChangeError(t("unusable"));
        else if (failure === "email_change_limit")
          setChangeError(t("changeLimit"));
        else if (failure === "email_delivery_failed") {
          // Changed, but not mailed: the refresh brings the new address.
          setError(t("sendFailed"));
          router.refresh();
        } else if (!common(cause)) setError(generalFailure(cause));
        return false;
      } finally {
        moving.current = false;
        setChanging(false);
      }
    },
    changing,
    changeError,
    error,
  };
}

export type ConfirmLinkState =
  "ready" | "confirming" | "same" | "none" | "other" | "invalid";

export type ConfirmLink = {
  state: ConfirmLinkState;
  /** The address the token proved; only after a successful press. */
  confirmedEmail: string | null;
  /** Presses "Confirm address": one request, however often it is called. */
  confirm(): void;
  /**
   * The press could not be answered (the network, the server failing):
   * the link may still work, so the page stays ready and says so.
   */
  error: string | null;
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
 * Once the press is answered, the token is taken out of the address bar
 * (the history entry is replaced by `/confirm-email`): it is used, and
 * nothing of it stays in the history. The token is never put in a link,
 * a `next`, storage, an attribute or an error.
 */
export function useConfirmLink(token: string | null): ConfirmLink {
  const errors = useT("authErrors");
  const [state, setState] = useState<ConfirmLinkState>(
    token ? "ready" : "invalid",
  );
  const [confirmedEmail, setConfirmedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  function forgetToken() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    replacePageState(`${url.pathname}${url.search}`);
  }

  async function press(sent: string) {
    setState("confirming");
    setError(null);
    try {
      const answer = await confirmEmail(sent);
      forgetToken();
      setConfirmedEmail(answer.confirmedEmail);
      setState(answer.session);
    } catch (cause) {
      if (
        code(cause) === "confirmation_link_invalid" ||
        // A token the contract refuses (too long) is no token.
        cause instanceof ZodError
      ) {
        forgetToken();
        setState("invalid");
      } else {
        setState("ready");
        setError(
          cause instanceof ApiError && code(cause) !== "api_unreachable"
            ? errors("generic")
            : errors("network"),
        );
      }
    } finally {
      running.current = false;
    }
  }

  return {
    state,
    confirmedEmail,
    confirm() {
      if (running.current || !token || state !== "ready") return;
      running.current = true;
      void press(token);
    },
    error,
  };
}
