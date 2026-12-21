"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  DEVELOPER_TEMPLATE_CONNECTIONS_MAX,
  type DeveloperTemplateOptions,
} from "@netrics/contracts";

import {
  ApiError,
  apiErrorMessage,
  getDeveloperTemplateOptions,
  installDeveloperTemplate,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  restoreKeptInstall,
  templateInstallKey,
  writeKeptInstall,
  type MadeInstall,
} from "@/lib/template-install-session";
import { randomUuid } from "@/lib/uuid";

/*
 * The Developer Portfolio install wizard's steps, state and request
 * (stage 3, plan Task 23; spec "Templates"), apart from its markup
 * (install-wizard.tsx).
 *
 * The step lives in the URL (`?step=`, packages/ui README "Wizard") and
 * never resolves ahead of what is filled in (Review Focus 4): the choices
 * live in memory, so a reload steps back to Sources (the leave guard asks
 * first while anything was changed).
 *
 * An install is sent once: a second call while the first is on its way
 * gets the same answer, and once it succeeded nothing is sent again. The
 * install is kept for the browser session before it is sent and once it
 * is made (lib/template-install-session, ids and names only), so a
 * reload, a link to an earlier step, Back from the new dashboard or a
 * Leave while it was on its way shows Done for it (while the server still
 * lists it and its dashboard exists), never a fresh wizard that would
 * make a second portfolio; "Install another" on Done forgets it on
 * purpose.
 */

export const DEVELOPER_INSTALL_STEPS = ["sources", "review", "done"] as const;
export type DeveloperInstallStep = (typeof DEVELOPER_INSTALL_STEPS)[number];

const isStep = (value: string | undefined): value is DeveloperInstallStep =>
  (DEVELOPER_INSTALL_STEPS as readonly (string | undefined)[]).includes(value);

/**
 * The step a URL opens: "done" for any step once installed (and only
 * then), never ahead of what is filled in; unknown → "sources".
 * `sources`: the ready sources chosen, once the Sources step was
 * confirmed in this visit within the limit (0 before).
 */
export function resolveDeveloperStep(
  param: string | undefined,
  state: { sources: number; installed: boolean },
): DeveloperInstallStep {
  if (state.installed) return "done";
  if (!isStep(param) || param === "sources" || state.sources === 0)
    return "sources";
  return "review";
}

/** A step's URL on the wizard's page. */
export function developerStepHref(
  base: string,
  step: DeveloperInstallStep,
): string {
  return `${base}?step=${step}`;
}

/**
 * Where an install the server refused belongs: a source it cannot use
 * (setup unfinished, deleted, not of the template's connectors) at the
 * sources. Null: any other failure, said on the review, choices kept.
 */
export function installErrorField(code: string): "sources" | null {
  switch (code) {
    case "connection_setup_pending":
    case "connection_not_found":
    case "developer_connector_required":
      return "sources";
    default:
      return null;
  }
}

/** What Done shows: the finished install. */
export type DeveloperInstallResult = {
  requestId: string;
  dashboardId: string;
  omittedProjects: string[];
};

/**
 * The session storage key of a workspace's Developer Portfolio install
 * (lib/template-install-session).
 */
export function storedInstallKey(workspaceId: string): string {
  return templateInstallKey("developer", workspaceId);
}

const asResult = (made: MadeInstall): DeveloperInstallResult => ({
  requestId: made.requestId,
  dashboardId: made.dashboardId,
  omittedProjects: made.omitted,
});

export type DeveloperConnection =
  DeveloperTemplateOptions["connections"][number];

export type DeveloperInstallInput = {
  workspaceId: string;
  /** The page's read of the sources; null: it failed, read here. */
  options: DeveloperTemplateOptions | null;
  /**
   * The member's active project: the dashboard, preparations and
   * measures start in it (#573).
   */
  projectId: string | null;
};

/** The ready sources a new wizard starts with: all of them. */
const readyIds = (options: DeveloperTemplateOptions | null): string[] =>
  (options?.connections ?? [])
    .filter((connection) => !connection.setupPending)
    .map((connection) => connection.id);

export function useDeveloperInstall(input: DeveloperInstallInput) {
  const { workspaceId, projectId } = input;
  const locale = useLocale();
  const t = useT("developerInstall");
  const defaultName = useT("developerTemplate")("defaultName");

  const [options, setOptions] = useState<DeveloperTemplateOptions | null>(
    input.options,
  );
  const [optionsState, setOptionsState] = useState<
    "ready" | "loading" | "failed"
  >(input.options ? "ready" : "loading");
  const [name, setNameState] = useState(defaultName);
  const [selected, setSelected] = useState<string[]>(() =>
    readyIds(input.options),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<DeveloperInstallResult | null>(null);
  const [requestId, setRequestId] = useState(randomUuid);
  // The install this session made already: Done for it, never a fresh
  // wizard. Read after hydration (the server has no session storage) and
  // checked against the installs the server lists and their dashboard
  // (lib/template-install-session): one that is gone is forgotten; one
  // sent and not answered keeps its request id. Until then the wizard
  // shows no step and does not correct its URL (`checked`).
  const [checked, setChecked] = useState(false);
  const installed = useRef(false);
  useEffect(() => {
    let alive = true;
    void restoreKeptInstall("developer", workspaceId)
      .then((kept) => {
        if (!alive || installed.current) return;
        if (kept.kind === "made") {
          installed.current = true;
          setNameState(kept.install.name);
          setRequestId(kept.install.requestId);
          setResult(asResult(kept.install));
        } else if (kept.kind === "pending") setRequestId(kept.requestId);
      })
      .finally(() => {
        if (alive) setChecked(true);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId]);

  // The sources, read here when the page could not (and on "Try again").
  const initialized = useRef(input.options !== null);
  const reloadOptions = useCallback(async () => {
    setOptionsState("loading");
    try {
      const value = await getDeveloperTemplateOptions(workspaceId);
      setOptions(value);
      if (!initialized.current) {
        initialized.current = true;
        setSelected(readyIds(value));
      }
      setOptionsState("ready");
    } catch {
      setOptionsState("failed");
    }
  }, [workspaceId]);
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (input.options || loadedOnce.current) return;
    loadedOnce.current = true;
    void reloadOptions();
  }, [input.options, reloadOptions]);

  const connections = options?.connections ?? [];
  /** The chosen sources that are ready (what the install sends), in order. */
  const chosenConnections = connections.filter(
    (connection) =>
      !connection.setupPending && selected.includes(connection.id),
  );
  const chosen: ReadonlySet<string> = new Set(
    chosenConnections.map((connection) => connection.id),
  );
  const limitError =
    chosen.size > DEVELOPER_TEMPLATE_CONNECTIONS_MAX
      ? t("sources.tooMany", { max: DEVELOPER_TEMPLATE_CONNECTIONS_MAX })
      : null;
  /** What Create cannot be sent without (Review's "Before you create it"). */
  const missing: "name"[] = name.trim() ? [] : ["name"];

  function change() {
    setTouched(true);
    setError(null);
    setFieldError(null);
  }
  function setName(value: string) {
    change();
    setNameState(value);
  }
  /** Ticks or unticks a ready source; a source being set up stays out. */
  function toggle(id: string) {
    const connection = connections.find((entry) => entry.id === id);
    if (!connection || connection.setupPending) return;
    change();
    setSelected((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
  }
  /** Continue on Sources: true when a ready source and no more than the limit are chosen. */
  function confirmSources(): boolean {
    if (chosen.size === 0 || limitError) return false;
    setConfirmed(true);
    return true;
  }

  /** A source the server refused: read the sources again, untick it. */
  async function sourceRefused(): Promise<string> {
    let fresh: DeveloperTemplateOptions | null = null;
    try {
      fresh = await getDeveloperTemplateOptions(workspaceId);
    } catch {
      // The message below still says what to do.
    }
    if (!fresh) return t("errors.sourceGone");
    const usable = new Set(readyIds(fresh));
    const lost = chosenConnections.filter(
      (connection) => !usable.has(connection.id),
    );
    setOptions(fresh);
    setSelected((current) => current.filter((id) => usable.has(id)));
    const pending = lost.filter((connection) =>
      fresh.connections.some((entry) => entry.id === connection.id),
    );
    return pending.length
      ? t("errors.sourceUnusable", {
          count: pending.length,
          names: new Intl.ListFormat(locale, { type: "conjunction" }).format(
            pending.map((connection) => connection.name),
          ),
        })
      : t("errors.sourceGone");
  }

  const inFlight = useRef<Promise<boolean> | null>(null);
  function install(): Promise<boolean> {
    if (installed.current) return Promise.resolve(true);
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      setSubmitting(true);
      setError(null);
      setFieldError(null);
      try {
        const trimmed = name.trim();
        // Kept before it is sent: leaving while it is on its way, and
        // coming back, never installs a second one (the same request id
        // answers the same install, or is refused for other choices).
        writeKeptInstall("developer", workspaceId, {
          requestId,
          name: trimmed,
        });
        const answer = await installDeveloperTemplate(workspaceId, {
          ...(projectId ? { projectId } : {}),
          requestId,
          name: trimmed,
          connections: chosenConnections.map((connection) => connection.id),
          links: [],
        });
        installed.current = true;
        const made: MadeInstall = {
          requestId,
          dashboardId: answer.dashboardId,
          name: trimmed,
          omitted: answer.omittedProjects ?? [],
        };
        writeKeptInstall("developer", workspaceId, made);
        setResult(asResult(made));
        return true;
      } catch (cause) {
        if (
          cause instanceof ApiError &&
          installErrorField(cause.code) === "sources"
        ) {
          // Back to Sources: the choice there has to change first.
          setConfirmed(false);
          setFieldError(await sourceRefused());
        } else setError(apiErrorMessage(cause, locale));
        return false;
      } finally {
        setSubmitting(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }

  /** "Install another": forgets the finished install, starts anew. */
  function startOver() {
    writeKeptInstall("developer", workspaceId, null);
    installed.current = false;
    inFlight.current = null;
    setResult(null);
    setRequestId(randomUuid());
    setNameState(defaultName);
    setSelected(readyIds(options));
    setConfirmed(false);
    setTouched(false);
    setError(null);
    setFieldError(null);
  }

  return {
    options,
    optionsState,
    reloadOptions,
    name,
    setName,
    chosen,
    /** The chosen ready sources, in the options' order. */
    chosenConnections,
    toggle,
    limitError,
    confirmSources,
    /** For resolveDeveloperStep: chosen, once confirmed in this visit. */
    sources: confirmed && !limitError ? chosen.size : 0,
    missing,
    /** Changed and not installed: leaving asks. */
    dirty: touched && result === null,
    submitting,
    error,
    /** A refused source, said at the sources. */
    fieldError,
    result,
    /** The session's install was looked for: the step can be shown. */
    checked,
    install,
    startOver,
  };
}

export type DeveloperInstall = ReturnType<typeof useDeveloperInstall>;
