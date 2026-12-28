"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { DevicePlatform } from "@netrics/contracts";

import {
  ApiError,
  apiErrorMessage,
  approveDevice,
  lookupPairing,
} from "@/lib/api";
import { completePairingCode } from "@/lib/device-platform";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * Pairing a screen (spec "Pair a screen"): the state of the form the
 * Screens flyout (`?pair=1`) and /devices/approve share (PairingForm).
 *
 * - The code is shown as the TV shows it: upper case, grouped in fours
 *   (ABCD-EFGH). Lower case, spaces and a dash are the same code
 *   (Review Focus 4); completePairingCode decides when it is whole.
 * - A complete code is looked up once (a miss counts as a failed
 *   approval on the server), again only when the code changes, to
 *   suggest a name by the platform its device reported. The suggestion
 *   fills a Name nobody typed in, and only while the person is not in
 *   it: an answer that comes while the Name has the focus shows only as
 *   its placeholder and fills it as the focus leaves, if still untouched
 *   (filled under the caret, the person's typing went after it: "Apple
 *   TVLobby TV", #1392). Once the person has edited the Name, nothing
 *   is written into it any more; Pair screen still falls back to the
 *   suggestion for a Name left empty. A
 *   code the server does not know (wrong, expired or used: it answers
 *   the same for all three) is the Code field's error at once.
 * - A code the server already called unknown (at the lookup or a Pair
 *   screen) is not sent again: it would only cost another of the
 *   person's ten attempts (the server's limit, unchanged).
 * - submit() pairs: one request at a time (a second call while the first
 *   is pending sends nothing and answers null). A problem with the code is the
 *   Code field's error, one with the dashboard the Show field's; any
 *   other failure is the form's; every field keeps what was in it.
 * - dirty while it differs from how it opened (edit then revert is
 *   clean), and clean once paired.
 *
 * The code is a secret: it lives in this state and in the request body
 * only. It is never logged, written to the URL or to history state.
 */

/** The length of a pairing code without its dash (server: CODE_LENGTH). */
const CODE_LENGTH = 8;

/**
 * A code as typed, shown as the TV shows it: upper case, without spaces
 * and dashes, at most eight characters, a dash after the fourth.
 */
export function groupPairingCode(text: string): string {
  const plain = text.toUpperCase().replace(/[\s-]/g, "").slice(0, CODE_LENGTH);
  return plain.length > 4 ? `${plain.slice(0, 4)}-${plain.slice(4)}` : plain;
}

/** The dashboard problems the server can answer an approval with. */
const DASHBOARD_CODES = new Set([
  "dashboard_not_found",
  "dashboard_archived",
  "project_archived",
]);

export type Pairing = {
  /** As shown: grouped; completePairingCode decides when it is whole. */
  code: string;
  setCode(text: string): void;
  dashboardId: string | null;
  setDashboardId(id: string | null): void;
  name: string;
  setName(text: string): void;
  /** The Name field took or lost the focus (the form's onFocus, onBlur). */
  setNameFocused(focused: boolean): void;
  /** By the platform the complete code's device reported; null before. */
  suggestedName: string | null;
  dirty: boolean;
  submitting: boolean;
  /** Wrong, expired, used, incomplete or missing, at the Code field. */
  codeError: string | null;
  /** The chosen dashboard is gone or archived, at the Show field. */
  dashboardError: string | null;
  /** No name and no suggestion, at the Name field. */
  nameError: string | null;
  /** Anything else (the network, the server): the form's. */
  error: string | null;
  /** Pairs; the new screen, or null when refused here or by the server. */
  submit(): Promise<{ deviceId: string; name: string } | null>;
};

export function usePairing(input: {
  workspaceId: string;
  initialCode?: string;
  initialDashboardId?: string | null;
}): Pairing {
  const t = useT("devices");
  const locale = useLocale();
  const { workspaceId } = input;
  const [initial] = useState(() => ({
    code: groupPairingCode(input.initialCode ?? ""),
    dashboardId: input.initialDashboardId ?? null,
  }));
  const [code, setCodeState] = useState(initial.code);
  const [dashboardId, setDashboardIdState] = useState(initial.dashboardId);
  const [name, setNameState] = useState("");
  /** What the form put in Name itself (the suggestion): not typed. */
  const [autoName, setAutoName] = useState("");
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [paired, setPaired] = useState(false);

  const complete = completePairingCode(code);
  // The person edited the Name (never written into after that), and
  // whether it has the focus now (written into only once it leaves).
  const nameEdited = useRef(false);
  const nameFocused = useRef(false);
  // The newest values for answers that arrive later.
  const latest = useRef({ complete, name, autoName });
  latest.current = { complete, name, autoName };

  const platformName = useCallback(
    (platform: DevicePlatform | null) =>
      // An app that reports no platform is the Apple TV app before #406.
      t(`platforms.${platform ?? "tvos"}`),
    [t],
  );

  // Once per complete code: the platform its device reported.
  const lookedUp = useRef<string | null>(null);
  // Codes the server called unknown (wrong, expired or used): each try
  // counts against the person's ten, so one is never sent again.
  const rejected = useRef(new Set<string>());
  useEffect(() => {
    if (complete === null || lookedUp.current === complete) return;
    lookedUp.current = complete;
    const asked = complete;
    lookupPairing(asked)
      .then(({ pairing }) => {
        if (latest.current.complete !== asked) return;
        const suggestion = platformName(pairing.platform);
        setSuggestedName(suggestion);
        // Untouched: the Name is what the form put there (or empty),
        // and the person is not in it.
        if (
          !nameEdited.current &&
          !nameFocused.current &&
          latest.current.name === latest.current.autoName
        ) {
          setNameState(suggestion);
          setAutoName(suggestion);
        }
      })
      .catch((cause: unknown) => {
        if (cause instanceof ApiError && cause.code === "pairing_not_found")
          rejected.current.add(asked);
        if (latest.current.complete !== asked) return;
        if (cause instanceof ApiError && cause.code === "pairing_not_found")
          setCodeError(t("pairing.codeInvalid"));
        else if (
          cause instanceof ApiError &&
          cause.code === "too_many_attempts"
        )
          setCodeError(apiErrorMessage(cause, locale));
        // Anything else: the approval says it, if it is still a problem.
      });
  }, [complete, platformName, t, locale]);

  const shownCode = useRef(code);
  shownCode.current = code;
  const setCode = useCallback((text: string) => {
    const next = groupPairingCode(text);
    if (next === shownCode.current) return;
    shownCode.current = next;
    setCodeState(next);
    setCodeError(null);
    setError(null);
    setSuggestedName(null);
  }, []);
  const setDashboardId = useCallback((id: string | null) => {
    setDashboardIdState(id);
    setDashboardError(null);
    setError(null);
  }, []);
  const setName = useCallback((text: string) => {
    nameEdited.current = true;
    setNameState(text);
    setNameError(null);
    setError(null);
  }, []);

  // Leaving an untouched Name: the suggestion that came meanwhile.
  const pending = useRef(suggestedName);
  pending.current = suggestedName;
  const setNameFocused = useCallback((focused: boolean) => {
    nameFocused.current = focused;
    const suggestion = pending.current;
    if (
      focused ||
      nameEdited.current ||
      suggestion === null ||
      latest.current.name !== latest.current.autoName
    )
      return;
    setNameState(suggestion);
    setAutoName(suggestion);
  }, []);

  const inFlight =
    useRef<Promise<{ deviceId: string; name: string } | null>>(null);
  const submit = useCallback((): Promise<{
    deviceId: string;
    name: string;
  } | null> => {
    // One request at a time: a second Pair screen while the first is
    // pending sends nothing and answers null (the first one reports).
    if (inFlight.current) return Promise.resolve(null);
    if (code === "") {
      setCodeError(t("pairing.codeRequired"));
      return Promise.resolve(null);
    }
    if (complete === null) {
      setCodeError(t("pairing.codeIncomplete"));
      return Promise.resolve(null);
    }
    if (rejected.current.has(complete)) {
      // Known to be refused: ask for the code the screen shows now.
      setCodeError(t("pairing.codeInvalid"));
      return Promise.resolve(null);
    }
    const sent = name.trim() || suggestedName;
    if (!sent) {
      setNameError(t("pairing.nameRequired"));
      return Promise.resolve(null);
    }
    setSubmitting(true);
    setCodeError(null);
    setDashboardError(null);
    setNameError(null);
    setError(null);
    const request = (async () => {
      try {
        const { device } = await approveDevice(workspaceId, {
          code: complete,
          name: sent,
          dashboardId,
        });
        setPaired(true);
        return { deviceId: device.id, name: device.name };
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === "pairing_not_found") {
          rejected.current.add(complete);
          setCodeError(t("pairing.codeInvalid"));
        } else if (
          cause instanceof ApiError &&
          cause.code === "too_many_attempts"
        )
          setCodeError(apiErrorMessage(cause, locale));
        else if (cause instanceof ApiError && DASHBOARD_CODES.has(cause.code))
          setDashboardError(apiErrorMessage(cause, locale));
        else setError(apiErrorMessage(cause, locale));
        return null;
      } finally {
        inFlight.current = null;
        setSubmitting(false);
      }
    })();
    inFlight.current = request;
    return request;
  }, [
    code,
    complete,
    name,
    suggestedName,
    dashboardId,
    workspaceId,
    t,
    locale,
  ]);

  const dirty =
    !paired &&
    (code !== initial.code ||
      dashboardId !== initial.dashboardId ||
      name !== autoName);

  return {
    code,
    setCode,
    dashboardId,
    setDashboardId,
    name,
    setName,
    setNameFocused,
    suggestedName,
    dirty,
    submitting,
    codeError,
    dashboardError,
    nameError,
    error,
    submit,
  };
}
