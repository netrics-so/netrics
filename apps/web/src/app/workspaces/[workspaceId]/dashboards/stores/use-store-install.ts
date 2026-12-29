"use client";

import { useMemo, useState } from "react";

import type { StoreTemplateOptions } from "@netrics/contracts";

import {
  installStoreTemplate,
  listConnectionResources,
  listStoreTemplateOptions,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useTemplateInstall } from "@/lib/template-install";
import {
  templateInstallKey,
  type MadeInstall,
} from "@/lib/template-install-session";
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
 * install. What both template wizards share (the sources' read, the
 * session's install, sending once, a refused source, the request id,
 * Install another) is lib/template-install's useTemplateInstall.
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
export type StoreInstallResult = MadeInstall;

/**
 * Where the session keeps the install it just made, per workspace
 * (lib/template-install-session): ids and names only.
 */
export function storeInstallKey(workspaceId: string): string {
  return templateInstallKey("stores", workspaceId);
}

/**
 * The choices without these sources: their apps leave the scope and the
 * links; a link left without apps goes with them, one that had none yet
 * stays.
 */
function withoutSources(
  current: StoreInstallState,
  connectionIds: readonly string[],
): StoreInstallState {
  if (!connectionIds.length) return current;
  const gone = (key: string) =>
    connectionIds.some((id) => key.startsWith(id + ":"));
  return {
    ...current,
    selected: current.selected.filter((id) => !connectionIds.includes(id)),
    groups: current.groups.flatMap((group) => {
      const keys = group.keys.filter((key) => !gone(key));
      return keys.length || !group.keys.length ? [{ ...group, keys }] : [];
    }),
    scope: gone(current.scope) ? "" : current.scope,
  };
}

export function useStoreInstall(input: StoreInstallInput) {
  const { workspaceId, preselectedConnectionId, projectId } = input;
  const locale = useLocale();
  const t = useT("storeInstall");
  const defaultName = useT("storeTemplate")("defaultName");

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
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshed, setRefreshed] = useState(false);

  const core = useTemplateInstall<StoreTemplateOptions, InstallErrorField>({
    template: "stores",
    workspaceId,
    options: input.options,
    readOptions: () => listStoreTemplateOptions(workspaceId),
    onFirstOptions: (value) =>
      setState((current) => ({
        ...current,
        selected: initialSelection(value, preselectedConnectionId),
      })),
    errorField: (code) => installErrorPlace(code)?.field ?? null,
    sourcesField: "sources",
    fieldMessage: (field) =>
      field === "scope"
        ? t("errors.scopeInvalid")
        : t("errors.mappingDuplicate"),
    // Back to Sources: the choice there has to change first. What goes
    // with an unticked source goes as when it is unticked by hand.
    dropUnusable: (usable) =>
      setState((current) =>
        withoutSources(
          { ...current, sourcesConfirmed: false, scopeConfirmed: false },
          current.selected.filter((id) => !usable.has(id)),
        ),
      ),
    chosen: (): readonly StoreConnection[] => chosen,
    messages: {
      sourceGone: t("errors.sourceGone"),
      sourceUnusable: (count, names) =>
        t("errors.sourceUnusable", { count, names }),
    },
  });
  const { options, setOptions } = core;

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
    core.changed();
    setState(update);
  }

  const setName = (name: string) => change((current) => ({ ...current, name }));
  function toggleSource(connectionId: string, checked: boolean) {
    change((current) =>
      checked
        ? {
            ...current,
            selected: current.selected.includes(connectionId)
              ? current.selected
              : [...current.selected, connectionId],
          }
        : withoutSources(current, [connectionId]),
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

  const body = (requestId: string) => ({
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

  /** Sends the install once (useTemplateInstall); true once it is made. */
  const install = () =>
    core.install({
      name: state.name.trim(),
      send: async (requestId) => {
        const answer = await installStoreTemplate(workspaceId, body(requestId));
        return {
          dashboardId: answer.dashboardId,
          omitted: answer.omittedApps ?? [],
        };
      },
    });

  /**
   * "Install another": forgets the install this session made and starts
   * a new wizard with its own request id.
   */
  const startOver = () => core.startOver(() => setState(freshState(options)));

  // The core's error at its step (the steps are named as the fields).
  const coreFieldError = core.fieldError;
  const fieldError = useMemo<InstallFieldError | null>(
    () =>
      coreFieldError
        ? {
            step: coreFieldError.field,
            field: coreFieldError.field,
            message: coreFieldError.message,
          }
        : null,
    [coreFieldError],
  );

  return {
    /** The session's install was looked for: the step can be shown. */
    checked: core.checked,
    startOver,
    state,
    options,
    optionsState: core.optionsState,
    reloadOptions: core.reloadOptions,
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
    dirty: core.dirty,
    submitting: core.submitting,
    error: core.error,
    /** Review offers a new setup (see useTemplateInstall). */
    reusedRequest: core.reusedRequest,
    fieldError,
    result: core.result,
    refreshing,
    refreshFailed,
    refreshed,
    refreshApps,
    install,
  };
}

export type StoreInstall = ReturnType<typeof useStoreInstall>;
