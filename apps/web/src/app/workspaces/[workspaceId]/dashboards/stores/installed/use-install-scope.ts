"use client";

import { useRef, useState } from "react";

import type {
  StoreTemplateOptions,
  StoreTemplatePlan,
  StoreTemplateScope,
} from "@netrics/contracts";

import {
  apiErrorMessage,
  changeStoreTemplateScope,
  getStoreTemplateScopePlan,
  listConnectionResources,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  applyReviewed,
  type Choice,
  type Decisions,
} from "@/lib/store-updates";

import { withChoice } from "../updates/[requestId]/update/decisions";
import type { AppChoice } from "../use-store-install";

/*
 * The Apps tab of an installed App Portfolio (plan Task 24), apart from
 * its markup: the store sources the install reads and the app it shows,
 * changed as a scope plan that is reviewed (the update review's
 * decisions) and applied as data drafts and an updated dashboard copy.
 *
 * It knows nothing of the other two tabs (their hooks are
 * use-product-links.ts and use-product-identity.ts): each tab is one form
 * with its own save and leave guard, and only one is mounted.
 *
 * Unsaved: the sources or the app differ from the install's. The review
 * is a step of the same draft, in memory; Edit goes back to the choices.
 * Saving applies the reviewed plan once (a second call while it is on its
 * way sends nothing); a plan changed meanwhile (409 store_update_stale)
 * is read again with the decisions that still fit (applyReviewed), and
 * the review says so. The tab navigates to the update afterwards.
 */

export type InstallScopeInput = {
  workspaceId: string;
  requestId: string;
  /** The sources and app the install is built from now. */
  scope: StoreTemplateScope;
  /** The store sources the workspace has, with their known apps. */
  options: StoreTemplateOptions;
};

type Mode = "portfolio" | "app";

const keyOf = (connectionId: string, appId: string) =>
  `${connectionId}:${appId}`;

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

/** An unknown or failed field of a review that was not sent. */
export type ScopeProblem = "noSources" | "appMissing";

export function useInstallScope(input: InstallScopeInput) {
  const { workspaceId, requestId } = input;
  const locale = useLocale();
  const t = useT("storeInstall");
  const initialScope = input.scope.appScope;
  const initialKey = initialScope
    ? keyOf(initialScope.connectionId, initialScope.appId)
    : "";

  const [options, setOptions] = useState(input.options);
  const [selected, setSelected] = useState<string[]>(input.scope.connections);
  const [mode, setModeState] = useState<Mode>(
    initialScope ? "app" : "portfolio",
  );
  const [scope, setScopeState] = useState(initialKey);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [plan, setPlan] = useState<StoreTemplatePlan | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [reloaded, setReloaded] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<ScopeProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshed, setRefreshed] = useState(false);

  /** The chosen sources the workspace still lists. */
  const chosen = options.connections.filter((connection) =>
    selected.includes(connection.id),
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
  // The install's app stays choosable while its name is not known yet.
  const fixedConnection = chosen.find(
    (connection) => connection.id === initialScope?.connectionId,
  );
  if (
    initialScope &&
    fixedConnection &&
    !apps.some((app) => app.key === initialKey)
  )
    apps.push({
      key: initialKey,
      connectionId: initialScope.connectionId,
      appId: initialScope.appId,
      name: initialScope.appId,
      account: fixedConnection.name,
      connectorId: fixedConnection.connectorId,
      domains: [],
    });
  const scopeApp = apps.find((app) => app.key === scope) ?? null;

  const changed =
    !sameSet(selected, input.scope.connections) ||
    (mode === "app") !== (initialScope !== null) ||
    (mode === "app" && scope !== initialKey);
  const dirty = changed && !done;

  /** What is sent: the chosen sources still listed, and the app. */
  const chosenScope = () => ({
    connections: chosen.map((connection) => connection.id),
    appScope:
      mode === "app" && scopeApp
        ? { connectionId: scopeApp.connectionId, appId: scopeApp.appId }
        : null,
  });

  /** Every change of a choice: back to the choices, no stale error. */
  function touch() {
    setError(null);
    setProblem(null);
    setStep("edit");
    setPlan(null);
  }
  function toggleSource(connectionId: string, checked: boolean) {
    touch();
    setSelected((current) =>
      checked
        ? current.includes(connectionId)
          ? current
          : [...current, connectionId]
        : current.filter((id) => id !== connectionId),
    );
    if (!checked && scope.startsWith(connectionId + ":")) setScopeState("");
  }
  function setMode(next: Mode) {
    touch();
    setModeState(next);
  }
  function setScope(key: string | null) {
    touch();
    setScopeState(key ?? "");
  }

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
        setOptions((current) => ({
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
        }));
      });
    }
    setRefreshFailed(failed);
    setRefreshed(!failed);
    setRefreshing(false);
  }

  /**
   * "Review changes": the scope plan of the choices, read from the
   * server; true once the review shows. Without a source, or without the
   * app the dashboard is to show, it says so and reads nothing.
   */
  async function review(): Promise<boolean> {
    if (planning || saving) return false;
    setError(null);
    if (!chosen.length) {
      setProblem("noSources");
      return false;
    }
    if (mode === "app" && !scopeApp) {
      setProblem("appMissing");
      return false;
    }
    setProblem(null);
    setPlanning(true);
    try {
      setPlan(
        await getStoreTemplateScopePlan(workspaceId, requestId, chosenScope()),
      );
      setDecisions({});
      setReloaded(false);
      setStep("review");
      return true;
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      return false;
    } finally {
      setPlanning(false);
    }
  }

  /** Back from the review to the choices, every choice kept. */
  function edit() {
    if (saving) return;
    setError(null);
    setStep("edit");
  }

  function decide(ref: string, choice: Choice | null) {
    setDecisions((current) => withChoice(current, ref, choice));
  }

  // One apply at a time: a second call while it is on its way waits for
  // the same answer.
  const inFlight = useRef<Promise<boolean> | null>(null);
  /**
   * "Apply as drafts": the reviewed plan with its decisions. True once
   * applied (clean then, for the navigation that follows); false when the
   * plan was read again (the review asks again) or the apply failed
   * (said in `error`, every choice kept).
   */
  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    if (!plan || done) return Promise.resolve(done);
    const reviewed = plan;
    const sent = chosenScope();
    const run = (async () => {
      setSaving(true);
      setError(null);
      try {
        const result = await applyReviewed(reviewed, decisions, {
          apply: (body) =>
            changeStoreTemplateScope(workspaceId, requestId, {
              ...body,
              ...sent,
            }),
          reload: () => getStoreTemplateScopePlan(workspaceId, requestId, sent),
        });
        if (result.kind === "reloaded") {
          setPlan(result.plan);
          setDecisions(result.decisions);
          setReloaded(true);
          return false;
        }
        setDone(true);
        return true;
      } catch (cause) {
        setError(apiErrorMessage(cause, locale));
        return false;
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }

  return {
    options,
    /** The chosen sources' ids (a source no longer listed included). */
    selected,
    /** The chosen sources the workspace still lists. */
    chosen,
    mode,
    /** The app shown alone, as an AppChoice key; "" for none. */
    scope,
    apps,
    scopeApp,
    toggleSource,
    setMode,
    setScope,
    refreshApps,
    refreshing,
    refreshFailed,
    refreshed,
    step,
    plan,
    decisions,
    decide,
    reloaded,
    planning,
    review,
    edit,
    /** Why "Review changes" read nothing, in the wizard's words. */
    problem: problem
      ? problem === "noSources"
        ? t("sources.none")
        : t("scope.appMissing")
      : null,
    problemField: problem,
    dirty,
    saving,
    error,
    save,
  };
}

export type InstallScope = ReturnType<typeof useInstallScope>;
