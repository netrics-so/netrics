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
 * finished install (its ids and names, nothing secret) is kept for the
 * browser session (sessionStorage), so a reload, a link to an earlier
 * step or Back from the new dashboard shows Done for it, not a fresh
 * wizard that would make a second portfolio; "Install another" on Done
 * forgets it on purpose.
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

/** The finished install, kept for the browser session. */
type Stored = DeveloperInstallResult & { name: string };

/** sessionStorage key of a workspace's finished Developer Portfolio install. */
export function storedInstallKey(workspaceId: string): string {
  return `netrics.templateInstall.developer.${workspaceId}`;
}

function readStored(workspaceId: string): Stored | null {
  try {
    const raw = window.sessionStorage.getItem(storedInstallKey(workspaceId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Stored>;
    return typeof value.requestId === "string" &&
      typeof value.dashboardId === "string" &&
      typeof value.name === "string" &&
      Array.isArray(value.omittedProjects)
      ? {
          requestId: value.requestId,
          dashboardId: value.dashboardId,
          name: value.name,
          omittedProjects: value.omittedProjects.filter(
            (entry): entry is string => typeof entry === "string",
          ),
        }
      : null;
  } catch {
    return null;
  }
}

function writeStored(workspaceId: string, value: Stored | null): void {
  try {
    if (value)
      window.sessionStorage.setItem(
        storedInstallKey(workspaceId),
        JSON.stringify(value),
      );
    else window.sessionStorage.removeItem(storedInstallKey(workspaceId));
  } catch {
    // Storage refused (private mode, full): Done holds in this mount.
  }
}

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
  // The session's finished install is read after hydration (the server
  // knows nothing of it); until then the wizard does not correct its URL.
  const [restored, setRestored] = useState(false);
  const installed = useRef(false);

  useEffect(() => {
    const stored = readStored(workspaceId);
    if (stored) {
      installed.current = true;
      setNameState(stored.name);
      setRequestId(stored.requestId);
      setResult({
        requestId: stored.requestId,
        dashboardId: stored.dashboardId,
        omittedProjects: stored.omittedProjects,
      });
    }
    setRestored(true);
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
        const answer = await installDeveloperTemplate(workspaceId, {
          ...(projectId ? { projectId } : {}),
          requestId,
          name: trimmed,
          connections: chosenConnections.map((connection) => connection.id),
          links: [],
        });
        installed.current = true;
        const done = {
          requestId,
          dashboardId: answer.dashboardId,
          omittedProjects: answer.omittedProjects ?? [],
        };
        writeStored(workspaceId, { ...done, name: trimmed });
        setResult(done);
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
    writeStored(workspaceId, null);
    installed.current = false;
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
    /** The session's finished install has been looked for. */
    restored,
    install,
    startOver,
  };
}

export type DeveloperInstall = ReturnType<typeof useDeveloperInstall>;
