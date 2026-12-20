"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Heading } from "@netrics/ui/components/heading";
import { IssueList } from "@netrics/ui/components/issue-list";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";
import { Stepper, type StepState } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { useConfirmation } from "@/components/confirm-dialog";
import { LoadErrorBanner } from "@/components/page/load-error-banner";
import { ShallowLink } from "@/components/page/shallow-link";
import { CustomApiRequestError } from "@/lib/custom-api";
import {
  BUILDER_STEPS,
  draftDefinitionOf,
  issueValues,
  pickRecords,
  reachable,
  stepIssues,
  stepOfPath,
  type BuilderStep,
} from "@/lib/custom-api-builder";
import { fieldIssues, fieldOfPath } from "@/lib/custom-api-field-issues";
import { useLocale, useT } from "@/lib/i18n/client";
import { providerText } from "@/lib/provider-text";

import {
  FieldIssuesProvider,
  RevealProvider,
  useRevealers,
  type FieldRefusal,
} from "./field-issues";

import { StepBasics } from "./step-basics";
import { StepLogin } from "./step-login";
import { StepPaging } from "./step-paging";
import { StepRequest } from "./step-request";
import { StepResponse } from "./step-response";
import { StepSchedule } from "./step-schedule";
import { ReadOnlyConfirm } from "./read-only-confirm";
import { TestPanel } from "./test-panel";
import { CustomApiSummary } from "./summary";
import {
  useBuilder,
  type BuilderController,
  type CustomApiBuilderProps,
} from "./use-builder";

// Kept where their tests import them (plan Task 21 moved them).
export {
  challengeCurrent,
  confirmationAfterTest,
  keptTestConfirmation,
  rememberedConfirmation,
  secretInputsAfterTest,
  stateAfterTest,
  watchEdit,
  watchTest,
  type CustomApiBuilderProps,
  type PendingChallenge,
  type TestWatch,
} from "./use-builder";
export { firstOpenStep, reachable } from "@/lib/custom-api-builder";

const CREDENTIALS = new Set([
  "apiKey",
  "token",
  "username",
  "password",
  "clientId",
  "clientSecret",
]);

type BuilderProps = CustomApiBuilderProps & {
  /** A message above the step (the OAuth sign-in's outcome). */
  banner?: ReactNode;
};

/**
 * The six-step custom API builder (#807): Basics, Login, Request, Response,
 * Paging and time window, Schedule and review, with the test panel under
 * steps 3 to 6. The draft connection is created on the first entry to
 * Login, never on page load.
 *
 * Built on WizardFrame and Stepper (plan Task 21): the same frame, Stepper
 * and footer for a new custom API (a page of its own, with its title and
 * the way back to the list) and for a saved one's Builder tab (under the
 * definition's header and tabs, so without a title of its own). The
 * Stepper spans the frame, so its six names show whole; every step and
 * the test panel under it keep the 720 px column. The step is in the URL
 * (`?step=`); state, draft and leave guards are useBuilder's.
 * The step bodies are on @netrics/ui (Tasks 22 and 23).
 */
export function CustomApiBuilder(props: BuilderProps) {
  if (!props.canEdit && props.definition)
    return <CustomApiSummary definition={props.definition} />;
  return <Builder {...props} />;
}

function Builder({ banner, ...props }: BuilderProps) {
  const t = useT("customApi");
  const locale = useLocale();
  const b = useBuilder(props);
  const discardQuestion = useConfirmation();
  const { state, step, index, stepOptions, definition } = b;
  const withPanel = index >= 2;
  const headingId = useId();
  const revealers = useRevealers();

  // A step change moves the focus to the step's name, which is read out;
  // not on arrival (a page that just loaded keeps its own focus).
  // A restored draft's first step is an arrival too.
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef<string | null>(null);
  const restoring = b.restoring;
  useEffect(() => {
    if (restoring || shownStep.current === step) return;
    const first = shownStep.current === null;
    shownStep.current = step;
    if (!first) heading.current?.focus();
  }, [step, restoring]);

  const stepper = (
    <Stepper
      label={t("stepper.label")}
      compactText={t("stepper.stepOf", {
        current: index + 1,
        total: BUILDER_STEPS.length,
      })}
      stateLabels={{ done: t("stepper.done"), upcoming: t("stepper.upcoming") }}
      steps={BUILDER_STEPS.map((id) => {
        // Complete and reachable: done, a link. Not by URL either: the
        // others are never links (resolveBuilderStep).
        const done =
          id !== step &&
          !b.restoring &&
          stepIssues(state, id, stepOptions).length === 0 &&
          reachable(state, id, stepOptions);
        const stepState: StepState =
          id === step ? "current" : done ? "done" : "upcoming";
        return {
          id,
          label: t(`steps.${id}`),
          state: stepState,
          ...(done
            ? {
                // The draft's update runs first (goTo), then the entry.
                render: (
                  <ShallowLink
                    href={b.stepHref(id)}
                    onClick={(event) => {
                      // A new tab or window opens the link as it is.
                      if (
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      void b.goTo(id);
                    }}
                  />
                ),
              }
            : {}),
        };
      })}
    />
  );

  const incomplete =
    b.issues.length > 0 ? t("nav.openCount", { count: b.issues.length }) : null;
  const footer = (
    <>
      {index > 0 ? (
        <Button
          variant="secondary"
          disabled={b.busy}
          onClick={() => void b.goTo(BUILDER_STEPS[index - 1]!)}
        >
          {t("nav.back")}
        </Button>
      ) : null}
      {step === "review" ? (
        <Button
          loading={b.pending === "save"}
          disabled={b.busy || incomplete !== null}
          disabledReason={incomplete ?? undefined}
          onClick={() => void b.save()}
        >
          {b.saved
            ? t("review.retry")
            : definition
              ? t("review.saveVersion")
              : t("review.save")}
        </Button>
      ) : (
        <Button
          loading={b.pending === "draft"}
          disabled={b.busy || b.restoring || incomplete !== null}
          disabledReason={
            b.restoring ? t("nav.restoring") : (incomplete ?? undefined)
          }
          onClick={() => void b.goTo(BUILDER_STEPS[index + 1]!)}
        >
          {t("nav.continue")}
        </Button>
      )}
    </>
  );
  // Discard asks when there is something to lose (unsaved work, or a test
  // login on the draft, which it deletes); a clean builder just leaves.
  const discard = async () => {
    if (b.dirty || b.testLogin) {
      // A saved custom API keeps its saved version, a saved draft (#1188)
      // its saved input: only the edits go.
      const savedDraft = b.definitionDraftId !== null;
      const saved = definition !== undefined || savedDraft;
      const confirmed = await discardQuestion.ask({
        title: saved ? t("discard.titleSaved") : t("discard.title"),
        text: savedDraft
          ? b.testLogin
            ? t("discard.textDraftLogin")
            : t("discard.textDraft")
          : saved
            ? b.testLogin
              ? t("discard.textSavedLogin")
              : t("discard.textSaved")
            : b.testLogin
              ? t("discard.textLogin")
              : t("discard.text"),
        confirm: saved ? t("discard.confirmSaved") : t("discard.confirm"),
        cancel: t("discard.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
    }
    await b.discard();
  };
  // Save draft (#1188): a new custom API's input, from any step, with a
  // name; a saved one has versions instead.
  const unnamed = b.state.name.trim() === "";
  const footerStart = (
    <>
      <Button variant="ghost" disabled={b.busy} onClick={() => void discard()}>
        {b.pending === "discard" ? t("nav.discarding") : t("nav.discard")}
      </Button>
      {b.canSaveDraft ? (
        <Button
          variant="secondary"
          loading={b.pending === "saveDraft"}
          disabled={b.busy || b.restoring || unnamed}
          disabledReason={
            b.restoring
              ? t("nav.restoring")
              : unnamed
                ? t("nav.saveDraftNeedsName")
                : undefined
          }
          onClick={() => void b.saveDraft()}
        >
          {t("nav.saveDraft")}
        </Button>
      ) : null}
    </>
  );

  const baseUrl = testBaseUrl(b);
  // The step's open issues at their fields; a refusal that names a field
  // of this step shows there, anything else in the banner below.
  const typed = Object.fromEntries(
    Object.entries(b.secretInputs).filter(([, value]) => value),
  );
  const placed = fieldIssues(state, step, typed).filter((issue) =>
    b.issues.includes(issue.key),
  );
  const refusals = refusalsAt(b, step, locale);
  // A refusal at a field the step hides (a closed field's details): open
  // it, so its words show. Once per refusal: the first field it names
  // changes only with a new failure.
  const firstRefused = Object.keys(refusals)[0] ?? null;
  const { reveal } = revealers;
  useEffect(() => {
    if (firstRefused) reveal(firstRefused);
  }, [b.failure, firstRefused, reveal]);
  const failureShown =
    b.failure && b.failure.kind !== "save" && !b.conflict.open
      ? Object.keys(refusals).length === 0
      : false;
  const content = b.restoring ? (
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-7 w-full max-w-60" />
        <Spinner label={t("nav.restoring")} />
      </div>
      <Skeleton className="h-60 w-full" />
    </div>
  ) : (
    // The test panel under the step, in the step's column (its request
    // log scrolls inside its own table).
    <div className="flex min-w-0 flex-col gap-6">
      <section
        aria-labelledby={headingId}
        className="flex min-w-0 flex-col gap-4"
      >
        <Heading ref={heading} id={headingId} tabIndex={-1}>
          {t(`steps.${step}`)}
        </Heading>
        {/* One banner (#1207): a save conflict's choice replaces the
            others while it is open. */}
        {b.conflict.open ? null : banner}
        {!b.conflict.open && b.unreadableDraft ? (
          <Banner tone="warning" role="alert" title={t("nav.draftUnreadable")}>
            {t("nav.draftUnreadableHelp")}
          </Banner>
        ) : null}
        {b.conflict.banner}
        <Card className="min-w-0">
          <RevealProvider value={revealers.register}>
            <FieldIssuesProvider
              key={step}
              issues={placed}
              refusals={refusals}
              refusalKey={b.failure}
            >
              <StepBody
                b={b}
                workspaceId={props.workspaceId}
                projects={props.projects}
              />
            </FieldIssuesProvider>
          </RevealProvider>
        </Card>
        {/* One banner: a stale version says it all; a refusal that named
            a field of this step shows there. */}
        {failureShown && b.failure ? (
          <LoadErrorBanner
            alert
            title={t(`failures.${b.failure.kind as "draft"}`)}
            description={t(`failures.${b.failure.kind as "draft"}Help`)}
            detail={failureDetail(b.failure.cause, b.error, locale)}
          />
        ) : b.error &&
          !b.conflict.open &&
          Object.keys(refusals).length === 0 ? (
          <Banner tone="error" role="alert" title={b.error} />
        ) : null}
        <StepChecks b={b} placed={placed} onReveal={revealers.reveal} />
      </section>
      {withPanel ? (
        <div className="flex min-w-0 flex-col gap-4">
          {b.challenge ? (
            <ReadOnlyConfirm
              request={draftDefinitionOf(state).stream.request}
              pagination={state.stream.pagination}
              {...(baseUrl ? { baseUrl } : {})}
              key={b.challenge.hash}
              pending={b.pending === "test"}
              onConfirm={() => {
                // The current request, which is the one confirmed: never
                // an earlier copy of the state.
                if (b.challenge)
                  void b.test(b.challenge.pages, state, b.challenge.hash);
              }}
              onCancel={b.cancelChallenge}
            />
          ) : null}
          <TestPanel
            test={state.lastTest}
            error={b.testError}
            pending={b.pending === "test"}
            missingSecrets={b.missing.map(
              (name) =>
                state.variables.find((v) => v.id === name)?.label ||
                (CREDENTIALS.has(name) ? t(`login.${name as "token"}`) : name),
            )}
          />
        </div>
      ) : null}
    </div>
  );

  const frame = {
    stepper,
    footer,
    footerStart,
    stepperWidth: "full",
    "data-testid": "custom-api-builder",
  } as const;
  const body = (
    <>
      {content}
      {b.dialogs}
      {discardQuestion.dialog}
    </>
  );
  // A saved custom API's page names it (its header and tabs above).
  return definition ? (
    <WizardFrame {...frame}>{body}</WizardFrame>
  ) : (
    <WizardFrame
      {...frame}
      // A reopened draft is named as saved, as its page's title (#1197).
      title={props.savedDraft?.name ?? t("title.new")}
      back={
        <Button variant="ghost" icon="chevron-left" asChild>
          <Link href={`/workspaces/${props.workspaceId}/custom-apis`}>
            {t("nav.backToList")}
          </Link>
        </Button>
      }
    >
      {body}
    </WizardFrame>
  );
}

function testBaseUrl(b: BuilderController): string | undefined {
  return b.state.environments
    .find((e) => e.id === b.state.environmentId)
    ?.baseUrl.trim();
}

/**
 * A refusal's detail line: the provider's or server's own words when
 * they are not a code (marked English in another language), else the
 * builder's wording of it.
 */
function failureDetail(
  cause: unknown,
  error: string | null,
  locale: ReturnType<typeof useLocale>,
) {
  if (cause instanceof CustomApiRequestError && !/^[a-z_]+$/.test(cause.code))
    return providerText({ code: null, message: cause.code }, locale);
  return error ? { text: error, english: false } : null;
}

/**
 * The fields of `step` a refusal names (its issues' paths), with the
 * server's words: they are shown there instead of in a banner.
 */
function refusalsAt(
  b: BuilderController,
  step: BuilderStep,
  locale: ReturnType<typeof useLocale>,
): Record<string, FieldRefusal> {
  const cause = b.failure?.cause;
  if (!(cause instanceof CustomApiRequestError) || b.conflict.open) return {};
  const out: Record<string, FieldRefusal> = {};
  for (const issue of cause.issues) {
    const field = fieldOfPath(issue.path, b.state);
    if (!field || stepOfPath(issue.path) !== step || out[field]) continue;
    out[field] = {
      text: issue.message,
      ...(locale === "en" ? {} : { lang: "en" }),
    };
  }
  return out;
}

/**
 * What keeps the step from being complete ("Before you continue", each
 * item a link to its field), and the hints while editing.
 */
function StepChecks({
  b,
  placed,
  onReveal,
}: {
  b: BuilderController;
  placed: ReturnType<typeof fieldIssues>;
  /** Opens what hides an item's field (a closed part of the step). */
  onReveal: (target: string) => void;
}) {
  const t = useT("customApi");
  return (
    <>
      <IssueList
        title={t("nav.before")}
        onReveal={onReveal}
        items={b.issues.map((key) => {
          const target = placed.find((issue) => issue.key === key)?.field;
          return {
            id: key,
            label: t(key as "issues.nameRequired", issueValues(b.state)),
            ...(target ? { target } : {}),
          };
        })}
      />
      {b.hints.map((key) => (
        <Banner
          key={key}
          tone="info"
          title={t(key.replace("issues.", "hints.") as "hints.secretMissing")}
        />
      ))}
    </>
  );
}

/** The current step's body (rebuilt in Tasks 22 and 23). */
function StepBody({
  b,
  workspaceId,
  projects,
}: {
  b: BuilderController;
  workspaceId: string;
  projects: CustomApiBuilderProps["projects"];
}) {
  const { state, update, definition, busy } = b;
  switch (b.step) {
    case "basics":
      return (
        <StepBasics
          state={state}
          update={update}
          projects={projects}
          savedEnvironmentIds={
            new Set(definition?.document.environments.map((e) => e.id) ?? [])
          }
        />
      );
    case "login":
      return (
        <StepLogin
          state={state}
          update={update}
          workspaceId={workspaceId}
          draftId={b.draftId}
          secretsLost={b.secretsLost}
          pending={busy}
          values={b.secretInputs}
          onValueChange={b.setSecretInput}
          onSaveSecrets={b.saveSecrets}
          onSignIn={() => void b.signIn()}
        />
      );
    case "request":
      return (
        <StepRequest
          state={state}
          update={update}
          pending={busy}
          values={b.secretInputs}
          onValueChange={b.setSecretInput}
          savedVariableIds={
            new Set(definition?.document.variables.map((v) => v.id) ?? [])
          }
          onSaveSecrets={b.saveSecrets}
          onTest={() => void b.test(1)}
        />
      );
    case "response":
      return (
        <StepResponse
          state={state}
          update={update}
          pending={busy}
          previewStale={b.fieldsChanged}
          onPickRecords={(path) => void b.test(1, pickRecords(state, path))}
          onRefresh={() => void b.test(1)}
        />
      );
    case "paging":
      return (
        <StepPaging
          state={state}
          update={update}
          pending={busy}
          pagingTest={b.pagingTest}
          onTest={() => void b.test(5)}
        />
      );
    case "review":
      return (
        <StepSchedule
          state={state}
          update={update}
          onGoTo={(target) => void b.goTo(target)}
          stepHref={b.stepHref}
          {...(definition ? { original: definition.document } : {})}
        />
      );
  }
}
