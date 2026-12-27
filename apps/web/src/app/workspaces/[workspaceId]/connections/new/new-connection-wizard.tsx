"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Stepper, type StepState } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { backGuard } from "./back-guard";
import { hasPreview, newDraft, type Draft } from "./draft";
import { StepChoose } from "./step-choose";
import {
  StepConnect,
  typedConfigFields,
  type CheckFailure,
} from "./step-connect";
import { DoneActions, StepDone } from "./step-done";
import { StepFinishSetup, StepPick } from "./step-pick";
import {
  guidedSetup,
  oauthOnly,
  resolveStep,
  stepHref,
  stepsFor,
  type WizardStep,
} from "./wizard-steps";
import {
  errorDetail,
  failureDetail,
} from "@/components/page/load-error-banner";
import { ShallowLink } from "@/components/page/shallow-link";
import {
  ApiError,
  apiErrorMessage,
  createConnection,
  previewConnection,
} from "@/lib/api";
import { resourcesFromConfig } from "@/lib/config-resources";
import {
  coerceConfigValues,
  explicitEmptyKeys,
  parseConfigSchema,
} from "@/lib/config-schema";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  pushPageState,
  releaseHistoryGuard,
  replacePageState,
  UnsavedWorkScope,
  useBackLeavesPage,
  useLeaveGuard,
} from "@/lib/leave-guard";
import { oauthOutcomeMessage, parseOAuthOutcome } from "@/lib/oauth-connection";
import { hasRealSource } from "@/lib/overview";
import { inProject, type ProjectFact } from "@/lib/project-scope";
import {
  APP_STORE_CONNECT_PROVIDER,
  fieldOfMessage,
  keyPayload,
  localizedFieldLabel,
  missingKeyFieldWith,
  signedKeyStrategyOf,
} from "@/lib/signed-key";
import type { ConnectorStanding } from "@/lib/sources";
import { useSourcesChanged } from "@/lib/sources-changed";

/** What the page loaded for `?connection=` (back from the provider, done). */
export type WizardConnection = {
  connection: ConnectionDetail;
  /** The project it is in: by name, none, or unknown (the read failed). */
  project: ProjectFact;
  /** The role may finish its setup (connections:update). */
  canUpdate: boolean;
};

interface NewConnectionWizardProps {
  workspaceId: string;
  connectors: ConnectorCatalogEntry[];
  /** How each connector stands in the workspace (#306). */
  standings?: Readonly<Record<string, ConnectorStanding>>;
  /** The user's active project: new connections start in it (#573). */
  projectId?: string | null;
  /** Custom API definitions of the workspace (the custom API cards). */
  customApiDefinitionCount?: number;
  /** The connection `?connection=` names, if the page found it. */
  connection?: WizardConnection | null;
  /** The `?connection=` the page was loaded for, found or not. */
  connectionAsked?: string | null;
}

/** Follows a step without a navigation (ShallowLink's way, from code). */
function goTo(href: string, mode: "push" | "replace" = "push") {
  if (mode === "push") pushPageState(href);
  else replacePageState(href);
}

/** What this wizard run created last (Apple Ads: one per ad account). */
type Created = { connectorId: string; connectionIds: string[]; done: string };

/**
 * Add source (plan Task 19): a wizard of four steps in the URL, built
 * from WizardFrame and Stepper. Choose a connector, connect it (sign-in
 * and settings, checked with the provider), pick what to sync, done.
 *
 * Steps change without a navigation (ShallowLink, history.pushState):
 * the page stays mounted and keeps a draft per connector in memory, so
 * the Stepper's done steps, Back in the wizard and in the browser walk
 * the steps and lose nothing, and a reload drops the typed secrets
 * (pick falls back to connect). `?step=` never resolves ahead of what
 * exists (resolveStep); a URL that asks for more is replaced by the step
 * it resolves to. After the source is created, the page goes to done.
 *
 * Unsaved work: from the first typed field until the source is created,
 * leaving by a link (the menu, Cancel, a custom API card), the palette or
 * a reload asks once ("Stay" or "Leave"). Browser Back asks when it would
 * leave the wizard: where the entry below is not the wizard's, the guard
 * stands on its sentinel (useLeaveGuard's `history`), and Back from any
 * other entry only walks back a step. A step whose own form holds the
 * work (Apple Ads, FinishSetup) asks at every exit off it, whatever entry
 * it is on. The rule is backGuard (back-guard.ts); arming the guard drops
 * the browser's Forward entries above the guarded entry.
 */
export function NewConnectionWizard({
  workspaceId,
  connectors,
  standings = {},
  projectId = null,
  customApiDefinitionCount = 0,
  connection = null,
  connectionAsked = null,
}: NewConnectionWizardProps) {
  const t = useT("sources.addSource");
  const wizardT = useT("connections.wizard");
  const tokenT = useT("connections.token");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const sourcesChanged = useSourcesChanged();
  const params = useSearchParams();
  const formId = `${useId()}connect`;
  const base = `/workspaces/${workspaceId}/connections/new`;

  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>({});
  // Choose's search and category, kept while the other steps show.
  const [filters, setFilters] = useState(() => ({
    q: params.get("q") ?? "",
    category: params.get("category") ?? "all",
  }));
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [failure, setFailure] = useState<CheckFailure | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [pending, setPending] = useState<"check" | "create" | null>(null);
  /** The source exists; the drafts go once done shows. */
  const [created, setCreated] = useState(false);
  /**
   * What this run created, until something new is typed or done is left
   * by its links: done tells it as just created (any other
   * `?connection=&step=done` is told as it stands), and a step of it
   * reached by Back or Forward goes to done instead of offering a second,
   * duplicate source. Gone with the wizard.
   */
  const [justCreated, setJustCreated] = useState<Created | null>(null);
  const busy = useRef(false);
  const [settling, setSettling] = useState<Readonly<Record<string, boolean>>>(
    {},
  );
  const pickersSettling = Object.values(settling).some(Boolean);

  // Where the URL points.
  const requested = params.get("step") ?? undefined;
  const connectionParam = params.get("connection");
  const active =
    connection && connectionParam === connection.connection.id
      ? connection
      : null;
  // Back or Forward onto an entry of another `?connection=` than the page
  // was loaded for (done, left by "Add another source"): the router shows
  // the URL at once and loads the page for it; until that arrives, what
  // the page holds says nothing about this connection.
  const arriving =
    connectionParam !== null && connectionParam !== connectionAsked;
  const connectorParam = params.get("connector");
  const connector = useMemo(
    () =>
      (active
        ? connectors.find((c) => c.id === active.connection.connectorId)
        : connectors.find((c) => c.id === connectorParam)) ?? null,
    [active, connectorParam, connectors],
  );
  const draft = connector
    ? (drafts[connector.id] ?? newDraft(connector))
    : null;
  const step: WizardStep = resolveStep({
    requested,
    connector,
    hasDraft: hasPreview(draft ?? undefined),
    connection: active ? active.connection : null,
  });
  const steps = stepsFor(connector);
  // Just created by this page (not an old source opened at done): how
  // many, for "3 sources are connected".
  const fresh =
    active !== null &&
    justCreated?.connectionIds.includes(active.connection.id) === true;
  const count = fresh ? justCreated!.connectionIds.length : 1;
  // Back or Forward onto a step of what was just created (its form would
  // be empty): done instead, decided before anything of the step paints.
  const stale =
    justCreated !== null &&
    !active &&
    !created &&
    (step === "connect" || step === "pick") &&
    connector?.id === justCreated.connectorId &&
    drafts[connector.id]?.typed !== true;
  useLayoutEffect(() => {
    if (stale && justCreated) router.replace(justCreated.done);
  }, [stale, justCreated, router]);

  // A URL that asks for more than exists shows the step it resolves to.
  useEffect(() => {
    // Created: the page is on its way to done; nothing is clamped.
    if (active || created || stale || arriving) return;
    let target: string | null = null;
    if (step === "connect" && requested !== "connect")
      target = stepHref(base, { step: "connect", connector: connector!.id });
    else if (step === "choose" && connectorParam && !connector?.available)
      target = base;
    else if (step === "choose" && requested && requested !== "choose")
      target = base;
    if (target) goTo(target, "replace");
  }, [
    active,
    arriving,
    base,
    connector,
    connectorParam,
    created,
    requested,
    stale,
    step,
  ]);

  // Done shows: the drafts are gone, and the wizard starts afresh.
  useEffect(() => {
    if (!active || !created) return;
    setDrafts({});
    setCreated(false);
    setPending(null);
  }, [active, created]);

  // The step's messages belong to it.
  useEffect(() => {
    setFieldErrors({});
    setFailure(null);
    setCreateError(null);
    setResourceError(null);
  }, [step, connector?.id]);

  // Unsaved work asks before it is lost, one question whatever holds it.
  // The drafts are the wizard's: kept across steps, lost only by leaving
  // the wizard. A step's own form (Apple Ads' setup, FinishSetup) holds
  // work the wizard cannot keep: its guards report it (UnsavedWorkScope),
  // and every exit off that step asks, the wizard's own step links and
  // browser Back included.
  const draftDirty = !created && Object.values(drafts).some((one) => one.typed);
  // The step's own form's unsaved work, as its guards last reported it,
  // for the step it was reported on: a report from the step just left
  // does not count for the next one.
  const stepId = `${step}|${connector?.id ?? ""}|${active?.connection.id ?? ""}`;
  const [stepWork, setStepWork] = useState({ id: "", dirty: false });
  const stepDirty = stepWork.dirty && stepWork.id === stepId;
  const leaveDialog = useLeaveGuard(draftDirty, common("leaveUnsaved"));
  // Browser Back (backGuard): asks where it would lose work. Whether
  // Back leaves the wizard is read from the history as it stands
  // (useBackLeavesPage), not from how the wizard was entered: the wizard
  // remembers no entry of its own.
  const backLeaves = useBackLeavesPage();
  const backRule = backGuard({
    created,
    stepDirty,
    draftDirty,
    backLeaves,
    entry: stepId,
  });
  const backDialog = useLeaveGuard(backRule.guarded, common("leaveUnsaved"), {
    history: true,
    entryKey: backRule.entryKey,
    // Leave chosen with nothing of the app below (a new tab, back from
    // the provider's sign-in): where Cancel goes, not nowhere.
    onLeaveInPlace: () => router.push(`/workspaces/${workspaceId}/sources`),
  });

  function change(id: string, update: Partial<Draft>, typed: boolean) {
    // Something new is typed: what was created before is history.
    if (typed) setJustCreated(null);
    setDrafts((current) => {
      const target = connectors.find((c) => c.id === id);
      if (!target) return current;
      const previous = current[id] ?? newDraft(target);
      return {
        ...current,
        [id]: { ...previous, ...update, typed: previous.typed || typed },
      };
    });
  }

  /** The source exists: nothing is left to lose, then on to done. */
  async function finished(ids: string[]) {
    if (!connector) return;
    setCreated(true);
    const done = stepHref(base, { step: "done", connection: ids[0]! });
    setJustCreated({ connectorId: connector.id, connectionIds: ids, done });
    await releaseHistoryGuard();
    // In place of the step it was created from: Back from done does not
    // return to a filled-in form for a source that already exists. The
    // shell counts the new source (a setup to finish needs attention).
    sourcesChanged({ href: done, replace: true });
  }

  // The connector's fields and how it signs in.
  const fields = useMemo(
    () => (connector ? parseConfigSchema(connector.configSchema) : []),
    [connector],
  );
  const keyStrategy = signedKeyStrategyOf(connector ?? undefined);
  const wantsToken =
    keyStrategy === null &&
    (connector?.authStrategies.some((s) => s.strategy === "token") ?? false);
  const withPick = steps.includes("pick");

  function payload(current: Draft) {
    const explicitEmpty = explicitEmptyKeys(
      (connector?.configOptions ?? []).flatMap((option) => {
        const field = fields.find((f) => f.key === option.key);
        return field ? [field] : [];
      }),
    );
    const config = coerceConfigValues(
      fields,
      current.configValues,
      explicitEmpty,
    );
    if (keyStrategy)
      return {
        config,
        ...keyPayload(
          keyStrategy,
          current.keyValues,
          current.keyPair?.pendingKeyId ?? null,
        ),
      };
    return {
      config,
      ...(wantsToken && current.token !== ""
        ? { credentials: { token: current.token } }
        : {}),
    };
  }

  /** Required fields left empty, said at each before anything is sent. */
  function missingFields(current: Draft): Record<string, string> {
    const missing: Record<string, string> = {};
    if (current.name.trim() === "")
      missing.name = wizardT("fieldRequired", { field: t("nameLabel") });
    if (wantsToken && current.token.trim() === "") {
      const strategy = connector!.authStrategies.find(
        (s) => s.strategy === "token",
      );
      missing.token = wizardT("fieldRequired", {
        field: strategy?.tokenLabel ?? tokenT("accessToken"),
      });
    }
    if (keyStrategy) {
      const key = missingKeyFieldWith(
        keyStrategy,
        current.keyValues,
        current.keyPair !== null,
      );
      if (key)
        missing[key.key] =
          key.input === "file"
            ? keyStrategy.generatedKeyPair
              ? wizardT("generateOrPaste")
              : wizardT("chooseFile")
            : wizardT("fieldRequired", {
                field: localizedFieldLabel(keyStrategy, key, locale),
              });
    }
    for (const field of typedConfigFields(connector!))
      if (
        field.required &&
        field.type !== "boolean" &&
        (current.configValues[field.key] ?? "").trim() === ""
      )
        missing[field.key] = wizardT("fieldRequired", { field: field.label });
    return missing;
  }

  /** A failure at the field it names, else in the step's banner. */
  function showFailure(
    refused: boolean,
    text: string | null,
    detail: CheckFailure["detail"],
  ) {
    const field = text
      ? fieldOfMessage(text, keyStrategy?.fields ?? [], fields)
      : null;
    if (field && text) {
      setFieldErrors({ [field]: text });
      setFailure(null);
    } else {
      setFieldErrors({});
      setFailure({ refused, detail });
    }
  }

  async function create(current: Draft) {
    if (!connector) return;
    let resources: string[] | undefined;
    const preview = current.preview;
    if (keyStrategy?.provider === APP_STORE_CONNECT_PROVIDER)
      resources = current.appSelection ?? undefined;
    else if (
      !resourcesFromConfig(connector.id) &&
      preview &&
      preview.resources.length > 0 &&
      current.selectedResources
    ) {
      if (current.selectedResources.size === 0) {
        setResourceError(t("selectResource"));
        return;
      }
      if (current.selectedResources.size < preview.resources.length)
        resources = [...current.selectedResources];
    }
    setPending("create");
    try {
      const { connection: created } = await createConnection(
        workspaceId,
        inProject(
          {
            connectorId: connector.id,
            name: current.name.trim() || connector.name,
            ...payload(current),
            ...(resources ? { resources } : {}),
            ...(connector.datasets?.length
              ? { retention: current.retention }
              : {}),
          },
          projectId,
        ),
      );
      await finished([created.id]);
    } catch (cause) {
      setCreateError(apiErrorMessage(cause, locale));
      setPending(null);
    }
  }

  async function onCheck() {
    if (!connector || !draft || busy.current) return;
    setFailure(null);
    setCreateError(null);
    const missing = missingFields(draft);
    setFieldErrors(missing);
    if (Object.keys(missing).length > 0) {
      // The first field to fill in takes the focus.
      const first = Object.keys(missing)[0]!;
      document
        .getElementById(
          first === "name"
            ? "connection-name"
            : first === "token"
              ? "connection-token"
              : keyStrategy?.fields.some((field) => field.key === first)
                ? `key-${first}`
                : `config-${first}`,
        )
        ?.focus();
      return;
    }
    busy.current = true;
    setPending("check");
    try {
      const result = await previewConnection(workspaceId, {
        connectorId: connector.id,
        ...payload(draft),
      });
      change(
        connector.id,
        {
          preview: result,
          selectedResources: result.check.ok
            ? new Set(result.resources.map((r) => r.id))
            : null,
          appSelection: null,
        },
        false,
      );
      if (!result.check.ok) {
        const text = result.check.message
          ? failureDetail(
              { code: result.check.code, message: result.check.message },
              locale,
            )
          : null;
        showFailure(true, text?.text ?? null, text);
        setPending(null);
        return;
      }
      if (withPick) {
        setPending(null);
        goTo(stepHref(base, { step: "pick", connector: connector.id }));
        return;
      }
      await create({ ...draft, preview: result });
    } catch (cause) {
      const detail = errorDetail(cause, locale);
      // A refusal comes back as the provider's words, not as a code.
      const refused =
        cause instanceof ApiError && !/^[a-z_]+$/.test(cause.code);
      showFailure(refused, detail.text, detail);
      setPending(null);
    } finally {
      busy.current = false;
    }
  }

  async function onCreate() {
    if (!draft || busy.current || pickersSettling) return;
    busy.current = true;
    setCreateError(null);
    setResourceError(null);
    try {
      await create(draft);
    } finally {
      busy.current = false;
    }
  }

  // The Stepper: done steps before the current one, the ones that can be
  // returned to as links.
  const index = steps.indexOf(step);
  // The step's own form has unsaved work: its links ask before it goes.
  const linkGuard = stepDirty ? "page" : "self";
  // Choose as it was left: its search and category.
  const chooseHref = stepHref(base, {
    step: "choose",
    connector: connector?.id ?? null,
    q: filters.q,
    category: filters.category,
  });
  const linkTo = (id: WizardStep) => {
    if (step === "done") return undefined;
    if (id === "choose")
      return <ShallowLink guard={linkGuard} href={chooseHref} />;
    if (id === "connect" && connector && !active)
      return (
        <ShallowLink
          guard={linkGuard}
          href={stepHref(base, { step: "connect", connector: connector.id })}
        />
      );
    return undefined;
  };
  const stepper = (
    <Stepper
      label={t("stepsLabel")}
      compactText={t("stepOf", { current: index + 1, total: steps.length })}
      stateLabels={{ done: t("stateDone"), upcoming: t("stateUpcoming") }}
      steps={steps.map((id, at) => {
        const state: StepState =
          at < index ? "done" : at === index ? "current" : "upcoming";
        const render = state === "done" ? linkTo(id) : undefined;
        return {
          id,
          label: t(`steps.${id}`),
          state,
          ...(render ? { render } : {}),
        };
      })}
    />
  );

  const sources = `/workspaces/${workspaceId}/sources`;
  // Back from the provider without a connection: what happened there.
  const outcome = oauthOutcomeMessage(
    parseOAuthOutcome(params.get("oauth") ?? undefined),
    locale,
  );
  const back = (
    <Button variant="ghost" icon="chevron-left" asChild>
      <Link href={sources}>
        {step === "done" ? t("backToSources") : t("cancel")}
      </Link>
    </Button>
  );
  const previous = (to: "choose" | "connect") => (
    <Button variant="secondary" asChild>
      <ShallowLink
        guard={linkGuard}
        href={
          to === "choose"
            ? chooseHref
            : stepHref(base, { step: "connect", connector: connector!.id })
        }
      >
        {t("back")}
      </ShallowLink>
    </Button>
  );

  let content: ReactNode;
  let footer: ReactNode;
  if (step === "choose") {
    const chosen = connector && drafts[connector.id] ? connector : null;
    content = (
      <StepChoose
        workspaceId={workspaceId}
        connectors={connectors}
        standings={standings}
        customApiDefinitionCount={customApiDefinitionCount}
        hrefFor={(id) => stepHref(base, { step: "connect", connector: id })}
        search={filters.q}
        category={filters.category}
        onFiltersChange={setFilters}
      />
    );
    footer = chosen ? (
      <Button asChild>
        <ShallowLink
          href={stepHref(base, { step: "connect", connector: chosen.id })}
        >
          {t("continueWith", { name: chosen.name })}
        </ShallowLink>
      </Button>
    ) : (
      <p className="m-0 text-sm leading-5 text-ink-muted">{t("chooseHint")}</p>
    );
  } else if (step === "connect" && connector && draft) {
    const ownActions = oauthOnly(connector) || guidedSetup(connector);
    content = (
      <StepConnect
        workspaceId={workspaceId}
        connector={connector}
        draft={draft}
        onChange={(update, field) => {
          change(connector.id, update, true);
          if (field)
            setFieldErrors((current) =>
              current[field] ? { ...current, [field]: undefined } : current,
            );
        }}
        fieldErrors={fieldErrors}
        failure={failure}
        createError={createError}
        pending={pending !== null}
        formId={formId}
        projectId={projectId}
        returnPath={base}
        onSubmit={() => void onCheck()}
        onGuidedCreated={(ids) => void finished(ids)}
      />
    );
    footer = (
      <>
        {previous("choose")}
        {ownActions ? null : (
          <Button type="submit" form={formId} loading={pending !== null}>
            {withPick ? t("checkAndContinue") : t("checkAndCreate")}
          </Button>
        )}
      </>
    );
  } else if (step === "pick" && active) {
    content = (
      <StepFinishSetup
        workspaceId={workspaceId}
        connection={active.connection}
        connector={connector ?? undefined}
        canUpdate={active.canUpdate}
        projectUnassigned={params.get("projectNotice") === "unassigned"}
        finishedHref={stepHref(base, {
          step: "done",
          connection: active.connection.id,
        })}
      />
    );
    footer = (
      <Button variant="secondary" asChild>
        <Link
          href={`/workspaces/${workspaceId}/connections/${active.connection.id}`}
        >
          {t("finishLater")}
        </Link>
      </Button>
    );
  } else if (step === "pick" && connector && draft) {
    content = (
      <StepPick
        workspaceId={workspaceId}
        connector={connector}
        draft={draft}
        onChange={(update) => {
          change(connector.id, update, true);
          if ("selectedResources" in update) setResourceError(null);
        }}
        onSettlingChange={(key, value) =>
          setSettling((current) =>
            current[key] === value ? current : { ...current, [key]: value },
          )
        }
        pending={pending !== null}
        error={createError}
        resourceError={resourceError}
      />
    );
    footer = (
      <>
        {previous("connect")}
        <Button
          loading={pending === "create"}
          disabled={pickersSettling}
          onClick={() => void onCreate()}
        >
          {t("create")}
        </Button>
      </>
    );
  } else if (step === "done" && active) {
    const doneConnector = connectors.find(
      (c) => c.id === active.connection.connectorId,
    );
    content = (
      <StepDone
        connection={active.connection}
        connectorName={doneConnector?.name ?? active.connection.connectorName}
        project={active.project}
        count={count}
        fresh={fresh}
      />
    );
    footer = (
      <DoneActions
        workspaceId={workspaceId}
        connectionId={active.connection.id}
        count={count}
        realSource={hasRealSource([
          // This one, and the workspace's sources when the page loaded.
          active.connection,
          ...Object.entries(standings).flatMap(([connectorId, standing]) =>
            standing.connections > 0 ? [{ connectorId }] : [],
          ),
        ])}
        onFollow={() => setJustCreated(null)}
      />
    );
  }

  return (
    <WizardFrame
      title={t("title")}
      description={t("description")}
      back={back}
      stepper={stepper}
      footer={footer}
      width={step === "choose" ? "full" : "column"}
      step={step}
      data-testid="add-source"
    >
      <div className="flex min-w-0 flex-col gap-6">
        {outcome ? (
          <Banner
            tone={outcome.tone === "error" ? "error" : "info"}
            role={outcome.tone === "error" ? "alert" : "status"}
            title={outcome.text}
          />
        ) : null}
        {/* A just-created source's step on its way to done, or a
            connection the page is still loading: nothing of it shows
            meanwhile. */}
        <UnsavedWorkScope
          onChange={(dirty) => setStepWork({ id: stepId, dirty })}
        >
          {stale || arriving ? null : content}
        </UnsavedWorkScope>
      </div>
      {leaveDialog}
      {backDialog}
    </WizardFrame>
  );
}
