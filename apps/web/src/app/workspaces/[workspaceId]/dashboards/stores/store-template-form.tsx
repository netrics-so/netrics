"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type RefObject } from "react";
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
  listStoreTemplateOptions,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import {
  applyReviewed,
  storeUpdatePath,
  type Decisions,
} from "@/lib/store-updates";
import { withChoice } from "./updates/[requestId]/update/decisions";
import { ReviewView } from "./updates/[requestId]/update/review-view";
import type { IdentityGuard } from "./store-product-identity";

type Choice = {
  key: string;
  connectionId: string;
  appId: string;
  name: string;
  account: string;
};

const PAGE = 50;
/**
 * An install's apps (`?install=<requestId>`): its store connections and
 * app scope, reviewed as a scope plan and applied as drafts. Installing
 * is the wizard's (install-wizard.tsx, plan Task 22); this edit form
 * stays until plan Task 24 rebuilds it as the installed page's Apps tab.
 */
export function StoreTemplateForm({
  workspaceId,
  install,
  initialOptions = null,
  identityGuard,
  onApplying,
  onUnsaved,
}: {
  workspaceId: string;
  /** The install whose connections and app scope change. */
  install: { requestId: string; name: string; scope: StoreTemplateScope };
  /** Options read by the page, so the form starts without loading them. */
  initialOptions?: StoreTemplateOptions | null;
  /** The app identity beside the form, saved before applying. */
  identityGuard?: RefObject<IdentityGuard | null>;
  /**
   * Whether a scope change is being applied, through the navigation that
   * follows it (the identity beside the form is locked).
   */
  onApplying?: (applying: boolean) => void;
  /**
   * Told whether the form has unsaved changes, for the one leave guard of
   * the page (#723); the form then has none of its own.
   */
  onUnsaved?: (unsaved: boolean) => void;
}) {
  const t = useT("storeTemplate"),
    locale = useLocale(),
    router = useRouter(),
    id = useId();
  const initialScope = install.scope.appScope;
  const [options, setOptions] = useState<StoreTemplateOptions | null>(
      initialOptions,
    ),
    [selected, setSelected] = useState<string[]>(install.scope.connections),
    [revision, setRevision] = useState(0);
  const [mode, setMode] = useState<"portfolio" | "app">(
      initialScope ? "app" : "portfolio",
    ),
    [scope, setScope] = useState(
      initialScope ? initialScope.connectionId + ":" + initialScope.appId : "",
    );
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [pending, setPending] = useState<
      "options" | "apps" | "create" | "plan" | null
    >(initialOptions ? null : "options"),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false),
    [done, setDone] = useState(false);
  const [plan, setPlan] = useState<StoreTemplatePlan | null>(null),
    [decisions, setDecisions] = useState<Decisions>({}),
    [reloaded, setReloaded] = useState(false),
    [askIdentity, setAskIdentity] = useState(false);
  const unsaved = dirty && !done;
  const leaveDialog = useLeaveGuard(!onUnsaved && unsaved, t("unsaved"));
  useEffect(() => {
    onUnsaved?.(unsaved);
  }, [unsaved, onUnsaved]);
  const applying = pending === "create" || done;
  useEffect(() => {
    onApplying?.(applying);
  }, [applying, onApplying]);
  useEffect(() => {
    if (initialOptions && revision === 0) return;
    let alive = true;
    setPending("options");
    setError(null);
    listStoreTemplateOptions(workspaceId)
      .then((value) => {
        if (alive) setOptions(value);
      })
      .catch((cause: unknown) => {
        if (alive) setError(apiErrorMessage(cause, locale));
      })
      .finally(() => {
        if (alive) setPending(null);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, initialOptions, revision, locale]);
  const connections =
    options?.connections.filter((connection) =>
      selected.includes(connection.id),
    ) ?? [];
  /** The scope sent: connections still listed. */
  const chosenScope = () => ({
    connections: connections.map((connection) => connection.id),
    appScope:
      mode === "app" && scopeChoice
        ? { connectionId: scopeChoice.connectionId, appId: scopeChoice.appId }
        : null,
  });
  const apps: Choice[] = connections.flatMap((connection) =>
    connection.apps.map((app) => ({
      key: connection.id + ":" + app.id,
      connectionId: connection.id,
      appId: app.id,
      name: app.name,
      account: connection.name,
    })),
  );
  // The install's app stays choosable while its name is not known yet.
  const fixedConnection = connections.find(
    (connection) => connection.id === initialScope?.connectionId,
  );
  if (
    initialScope &&
    fixedConnection &&
    !apps.some(
      (app) =>
        app.connectionId === initialScope.connectionId &&
        app.appId === initialScope.appId,
    )
  )
    apps.push({
      key: initialScope.connectionId + ":" + initialScope.appId,
      connectionId: initialScope.connectionId,
      appId: initialScope.appId,
      name: initialScope.appId,
      account: fixedConnection.name,
    });
  const scopeChoice = apps.find((app) => app.key === scope);
  function update() {
    setDirty(true);
    setError(null);
    setNotice(null);
  }
  function chooseConnection(connectionId: string, checked: boolean) {
    update();
    setSelected((current) =>
      checked
        ? [...current, connectionId]
        : current.filter((id) => id !== connectionId),
    );
    if (!checked && scope.startsWith(connectionId + ":")) setScope("");
  }
  async function refreshApps() {
    setPending("apps");
    setError(null);
    setNotice(null);
    let failed = false;
    for (let offset = 0; offset < connections.length; offset += 4) {
      const batch = connections.slice(offset, offset + 4),
        results = await Promise.allSettled(
          batch.map((connection) =>
            listConnectionResources(workspaceId, connection.id),
          ),
        );
      for (let index = 0; index < results.length; index++) {
        const result = results[index]!;
        if (result.status === "rejected") {
          failed = true;
          continue;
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
                            [...connection.apps, ...result.value.resources].map(
                              (app) => [app.id, { id: app.id, name: app.name }],
                            ),
                          ).values(),
                        ],
                      }
                    : connection,
                ),
              }
            : current,
        );
      }
    }
    if (failed) setNotice(t("cachedFallback"));
    setPending(null);
  }
  function review() {
    setError(null);
    if (!connections.length) setError(t("invalid"));
    else if (mode === "app" && !scopeChoice) setError(t("appRequired"));
    else void loadScopePlan();
  }
  async function loadScopePlan() {
    setPending("plan");
    setError(null);
    try {
      setPlan(
        await getStoreTemplateScopePlan(
          workspaceId,
          install.requestId,
          chosenScope(),
        ),
      );
      setDecisions({});
      setReloaded(false);
      setStep("review");
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(null);
    }
  }
  /**
   * "Save them and apply": one pending operation from the save through the
   * apply, so nothing in the page can close the question halfway while the
   * continuation still applies and navigates.
   */
  async function saveIdentityAndApply() {
    if (!plan) return;
    setPending("create");
    setError(null);
    if (!(await identityGuard?.current?.save())) {
      // The identity shows why; the scope change waits.
      setPending(null);
      setAskIdentity(false);
      return;
    }
    await applyScope(true);
  }
  async function applyScope(confirmed = false) {
    if (!plan) return;
    // Applying navigates on; unsaved app identity beside the form is asked
    // about in the page first (#708).
    if (!confirmed && identityGuard?.current?.dirty) {
      setAskIdentity(true);
      return;
    }
    setAskIdentity(false);
    setPending("create");
    setError(null);
    const chosen = chosenScope();
    try {
      const result = await applyReviewed(plan, decisions, {
        apply: (body) =>
          changeStoreTemplateScope(workspaceId, install.requestId, {
            ...body,
            ...chosen,
          }),
        reload: () =>
          getStoreTemplateScopePlan(workspaceId, install.requestId, chosen),
      });
      if (result.kind === "reloaded") {
        setPlan(result.plan);
        setDecisions(result.decisions);
        setReloaded(true);
        return;
      }
      setDone(true);
      setDirty(false);
      router.push(storeUpdatePath(workspaceId, install.requestId));
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(null);
    }
  }
  if (!options)
    return (
      <div className="card">
        {pending === "options" ? (
          <p role="status">{t("loading")}</p>
        ) : (
          <>
            <p className="error" role="alert">
              {error ?? t("loadFailed")}
            </p>
            <button onClick={() => setRevision((value) => value + 1)}>
              {t("retry")}
            </button>
          </>
        )}
      </div>
    );
  return (
    <div className="store-template-form">
      {step === "edit" ? (
        <>
          <section className="card stack">
            <h2>{t("connections")}</h2>
            <p className="muted">{t("editConnectionsHelp")}</p>
            <div className="store-template-connections">
              {options.connections.map((connection) => (
                <div className="store-template-connection" key={connection.id}>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(connection.id)}
                      disabled={!!pending || connection.setupPending}
                      onChange={(event) =>
                        chooseConnection(connection.id, event.target.checked)
                      }
                    />
                    <span>
                      <strong>{connection.name}</strong>
                      <small className="help">
                        {connection.connectorId === "google-play"
                          ? t("googlePlay")
                          : t("appStoreConnect")}{" "}
                        · {t("appsCached", { count: connection.apps.length })}
                      </small>
                    </span>
                  </label>
                  <Link
                    href={`/workspaces/${workspaceId}/connections/${connection.id}`}
                  >
                    {connection.setupPending
                      ? t("finishSetup")
                      : connection.name}
                  </Link>
                </div>
              ))}
            </div>
            <div className="actions">
              <button
                disabled={!!pending || !selected.length}
                onClick={() => void refreshApps()}
              >
                {pending === "apps" ? t("refreshing") : t("refreshApps")}
              </button>
            </div>
            {notice ? (
              <p className="notice" role="status">
                {notice}
              </p>
            ) : null}
          </section>
          <section className="card stack">
            <h2>{t("scope")}</h2>
            <label className="checkbox-row">
              <input
                type="radio"
                name={`${id}-scope`}
                checked={mode === "portfolio"}
                disabled={!!pending}
                onChange={() => {
                  update();
                  setMode("portfolio");
                }}
              />
              {t("portfolio")}
            </label>
            <label className="checkbox-row">
              <input
                type="radio"
                name={`${id}-scope`}
                checked={mode === "app"}
                disabled={!!pending}
                onChange={() => {
                  update();
                  setMode("app");
                }}
              />
              {t("single")}
            </label>
            {mode === "app" ? (
              <div className="field">
                <MappingApps
                  apps={apps}
                  selected={scope}
                  disabled={!!pending}
                  onChange={(key) => {
                    update();
                    setScope(key);
                  }}
                />
                <p className="help">{t("scopeHelp")}</p>
              </div>
            ) : null}
          </section>
          <div className="actions">
            <button className="primary" disabled={!!pending} onClick={review}>
              {pending === "plan" ? t("planning") : t("reviewChanges")}
            </button>
          </div>
        </>
      ) : plan ? (
        <ScopeReview
          plan={plan}
          decisions={decisions}
          connections={connections.map((connection) => connection.name)}
          app={mode === "app" ? (scopeChoice?.name ?? scope) : null}
          reloaded={reloaded}
          pending={pending === "create"}
          onDecide={(ref, choice) => {
            setDirty(true);
            setDecisions((current) => withChoice(current, ref, choice));
          }}
          onEdit={() => setStep("edit")}
          onApply={() => void applyScope()}
        />
      ) : null}
      {askIdentity ? (
        <div
          className="notice stack"
          role="alertdialog"
          aria-labelledby={`${id}-identity-pending`}
        >
          <p id={`${id}-identity-pending`}>{t("identityPending")}</p>
          <div className="actions">
            <button
              className="primary"
              disabled={!!pending}
              onClick={() => void saveIdentityAndApply()}
            >
              {t("identitySaveAndApply")}
            </button>
            <button
              disabled={!!pending}
              onClick={() => {
                identityGuard?.current?.discard();
                void applyScope(true);
              }}
            >
              {t("identityDiscardAndApply")}
            </button>
            <button disabled={!!pending} onClick={() => setAskIdentity(false)}>
              {t("identityKeepEditing")}
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {leaveDialog}
    </div>
  );
}
/**
 * Edit mode's review: the chosen apps and the scope plan, applied as data
 * drafts and an updated dashboard copy like a template update.
 */
export function ScopeReview({
  plan,
  decisions,
  connections,
  app,
  reloaded,
  pending,
  onDecide,
  onEdit,
  onApply,
}: {
  plan: StoreTemplatePlan;
  decisions: Decisions;
  /** Names of the chosen connections. */
  connections: string[];
  /** The app the dashboard is fixed to; null: every app. */
  app: string | null;
  reloaded: boolean;
  pending: boolean;
  onDecide: (
    ref: string,
    choice: "template" | "customer" | "remove" | "keep" | null,
  ) => void;
  onEdit: () => void;
  onApply: () => void;
}) {
  const t = useT("storeTemplate");
  const changes = plan.records.some((record) => record.items.length > 0);
  return (
    <section className="card stack">
      <h2>{t("editReviewTitle")}</h2>
      <p>{connections.join(" · ")}</p>
      <p>{app ?? t("portfolio")}</p>
      {changes ? (
        // The rebuilt review's package Cards sit inside this legacy card
        // until Task 24 rebuilds the form (the Apps tab of an installed
        // App Portfolio); left as it is here on purpose.
        <ReviewView
          scopeChange
          plan={plan}
          decisions={decisions}
          onDecide={onDecide}
          onApply={onApply}
          pending={pending}
          notice={reloaded ? "reloaded" : null}
          error={null}
        />
      ) : (
        <p className="notice">{t("scopeUnchanged")}</p>
      )}
      <div className="actions">
        <button disabled={pending} onClick={onEdit}>
          {t("edit")}
        </button>
      </div>
    </section>
  );
}
/** The app the dashboard shows: searched, paged at 50. */
function MappingApps({
  apps,
  selected,
  disabled,
  onChange,
}: {
  apps: Choice[];
  /** The chosen app's key; "" for none. */
  selected: string;
  disabled: boolean;
  onChange: (key: string) => void;
}) {
  const t = useT("storeTemplate"),
    id = useId(),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const filtered = apps.filter((app) =>
    `${app.name} ${app.appId} ${app.account}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE)),
    current = Math.min(page, pages - 1);
  return (
    <fieldset className="app-picker stack" disabled={disabled}>
      <legend>{t("chooseApp")}</legend>
      <div className="field">
        <label htmlFor={`${id}-search`}>{t("searchApps")}</label>
        <input
          id={`${id}-search`}
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className="app-picker-list">
        {filtered.slice(current * PAGE, (current + 1) * PAGE).map((app) => (
          <label className="checkbox-row" key={app.key}>
            <input
              type="radio"
              name={id}
              checked={selected === app.key}
              disabled={disabled}
              onChange={() => onChange(app.key)}
            />
            <span>
              {app.name}
              <small className="help">
                {app.account} · {app.appId}
              </small>
            </span>
          </label>
        ))}
      </div>
      {!filtered.length ? <p className="muted">{t("noApps")}</p> : null}
      {pages > 1 ? (
        <nav className="actions" aria-label={t("searchApps")}>
          <button
            type="button"
            disabled={disabled || !current}
            onClick={() => setPage(current - 1)}
          >
            {t("previous")}
          </button>
          <span>{t("page", { page: current + 1, pages })}</span>
          <button
            type="button"
            disabled={disabled || current + 1 >= pages}
            onClick={() => setPage(current + 1)}
          >
            {t("next")}
          </button>
        </nav>
      ) : null}
    </fieldset>
  );
}
