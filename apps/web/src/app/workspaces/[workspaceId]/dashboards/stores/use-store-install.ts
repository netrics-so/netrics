"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { StoreTemplateOptions } from "@netrics/contracts";

import {
  ApiError,
  apiErrorMessage,
  dashboardExists,
  installStoreTemplate,
  listConnectionResources,
  listStoreTemplateOptions,
  readStoreTemplateInstalls,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { randomUuid } from "@/lib/uuid";

import {
  installErrorPlace,
  missingItems,
  wizardSuggestions,
  type InstallErrorField,
  type MissingItem,
  type ProductGroup,
  type StoreInstallStep,
} from "./install-steps";

/*
 * The App Portfolio install wizard's state and requests (plan Task 22),
 * apart from its markup: the choices of every step, the store sources
 * (read by the page, or here when the page could not), refreshing the
 * apps, and the one install request.
 *
 * Every choice stays in memory across the steps and through a failed
 * install. An install is sent once: a second call while the first is on
 * its way waits for the same answer, and after it succeeded Install sends
 * nothing again (the request id would be refused with other choices, and
 * the same choices would answer the same dashboard).
 */

export type StoreConnection = StoreTemplateOptions["connections"][number];

/** An app of a chosen source, as the pickers offer it. */
export type AppChoice = {
  /** `<connectionId>:<appId>`. */
  key: string;
  connectionId: string;
  appId: string;
  name: string;
  /** The source's name: tells two apps of one name apart. */
  account: string;
  connectorId: string;
  /** Its web domains (#987); none when unknown. */
  domains: string[];
};

export type StoreInstallState = {
  name: string;
  /** The chosen sources' ids. */
  selected: string[];
  mode: "portfolio" | "app";
  /** The app shown alone (`mode: "app"`), as an AppChoice key; "" for none. */
  scope: string;
  groups: ProductGroup[];
  /** The Sources step was confirmed (Continue) in this visit. */
  sourcesConfirmed: boolean;
  /** The Scope step was confirmed (Continue) in this visit. */
  scopeConfirmed: boolean;
};

/** An error the server tied to one choice, shown at its field. */
export type InstallFieldError = {
  step: StoreInstallStep;
  field: InstallErrorField;
  message: string;
};

export type StoreInstallInput = {
  workspaceId: string;
  /** The page's read of the sources; null: it failed, read here. */
  options: StoreTemplateOptions | null;
  /** `?connection=`: that source alone is chosen at the start. */
  preselectedConnectionId: string | null;
  /**
   * The member's active project: the dashboard, preparations and measures
   * start in it (#573).
   */
  projectId: string | null;
};

const keyOf = (connectionId: string, appId: string) =>
  `${connectionId}:${appId}`;

/** The ready sources a new wizard starts with (`?connection=` alone). */
function initialSelection(
  options: StoreTemplateOptions,
  preselected: string | null,
): string[] {
  return options.connections
    .filter(
      (connection) =>
        !connection.setupPending &&
        (!preselected || connection.id === preselected),
    )
    .map((connection) => connection.id);
}

/** The install this browser session made, as Done shows it. */
export type StoreInstallResult = {
  requestId: string;
  dashboardId: string;
  /** The dashboard's name, as it was sent. */
  name: string;
  /** The apps on the overview only (past the dashboard's limits). */
  omitted: string[];
};

/**
 * Where the session keeps the install it just made, per workspace: ids
 * and names only. So a reload on Done, a link to any step, or Back from
 * the new dashboard shows Done for it instead of a fresh wizard that
 * would install a second portfolio; "Install another" clears it.
 */
export function storeInstallKey(workspaceId: string): string {
  return `netrics.templateInstall.stores.${workspaceId}`;
}

/**
 * What the session keeps: the install made (a result), or one sent and
 * not answered yet (`dashboardId` missing: the page was left while it
 * was on its way, or its answer was lost).
 */
type Kept = Omit<StoreInstallResult, "dashboardId" | "omitted"> &
  Partial<Pick<StoreInstallResult, "dashboardId" | "omitted">>;

function readInstalled(workspaceId: string): Kept | null {
  try {
    const raw = window.sessionStorage.getItem(storeInstallKey(workspaceId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoreInstallResult>;
    if (typeof value.requestId !== "string" || typeof value.name !== "string")
      return null;
    return {
      requestId: value.requestId,
      name: value.name,
      ...(typeof value.dashboardId === "string"
        ? { dashboardId: value.dashboardId }
        : {}),
      ...(Array.isArray(value.omitted)
        ? {
            omitted: value.omitted.filter(
              (app): app is string => typeof app === "string",
            ),
          }
        : {}),
    };
  } catch {
    // No storage (private mode, blocked): Done lasts for this page only.
    return null;
  }
}

function writeInstalled(workspaceId: string, value: Kept | null): void {
  try {
    const key = storeInstallKey(workspaceId);
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    // As above.
  }
}

export function useStoreInstall(input: StoreInstallInput) {
  const { workspaceId, preselectedConnectionId, projectId } = input;
  const locale = useLocale();
  const t = useT("storeInstall");
  const defaultName = useT("storeTemplate")("defaultName");

  const [options, setOptions] = useState<StoreTemplateOptions | null>(
    input.options,
  );
  const [optionsState, setOptionsState] = useState<
    "ready" | "loading" | "failed"
  >(input.options ? "ready" : "loading");
  const freshState = (
    from: StoreTemplateOptions | null,
  ): StoreInstallState => ({
    name: defaultName,
    selected: from ? initialSelection(from, preselectedConnectionId) : [],
    mode: "portfolio",
    scope: "",
    groups: [],
    sourcesConfirmed: false,
    scopeConfirmed: false,
  });
  const [state, setState] = useState<StoreInstallState>(() =>
    freshState(input.options),
  );
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<InstallFieldError | null>(null);
  const [result, setResult] = useState<StoreInstallResult | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [requestId, setRequestId] = useState(randomUuid);

  // The sources, read here when the page could not (and on "Try again").
  const initialized = useRef(input.options !== null);
  const reloadOptions = useCallback(async () => {
    setOptionsState("loading");
    try {
      const value = await listStoreTemplateOptions(workspaceId);
      setOptions(value);
      if (!initialized.current) {
        initialized.current = true;
        setState((current) => ({
          ...current,
          selected: initialSelection(value, preselectedConnectionId),
        }));
      }
      setOptionsState("ready");
    } catch {
      setOptionsState("failed");
    }
  }, [workspaceId, preselectedConnectionId]);
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (input.options || loadedOnce.current) return;
    loadedOnce.current = true;
    void reloadOptions();
  }, [input.options, reloadOptions]);

  const connections = options?.connections ?? [];
  const chosen = connections.filter(
    (connection) =>
      !connection.setupPending && state.selected.includes(connection.id),
  );
  const apps: AppChoice[] = chosen.flatMap((connection) =>
    connection.apps.map((app) => ({
      key: keyOf(connection.id, app.id),
      connectionId: connection.id,
      appId: app.id,
      name: app.name,
      account: connection.name,
      connectorId: connection.connectorId,
      domains: app.domains ?? [],
    })),
  );
  const assigned = new Set(state.groups.flatMap((group) => group.keys));
  const suggestions = wizardSuggestions(apps, assigned, locale);
  const scopeApp = apps.find((app) => app.key === state.scope) ?? null;
  const scopeGroup =
    state.groups.find((group) => group.keys.includes(state.scope)) ?? null;
  const scopeComplete = state.mode === "portfolio" || scopeApp !== null;
  /**
   * About how many app slides a portfolio has: the links that join apps
   * (one without apps adds none) and the apps of no link.
   */
  const productCount =
    state.groups.filter((group) => group.keys.length > 0).length +
    apps.filter((app) => !assigned.has(app.key)).length;
  const warning =
    state.mode === "portfolio" && productCount > 11
      ? { count: productCount }
      : null;
  const missing: MissingItem[] = missingItems(state);

  /** Every change: unsaved from here on; an earlier failure is history. */
  function change(update: (current: StoreInstallState) => StoreInstallState) {
    setTouched(true);
    setError(null);
    setFieldError(null);
    setState(update);
  }

  const setName = (name: string) => change((current) => ({ ...current, name }));
  function toggleSource(connectionId: string, checked: boolean) {
    const prefix = connectionId + ":";
    change((current) =>
      checked
        ? {
            ...current,
            selected: current.selected.includes(connectionId)
              ? current.selected
              : [...current.selected, connectionId],
          }
        : {
            ...current,
            selected: current.selected.filter((id) => id !== connectionId),
            // A link this leaves without apps goes with them, as it always
            // did; one that had none yet stays.
            groups: current.groups.flatMap((group) => {
              const keys = group.keys.filter((key) => !key.startsWith(prefix));
              return keys.length || !group.keys.length
                ? [{ ...group, keys }]
                : [];
            }),
            scope: current.scope.startsWith(prefix) ? "" : current.scope,
          },
    );
  }
  const setMode = (mode: StoreInstallState["mode"]) =>
    change((current) => ({ ...current, mode }));
  const setScope = (key: string | null) =>
    change((current) => ({ ...current, scope: key ?? "" }));
  /** Continue on Sources: true when a ready source is chosen. */
  function confirmSources(): boolean {
    if (!chosen.length) return false;
    setState((current) => ({ ...current, sourcesConfirmed: true }));
    return true;
  }
  /** Continue on Scope: true when the scope is complete. */
  function confirmScope(): boolean {
    if (!scopeComplete) return false;
    setState((current) => ({ ...current, scopeConfirmed: true }));
    return true;
  }
  function addGroup(choices: readonly AppChoice[] = []) {
    change((current) => ({
      ...current,
      groups: [
        ...current.groups,
        {
          id: randomUuid(),
          name: choices[0]?.name ?? "",
          keys: choices.map((app) => app.key),
        },
      ],
    }));
  }
  const renameGroup = (id: string, name: string) =>
    change((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === id ? { ...group, name } : group,
      ),
    }));
  function setGroupApps(id: string, keys: string[]) {
    change((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === id
          ? {
              ...group,
              keys,
              // A link without a name takes its first app's.
              name:
                group.name ||
                apps.find((app) => keys.includes(app.key))?.name ||
                "",
            }
          : group,
      ),
    }));
  }
  const removeGroup = (id: string) =>
    change((current) => ({
      ...current,
      groups: current.groups.filter((group) => group.id !== id),
    }));

  /**
   * "Refresh apps": each chosen source's apps from its store, four at a
   * time; a source that fails keeps its known apps and says so.
   */
  async function refreshApps(): Promise<void> {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshFailed(false);
    setRefreshed(false);
    let failed = false;
    const targets = chosen;
    for (let offset = 0; offset < targets.length; offset += 4) {
      const batch = targets.slice(offset, offset + 4);
      const results = await Promise.allSettled(
        batch.map((connection) =>
          listConnectionResources(workspaceId, connection.id),
        ),
      );
      results.forEach((outcome, index) => {
        if (outcome.status === "rejected") {
          failed = true;
          return;
        }
        const connectionId = batch[index]!.id;
        setOptions((current) =>
          current
            ? {
                connections: current.connections.map((connection) =>
                  connection.id === connectionId
                    ? {
                        ...connection,
                        apps: [
                          ...new Map(
                            [
                              ...connection.apps,
                              ...outcome.value.resources.map((app) => ({
                                id: app.id,
                                name: app.name,
                              })),
                            ].map((app) => [app.id, app]),
                          ).values(),
                        ],
                      }
                    : connection,
                ),
              }
            : current,
        );
      });
    }
    setRefreshFailed(failed);
    setRefreshed(!failed);
    setRefreshing(false);
  }

  // One install at a time, and none after it succeeded.
  const inFlight = useRef<Promise<boolean> | null>(null);
  const installed = useRef(false);
  const body = () => ({
    ...(projectId ? { projectId } : {}),
    requestId,
    name: state.name.trim(),
    connections: chosen.map((connection) => connection.id),
    groups: state.groups.map((group) => ({
      id: group.id,
      name: group.name.trim(),
      apps: group.keys.map((key) => {
        const at = key.indexOf(":");
        return { connectionId: key.slice(0, at), appId: key.slice(at + 1) };
      }),
    })),
    ...(state.mode === "app" && scopeApp
      ? {
          appScope: {
            connectionId: scopeApp.connectionId,
            appId: scopeApp.appId,
          },
        }
      : {}),
  });

  /** A source the server refused: read the sources again, untick it. */
  async function sourceRefused(): Promise<string> {
    let fresh: StoreTemplateOptions | null = null;
    try {
      fresh = await listStoreTemplateOptions(workspaceId);
    } catch {
      // The message below still says what to do.
    }
    if (!fresh) return t("errors.sourceGone");
    const usable = new Set(
      fresh.connections
        .filter((connection) => !connection.setupPending)
        .map((connection) => connection.id),
    );
    const lost = chosen.filter((connection) => !usable.has(connection.id));
    setOptions(fresh);
    setState((current) => {
      const keep = current.selected.filter((id) => usable.has(id));
      const kept = (key: string) => keep.some((id) => key.startsWith(id + ":"));
      return {
        ...current,
        selected: keep,
        scope: kept(current.scope) ? current.scope : "",
        groups: current.groups.map((group) => ({
          ...group,
          keys: group.keys.filter(kept),
        })),
      };
    });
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

  function install(): Promise<boolean> {
    if (installed.current) return Promise.resolve(true);
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      setSubmitting(true);
      setError(null);
      setFieldError(null);
      try {
        const sent = body();
        // Kept before it is sent: leaving while it is on its way, and
        // coming back, never installs a second one (the same request id
        // answers the same install, or is refused for other choices).
        writeInstalled(workspaceId, {
          requestId: sent.requestId,
          name: sent.name,
        });
        const answer = await installStoreTemplate(workspaceId, sent);
        installed.current = true;
        const made: StoreInstallResult = {
          requestId: sent.requestId,
          dashboardId: answer.dashboardId,
          name: sent.name,
          omitted: answer.omittedApps ?? [],
        };
        writeInstalled(workspaceId, made);
        setResult(made);
        return true;
      } catch (cause) {
        const place =
          cause instanceof ApiError ? installErrorPlace(cause.code) : null;
        if (place?.field === "sources")
          setFieldError({ ...place, message: await sourceRefused() });
        else if (place)
          setFieldError({
            ...place,
            message:
              place.field === "scope"
                ? t("errors.scopeInvalid")
                : t("errors.mappingDuplicate"),
          });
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

  // The install this session made already: Done for it, never a fresh
  // wizard. Read after hydration (the server has no session storage) and
  // checked against the installs the server lists: one that is gone (its
  // dashboard deleted) is forgotten; one sent and not answered keeps its
  // request id. Until then the wizard shows no step (`checked`).
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const kept = readInstalled(workspaceId);
    if (!kept) {
      setChecked(true);
      return;
    }
    let alive = true;
    readStoreTemplateInstalls(workspaceId)
      .then(
        ({ installs }) =>
          installs.find((entry) => entry.requestId === kept.requestId) ?? null,
        () => undefined,
      )
      .then(async (listed) => {
        if (!alive || installed.current) return;
        const dashboardId =
          listed === undefined
            ? kept.dashboardId
            : listed?.dashboardIds.find(
                (id) => !kept.dashboardId || id === kept.dashboardId,
              );
        // The install's list keeps a deleted dashboard's id: Done links to
        // one that still exists only (a failed read counts as there).
        const there = dashboardId
          ? await dashboardExists(workspaceId, dashboardId).catch(() => true)
          : false;
        if (!alive || installed.current) return;
        if (dashboardId && there) {
          // Made (and still there, or the list could not be read).
          const made: StoreInstallResult = {
            requestId: kept.requestId,
            dashboardId,
            name: kept.name,
            omitted: kept.omitted ?? [],
          };
          installed.current = true;
          writeInstalled(workspaceId, made);
          setResult(made);
        } else if (kept.dashboardId || dashboardId) {
          // Made, and gone since (the install, or its dashboard): a
          // fresh wizard.
          writeInstalled(workspaceId, null);
        } else {
          // Sent, not answered, not listed (yet): its request id again.
          setRequestId(kept.requestId);
        }
      })
      .finally(() => {
        if (alive) setChecked(true);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId]);

  /**
   * "Install another": forgets the install this session made and starts
   * a new wizard with its own request id.
   */
  function startOver() {
    writeInstalled(workspaceId, null);
    installed.current = false;
    inFlight.current = null;
    setResult(null);
    setRequestId(randomUuid());
    setState(freshState(options));
    setTouched(false);
    setError(null);
    setFieldError(null);
  }

  return {
    /** The session's install was looked for: the step can be shown. */
    checked,
    startOver,
    state,
    options,
    optionsState,
    reloadOptions,
    /** The chosen sources that are ready (what the install sends). */
    chosen,
    apps,
    suggestions,
    scopeApp,
    scopeGroup,
    productCount,
    setName,
    toggleSource,
    setMode,
    setScope,
    confirmSources,
    confirmScope,
    addGroup,
    renameGroup,
    setGroupApps,
    removeGroup,
    /**
     * For resolveStoreStep: the ready sources chosen, once the Sources
     * step was confirmed in this visit (0 before: a reload starts there).
     */
    sources: state.sourcesConfirmed ? chosen.length : 0,
    scopeChosen: state.scopeConfirmed && scopeComplete,
    scopeComplete,
    missing,
    warning,
    dirty: touched && result === null,
    submitting,
    error,
    fieldError,
    result,
    refreshing,
    refreshFailed,
    refreshed,
    refreshApps,
    install,
  };
}

export type StoreInstall = ReturnType<typeof useStoreInstall>;
