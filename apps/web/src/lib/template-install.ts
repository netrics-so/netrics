"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, apiErrorMessage, type TemplateKind } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import {
  restoreKeptInstall,
  writeKeptInstall,
  type MadeInstall,
} from "@/lib/template-install-session";
import { randomUuid } from "@/lib/uuid";

/*
 * The install core both template wizards share (the App Portfolio's and
 * the Developer Portfolio's): what is the same in both, with the template
 * supplying what differs (its options request, its request body, where
 * its errors belong, its own choices).
 *
 * - The sources: the page's read, or read here when the page could not
 *   (and again on "Try again").
 * - The session's install (lib/template-install-session): read after
 *   hydration and checked with the server; Done for one made, the same
 *   request id for one sent and not answered (`checked` until then).
 * - One install at a time, and none after it succeeded: a second call
 *   while one is on its way waits for the same answer. It is kept for the
 *   session before it is sent, so leaving and coming back never makes a
 *   second one.
 * - A source the server refused: the sources are read again, the
 *   template unticks what can no longer be used (and goes back to
 *   Sources), and the field says which.
 * - The request id answered for other choices (409
 *   store_template_request_reused: an attempt that went out, then the
 *   choices changed): that install exists, so Done shows it; when it
 *   cannot be shown (its list could not be read), `reusedRequest` says
 *   so, for Review to offer a new setup. The install
 *   made with it gone (409 store_template_removed): a new request id, so
 *   Create makes a new one.
 * - "Install another": forgets the install, a new request id, the
 *   template's fresh choices.
 */

/** What every template's options hold: its sources. */
export type InstallOptions = {
  connections: ReadonlyArray<{
    id: string;
    name: string;
    setupPending: boolean;
  }>;
};

/** An error the server tied to one choice, said at its field. */
export type InstallFieldError<F extends string> = {
  field: F;
  message: string;
};

/** What the template sends: its body, and what the answer made. */
export type InstallSend = {
  /** The dashboard's name, as sent (kept for Done). */
  name: string;
  /** Sends the install with this request id; what it made. */
  send: (
    requestId: string,
  ) => Promise<{ dashboardId: string; omitted: readonly string[] }>;
};

export type TemplateInstallConfig<
  O extends InstallOptions,
  F extends string,
> = {
  template: TemplateKind;
  workspaceId: string;
  /** The page's read of the sources; null: it failed, read here. */
  options: O | null;
  readOptions: () => Promise<O>;
  /** Sources read here because the page could not: the first choice. */
  onFirstOptions: (options: O) => void;
  /** The field a refusal belongs to (null: said on Review). */
  errorField: (code: string) => F | null;
  /** The field of a refused source (its message is worked out here). */
  sourcesField: F;
  /** The message at any other field. */
  fieldMessage: (field: F) => string;
  /**
   * A source the server refused: untick every chosen source not in
   * `usable` (and what goes with it), back to Sources.
   */
  dropUnusable: (usable: ReadonlySet<string>) => void;
  /** The chosen ready sources, as they are now. */
  chosen: () => ReadonlyArray<{ id: string; name: string }>;
  messages: {
    sourceGone: string;
    sourceUnusable: (count: number, names: string) => string;
  };
};

/** The ids of the sources an install can use: set up. */
export function readyIds(options: InstallOptions | null): string[] {
  return (options?.connections ?? [])
    .filter((connection) => !connection.setupPending)
    .map((connection) => connection.id);
}

export function useTemplateInstall<O extends InstallOptions, F extends string>(
  config: TemplateInstallConfig<O, F>,
) {
  const { template, workspaceId } = config;
  const locale = useLocale();
  // The template's callbacks of the latest render.
  const latest = useRef(config);
  latest.current = config;

  const [options, setOptions] = useState<O | null>(config.options);
  const [optionsState, setOptionsState] = useState<
    "ready" | "loading" | "failed"
  >(config.options ? "ready" : "loading");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The last failure was a reused request id Done could not show. */
  const [reusedRequest, setReusedRequest] = useState(false);
  const [fieldError, setFieldError] = useState<InstallFieldError<F> | null>(
    null,
  );
  const [result, setResult] = useState<MadeInstall | null>(null);
  const [requestId, setRequestId] = useState(randomUuid);

  // The sources, read here when the page could not (and on "Try again").
  const initialized = useRef(config.options !== null);
  const reloadOptions = useCallback(async () => {
    setOptionsState("loading");
    try {
      const value = await latest.current.readOptions();
      setOptions(value);
      if (!initialized.current) {
        initialized.current = true;
        latest.current.onFirstOptions(value);
      }
      setOptionsState("ready");
    } catch {
      setOptionsState("failed");
    }
  }, []);
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (config.options || loadedOnce.current) return;
    loadedOnce.current = true;
    void reloadOptions();
  }, [config.options, reloadOptions]);

  // The install this session made already: Done for it, never a fresh
  // wizard. Read after hydration (the server has no session storage) and
  // checked against the installs the server lists and their dashboard:
  // one that is gone is forgotten; one sent and not answered keeps its
  // request id. Until then the wizard shows no step (`checked`).
  const [checked, setChecked] = useState(false);
  const installed = useRef(false);
  useEffect(() => {
    let alive = true;
    void restoreKeptInstall(template, workspaceId)
      .then((kept) => {
        if (!alive || installed.current) return;
        if (kept.kind === "made") {
          installed.current = true;
          setRequestId(kept.install.requestId);
          setResult(kept.install);
        } else if (kept.kind === "pending") setRequestId(kept.requestId);
      })
      .finally(() => {
        if (alive) setChecked(true);
      });
    return () => {
      alive = false;
    };
  }, [template, workspaceId]);

  /** Every change of a choice: unsaved from here on; a failure is history. */
  const changed = useCallback(() => {
    setTouched(true);
    setError(null);
    setReusedRequest(false);
    setFieldError(null);
  }, []);

  /** A refused source: read the sources again, untick it, say which. */
  async function sourceRefused(): Promise<string> {
    const { readOptions, dropUnusable, chosen, messages } = latest.current;
    let fresh: O | null = null;
    try {
      fresh = await readOptions();
    } catch {
      // The message below still says what to do.
    }
    if (!fresh) return messages.sourceGone;
    const usable = new Set(readyIds(fresh));
    const lost = chosen().filter((connection) => !usable.has(connection.id));
    setOptions(fresh);
    dropUnusable(usable);
    const pending = lost.filter((connection) =>
      fresh.connections.some((entry) => entry.id === connection.id),
    );
    return pending.length
      ? messages.sourceUnusable(
          pending.length,
          new Intl.ListFormat(locale, { type: "conjunction" }).format(
            pending.map((connection) => connection.name),
          ),
        )
      : messages.sourceGone;
  }

  // One install at a time, and none after it succeeded.
  const inFlight = useRef<Promise<boolean> | null>(null);
  function install({ name, send }: InstallSend): Promise<boolean> {
    if (installed.current) return Promise.resolve(true);
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      setSubmitting(true);
      setError(null);
      setReusedRequest(false);
      setFieldError(null);
      try {
        // Kept before it is sent: leaving while it is on its way, and
        // coming back, never installs a second one (the same request id
        // answers the same install, or is refused for other choices).
        writeKeptInstall(template, workspaceId, { requestId, name });
        const answer = await send(requestId);
        installed.current = true;
        const made: MadeInstall = {
          requestId,
          dashboardId: answer.dashboardId,
          name,
          omitted: [...answer.omitted],
        };
        writeKeptInstall(template, workspaceId, made);
        setResult(made);
        return true;
      } catch (cause) {
        const code = cause instanceof ApiError ? cause.code : null;
        if (code === "store_template_request_reused") {
          // Made already with this request id (other choices): Done for
          // that install, as a reload would show it.
          const kept = await restoreKeptInstall(template, workspaceId);
          if (kept.kind === "made") {
            installed.current = true;
            setResult(kept.install);
            return true;
          }
          setRequestId(randomUuid());
          setReusedRequest(true);
        } else if (code === "store_template_removed") {
          // Its dashboard was deleted meanwhile: a new install next time.
          writeKeptInstall(template, workspaceId, null);
          setRequestId(randomUuid());
        }
        const { errorField, sourcesField, fieldMessage } = latest.current;
        const field = code ? errorField(code) : null;
        if (field === sourcesField)
          setFieldError({ field, message: await sourceRefused() });
        else if (field !== null)
          setFieldError({ field, message: fieldMessage(field) });
        else setError(apiErrorMessage(cause, locale));
        return false;
      } finally {
        setSubmitting(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }

  /**
   * "Install another": forgets the install this session made and starts
   * anew with its own request id; `fresh` resets the template's choices.
   */
  function startOver(fresh: () => void) {
    writeKeptInstall(template, workspaceId, null);
    installed.current = false;
    inFlight.current = null;
    setResult(null);
    setRequestId(randomUuid());
    setTouched(false);
    setError(null);
    setReusedRequest(false);
    setFieldError(null);
    fresh();
  }

  return {
    options,
    setOptions,
    optionsState,
    reloadOptions,
    /** The session's install was looked for: the step can be shown. */
    checked,
    changed,
    /** Changed and not installed: leaving asks. */
    dirty: touched && result === null,
    submitting,
    error,
    /**
     * The request id was answered for other choices, and Done could not
     * show that install: Review offers a new setup beside the error.
     */
    reusedRequest,
    fieldError,
    result,
    install,
    startOver,
  };
}
