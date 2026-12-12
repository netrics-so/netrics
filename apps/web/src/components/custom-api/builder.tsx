"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";
import { Stepper, type StepState } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

// The six step bodies keep their own styles until Tasks 22 and 23.
import "@/app/styles/custom-api.css";
import "@/app/styles/data.css";
import { ShallowLink } from "@/components/data-area/shallow-link";
import {
  BUILDER_STEPS,
  draftDefinitionOf,
  pickRecords,
  reachable,
  stepIssues,
} from "@/lib/custom-api-builder";
import { useT } from "@/lib/i18n/client";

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
 * The step bodies stay the legacy ones until Tasks 22 and 23.
 */
export function CustomApiBuilder(props: BuilderProps) {
  if (!props.canEdit && props.definition)
    return <CustomApiSummary definition={props.definition} />;
  return <Builder {...props} />;
}

function Builder({ banner, ...props }: BuilderProps) {
  const t = useT("customApi");
  const b = useBuilder(props);
  const { state, step, index, stepOptions, definition } = b;
  const withPanel = index >= 2;
  const headingId = useId();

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

  const incomplete = b.issues.length > 0 ? t("nav.completeFirst") : null;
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
          disabled={b.busy || incomplete !== null || b.stale}
          disabledReason={
            b.stale ? t("review.stale") : (incomplete ?? undefined)
          }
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
  const footerStart = (
    <Button variant="ghost" disabled={b.busy} onClick={() => void b.discard()}>
      {b.pending === "discard" ? t("nav.discarding") : t("nav.discard")}
    </Button>
  );

  const baseUrl = testBaseUrl(b);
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
        <h2
          ref={heading}
          id={headingId}
          tabIndex={-1}
          className="m-0 text-lg leading-7 font-semibold text-ink outline-none"
        >
          {t(`steps.${step}`)}
        </h2>
        {banner}
        {b.stale ? (
          <Banner tone="warning" role="alert" title={t("review.stale")} />
        ) : null}
        {/* The legacy step bodies, in their class scope (Tasks 22, 23). */}
        <Card className="custom-api-page min-w-0">
          <StepBody
            b={b}
            workspaceId={props.workspaceId}
            projects={props.projects}
          />
        </Card>
        {/* One banner: a stale version says it all. */}
        {b.error && !b.stale ? (
          <Banner tone="error" role="alert" title={b.error} />
        ) : null}
        <StepChecks b={b} />
      </section>
      {withPanel ? (
        <div className="custom-api-page flex min-w-0 flex-col gap-4">
          {b.challenge ? (
            <ReadOnlyConfirm
              request={draftDefinitionOf(state).stream.request}
              pagination={state.stream.pagination}
              {...(baseUrl ? { baseUrl } : {})}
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
    </>
  );
  // A saved custom API's page names it (its header and tabs above).
  return definition ? (
    <WizardFrame {...frame}>{body}</WizardFrame>
  ) : (
    <WizardFrame
      {...frame}
      title={t("title.new")}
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

/** What keeps the step from being complete, and the hints while editing. */
function StepChecks({ b }: { b: BuilderController }) {
  const t = useT("customApi");
  return (
    <>
      {b.issues.length ? (
        <div className="min-w-0 text-sm leading-5 text-ink-muted">
          <p className="m-0">{t("nav.before")}</p>
          <ul className="m-0 mt-1 list-disc ps-5">
            {b.issues.map((key) => (
              <li key={key}>{t(key as "issues.nameRequired")}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {b.hints.length ? (
        <ul className="m-0 list-disc ps-5 text-sm leading-5 text-ink-muted">
          {b.hints.map((key) => (
            <li key={key}>
              {t(key.replace("issues.", "hints.") as "hints.secretMissing")}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** The current step's body, unchanged (Tasks 22 and 23 rebuild them). */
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
          {...(definition ? { original: definition.document } : {})}
        />
      );
  }
}
