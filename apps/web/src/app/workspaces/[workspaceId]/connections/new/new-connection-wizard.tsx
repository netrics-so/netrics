"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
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
} from "@/components/data-area/load-error-banner";
import { ShallowLink } from "@/components/data-area/shallow-link";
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
import { useLeaveGuard, releaseHistoryGuard } from "@/lib/leave-guard";
import { oauthOutcomeMessage, parseOAuthOutcome } from "@/lib/oauth-connection";
import { inProject } from "@/lib/project-scope";
import {
  APP_STORE_CONNECT_PROVIDER,
  fieldOfMessage,
  keyPayload,
  localizedFieldLabel,
  missingKeyFieldWith,
  signedKeyStrategyOf,
} from "@/lib/signed-key";
import type { ConnectorStanding } from "@/lib/sources";

/** What the page loaded for `?connection=` (back from the provider, done). */
export type WizardConnection = {
  connection: ConnectionDetail;
  /** The project it is in, by name; null for none. */
  projectName: string | null;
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
}

/** The Navigation API's place in the history, where the browser has it. */
function historyIndex(): number | null {
  const navigation = (
    window as unknown as {
      navigation?: { currentEntry?: { index: number } | null };
    }
  ).navigation;
  const index = navigation?.currentEntry?.index;
  return typeof index === "number" && index >= 0 ? index : null;
}

/** Follows a step without a navigation (ShallowLink's way, from code). */
function goTo(href: string, mode: "push" | "replace" = "push") {
  if (mode === "push") window.history.pushState(null, "", href);
  else window.history.replaceState(null, "", href);
}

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
 * leave the wizard: on the wizard's first history entry the guard stands
 * on its sentinel (useLeaveGuard's `history`), and Back from a later step
 * only walks back a step.
 */
export function NewConnectionWizard({
  workspaceId,
  connectors,
  standings = {},
  projectId = null,
  customApiDefinitionCount = 0,
  connection = null,
}: NewConnectionWizardProps) {
  const t = useT("sources.addSource");
  const wizardT = useT("connections.wizard");
  const tokenT = useT("connections.token");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const formId = `${useId()}connect`;
  const base = `/workspaces/${workspaceId}/connections/new`;

  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>({});
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [failure, setFailure] = useState<CheckFailure | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [pending, setPending] = useState<"check" | "create" | null>(null);
  /** The source exists; the drafts go once done shows. */
  const [created, setCreated] = useState(false);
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
  const count = Math.max(1, Number(params.get("count")) || 1);

  // A URL that asks for more than exists shows the step it resolves to.
  useEffect(() => {
    // Created: the page is on its way to done; nothing is clamped.
    if (active || created) return;
    let target: string | null = null;
    if (step === "connect" && requested !== "connect")
      target = stepHref(base, { step: "connect", connector: connector!.id });
    else if (step === "choose" && connectorParam && !connector?.available)
      target = base;
    else if (step === "choose" && requested && requested !== "choose")
      target = base;
    if (target) goTo(target, "replace");
  }, [active, base, connector, connectorParam, created, requested, step]);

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

  // Unsaved work asks before it is lost (one question for both guards).
  const dirty = !created && Object.values(drafts).some((one) => one.typed);
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"));
  const entry = useRef<{ index: number | null; href: string } | null>(null);
  const [guardBack, setGuardBack] = useState(false);
  useEffect(() => {
    entry.current ??= {
      index: historyIndex(),
      href: window.location.pathname + window.location.search,
    };
  }, []);
  useEffect(() => {
    if (!dirty) {
      setGuardBack(false);
      return;
    }
    const first = entry.current;
    if (!first || guardBack) return;
    const index = historyIndex();
    const atEntry =
      index !== null && first.index !== null
        ? index === first.index
        : window.location.pathname + window.location.search === first.href;
    if (atEntry) setGuardBack(true);
  }, [dirty, guardBack, params]);
  const backDialog = useLeaveGuard(dirty && guardBack, common("leaveUnsaved"), {
    history: true,
  });

  function change(id: string, update: Partial<Draft>, typed: boolean) {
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
    setCreated(true);
    await releaseHistoryGuard();
    router.push(
      stepHref(base, { step: "done", connection: ids[0]!, count: ids.length }),
    );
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
  // Apple Ads keeps its setup to itself: leaving its step asks (its own
  // guard) before the setup is gone.
  const linkGuard =
    step === "connect" && connector && guidedSetup(connector) ? "page" : "self";
  const linkTo = (id: WizardStep) => {
    if (step === "done") return undefined;
    if (id === "choose")
      return (
        <ShallowLink
          guard={linkGuard}
          href={stepHref(base, { step: "choose", connector: connector?.id })}
        />
      );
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
            ? stepHref(base, { step: "choose", connector: connector?.id })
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
        projectName={active.projectName}
        count={count}
      />
    );
    footer = (
      <DoneActions
        workspaceId={workspaceId}
        connectionId={active.connection.id}
        count={count}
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
        {content}
      </div>
      {leaveDialog}
      {backDialog}
    </WizardFrame>
  );
}
