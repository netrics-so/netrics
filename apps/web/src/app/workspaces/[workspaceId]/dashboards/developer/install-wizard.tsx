"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { flushSync } from "react-dom";

import type { DeveloperTemplateOptions } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { useInstallWizard } from "@/components/build/use-install-wizard";
import { developerPortfolioHref, templatesHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";
import { deliberate, noRepeat } from "@/lib/press-gate";

import { DoneStep } from "./steps/done-step";
import { ReviewStep } from "./steps/review-step";
import { SourcesStep, SOURCES_FIELD } from "./steps/sources-step";
import {
  DEVELOPER_INSTALL_STEPS,
  developerStepHref,
  resolveDeveloperStep,
  useDeveloperInstall,
  type DeveloperInstallStep,
} from "./use-developer-install";

export { NAME_FIELD, SOURCES_FIELD } from "./steps/sources-step";

export type DeveloperInstallWizardProps = {
  workspaceId: string;
  /** The sources the page read; null: the read failed (read again here). */
  options: DeveloperTemplateOptions | null;
  /** The member's active project (#573). */
  projectId: string | null;
  /** The role may add a source (Add source on the first step). */
  canAddSource: boolean;
  /** The role may finish a source's setup ("Finish setting up"). */
  canFixSources: boolean;
};

/*
 * Install the Developer Portfolio (stage 3, plan Task 23; spec
 * "Templates"): a WizardFrame with a Stepper and `?step=` (Sources,
 * Review, Done), its back link to Templates. The shell (URL, guard,
 * finished flow, gate, focus, Stepper) is the one both template wizards
 * share (components/build/use-install-wizard); the steps are in steps/.
 *
 * This component holds the wizard's work (useDeveloperInstall) and its
 * leave guard, and stays mounted across every step: steps change the URL
 * in place (pushPageState, ShallowLink), so Back between steps keeps every
 * choice and never asks, and Back or a link out of the wizard asks while
 * anything was changed. The step shown is resolved from the URL and what
 * is filled in (resolveDeveloperStep): never ahead of it, and Done once
 * the dashboard exists. The URL is corrected to the step shown on arrival
 * and whenever it changes, never on other renders, and not before the
 * session's install was looked for.
 *
 * After the install, one Back from Done leaves the wizard past its steps
 * (useFinishedPageStates). A fresh mount (a reload, Back from the new
 * dashboard) finds the session's install, checked with the server, and
 * shows Done. The action of a step that just appeared (Continue to
 * Review, Create) takes a pointer press only once the step has been on
 * screen a moment (usePressGate), as in the App Portfolio's wizard.
 */
export function DeveloperInstallWizard({
  workspaceId,
  options,
  projectId,
  canAddSource,
  canFixSources,
}: DeveloperInstallWizardProps) {
  const t = useT("developerInstall");
  const params = useSearchParams();
  const install = useDeveloperInstall({ workspaceId, options, projectId });
  const base = developerPortfolioHref(workspaceId);
  const requested = params.get("step") ?? undefined;
  const installed = install.result !== null;
  const step = resolveDeveloperStep(requested, {
    sources: install.sources,
    installed,
  });
  const href = (target: DeveloperInstallStep) =>
    developerStepHref(base, target);
  const wizard = useInstallWizard({
    steps: DEVELOPER_INSTALL_STEPS,
    step,
    requested,
    href,
    checked: install.checked,
    known: installed || install.optionsState === "ready",
    installed,
    dirty: install.dirty,
    // A source the server refused: to Sources, at the group.
    focusTarget: install.fieldError
      ? { step: "sources", id: SOURCES_FIELD, error: install.fieldError }
      : null,
    install: install.install,
    startOver: install.startOver,
    leaveTo: templatesHref(workspaceId),
    labels: {
      steps: {
        sources: t("stepper.steps.sources"),
        review: t("stepper.steps.review"),
        done: t("stepper.steps.done"),
      },
      label: t("stepper.label"),
      compact: (current, total) => t("stepper.compact", { current, total }),
      completed: t("stepper.completed"),
      upcoming: t("stepper.upcoming"),
    },
  });
  const { go, focusOn, gate } = wizard;

  const busy = install.submitting;
  const noSources =
    install.options !== null && install.options.connections.length === 0;
  const continueBlocked =
    install.chosen.size === 0
      ? install.options?.connections.some((entry) => !entry.setupPending)
        ? t("sources.none")
        : t("sources.noneReady")
      : install.limitError;
  // Keyed footer buttons keep each its own node; every press is checked
  // (the gate, or deliberate and noRepeat for Back).
  const footer =
    step === "sources" ? (
      noSources || install.options === null ? null : (
        <Button
          key="continue"
          icon="chevron-right"
          disabled={continueBlocked !== null}
          {...(continueBlocked ? { disabledReason: continueBlocked } : {})}
          {...gate.buttonProps}
          onClick={(event) => {
            if (!gate.accept(event)) return;
            // Confirmed before the URL moves on, so Review never renders
            // on choices that do not reach it yet.
            if (flushSync(() => install.confirmSources())) go("review");
          }}
        >
          {t("footer.continue")}
        </Button>
      )
    ) : step === "review" ? (
      <>
        <Button
          key="back"
          variant="secondary"
          icon="chevron-left"
          disabled={busy}
          onKeyDown={noRepeat}
          onClick={(event) => {
            if (deliberate(event)) go("sources");
          }}
        >
          {t("footer.back")}
        </Button>
        <Button
          key="create"
          icon="check"
          loading={busy}
          disabled={install.missing.length > 0}
          {...(install.missing.length
            ? {
                disabledReason: t("review.blocked", {
                  count: install.missing.length,
                }),
              }
            : {})}
          {...gate.buttonProps}
          onClick={(event) =>
            wizard.create(
              event,
              install.missing.length > 0 || install.submitting,
            )
          }
        >
          {busy ? t("footer.creating") : t("footer.create")}
        </Button>
      </>
    ) : null;

  return (
    <WizardFrame
      title={t("title")}
      description={t("description")}
      back={
        <Button variant="ghost" icon="chevron-left" asChild>
          <Link href={templatesHref(workspaceId)}>{t("back")}</Link>
        </Button>
      }
      // Until the session's install was looked for (a moment after
      // hydration): the frame without a step, so neither the screen nor
      // the URL shows a step that is not the one to show.
      stepper={wizard.stepper}
      step={step}
      footer={install.checked ? footer : null}
      data-testid="developer-install"
      {...(install.checked ? { "data-step": step } : {})}
    >
      {wizard.leaveDialog}
      {!install.checked ? (
        wizard.pending
      ) : step === "sources" ? (
        <SourcesStep
          install={install}
          workspaceId={workspaceId}
          canAddSource={canAddSource}
          canFixSources={canFixSources}
        />
      ) : step === "review" ? (
        <ReviewStep
          workspaceId={workspaceId}
          install={install}
          onNewSetup={wizard.installAnother}
          onReveal={(target) => focusOn("sources", target)}
        />
      ) : install.result ? (
        <DoneStep
          workspaceId={workspaceId}
          result={install.result}
          onInstallAnother={wizard.installAnother}
        />
      ) : null}
    </WizardFrame>
  );
}
