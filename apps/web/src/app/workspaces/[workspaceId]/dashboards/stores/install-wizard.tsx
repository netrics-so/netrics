"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import type { StoreTemplateOptions } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { useInstallWizard } from "@/components/build/use-install-wizard";
import { appPortfolioHref, templatesHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";
import { deliberate, noRepeat } from "@/lib/press-gate";

import {
  STORE_INSTALL_STEPS,
  resolveStoreStep,
  storeStepHref,
  type StoreInstallStep,
} from "./install-steps";
import { DoneStep } from "./steps/done-step";
import { PRODUCTS_FIELD, ProductsStep } from "./steps/products-step";
import { missingTarget, ReviewStep } from "./steps/review-step";
import { APP_FIELD, ScopeStep } from "./steps/scope-step";
import { SOURCES_FIELD, SourcesStep } from "./steps/sources-step";
import { useStoreInstall } from "./use-store-install";

export type InstallWizardProps = {
  workspaceId: string;
  /** The store sources the page read; null: the read failed. */
  options: StoreTemplateOptions | null;
  /** `?connection=`, as the page was loaded. */
  preselectedConnectionId: string | null;
  /** The member's active project (#573). */
  projectId: string | null;
  /** The role may add a source (Add source on the first step). */
  canAddSource: boolean;
  /** The role may finish a source's setup ("Finish setting up"). */
  canFixSources: boolean;
};

/** Where an error's field is, by the field the server named. */
const FIELD_IDS = {
  sources: SOURCES_FIELD,
  scope: APP_FIELD,
  products: PRODUCTS_FIELD,
} as const;

/*
 * Install the App Portfolio (stage 3, plan Task 22; spec "Templates"): a
 * WizardFrame with a Stepper and `?step=` (Sources, Scope, Products,
 * Review, Done), its back link to Templates.
 *
 * This component holds the wizard's work (useStoreInstall) and its leave
 * guard, and stays mounted across every step: steps change the URL in
 * place (pushPageState, ShallowLink), so Back between steps keeps every
 * choice and never asks, and Back or a link out of the wizard asks while
 * anything was changed. The step shown is resolved from the URL and what
 * is filled in (resolveStoreStep): never ahead of it, and Done once the
 * dashboard exists, so the install is never offered twice. The shell
 * (URL, guard, finished flow, gate, focus, Stepper) is the one both
 * template wizards share: components/build/use-install-wizard.
 *
 * Errors: Continue on Scope without an app says so at the app picker; an
 * error the server ties to a choice opens its step and focuses its
 * field; any other failure is said on the review, every choice kept.
 * Installing ends on Done in place: no navigation to wait for.
 */
export function InstallWizard({
  workspaceId,
  options,
  preselectedConnectionId,
  projectId,
  canAddSource,
  canFixSources,
}: InstallWizardProps) {
  const t = useT("storeInstall");
  const params = useSearchParams();
  const install = useStoreInstall({
    workspaceId,
    options,
    preselectedConnectionId,
    projectId,
  });
  const base = appPortfolioHref(workspaceId);
  const connection = params.get("connection");
  const requested = params.get("step") ?? undefined;
  const installed = install.result !== null;
  const step = resolveStoreStep(requested, {
    sources: install.sources,
    scopeChosen: install.scopeChosen,
    installed,
  });
  const index = STORE_INSTALL_STEPS.indexOf(step);
  const href = (target: StoreInstallStep) =>
    storeStepHref(base, target, connection);
  const fieldError = install.fieldError;
  const wizard = useInstallWizard({
    steps: STORE_INSTALL_STEPS,
    step,
    requested,
    href,
    checked: install.checked,
    known: installed || install.optionsState === "ready",
    installed,
    dirty: install.dirty,
    focusTarget: fieldError
      ? {
          step: fieldError.step,
          id: FIELD_IDS[fieldError.field],
          error: fieldError,
        }
      : null,
    install: install.install,
    startOver: () => {
      install.startOver();
      setReviewSeen(false);
    },
    leaveTo: templatesHref(workspaceId),
    labels: {
      steps: {
        sources: t("stepper.steps.sources"),
        scope: t("stepper.steps.scope"),
        products: t("stepper.steps.products"),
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

  // Once the review named what is missing, Products says it at each field.
  const [reviewSeen, setReviewSeen] = useState(false);
  useEffect(() => {
    if (step === "review") setReviewSeen(true);
  }, [step]);

  // Continue on Scope without its app: said at the picker until changed.
  const [appMissing, setAppMissing] = useState(false);
  useEffect(() => {
    if (install.scopeComplete) setAppMissing(false);
  }, [install.scopeComplete]);

  const busy = install.submitting;
  // Keyed footer buttons keep each its own node (React unwraps the
  // footer's fragment); every press is checked (deliberate, noRepeat), so
  // a double click or a held Enter never acts on the next step's button.
  const backButton =
    index > 0 && step !== "done" ? (
      <Button
        key="back"
        variant="secondary"
        icon="chevron-left"
        disabled={busy}
        onKeyDown={noRepeat}
        onClick={(event) => {
          if (deliberate(event)) go(STORE_INSTALL_STEPS[index - 1]!);
        }}
      >
        {t("footer.back")}
      </Button>
    ) : null;
  const noSources =
    install.options !== null && install.options.connections.length === 0;
  const footer =
    step === "sources" ? (
      noSources || install.options === null ? null : (
        <Button
          key="continue"
          icon="chevron-right"
          disabled={install.chosen.length === 0}
          {...(install.chosen.length === 0
            ? {
                disabledReason: install.options.connections.some(
                  (entry) => !entry.setupPending,
                )
                  ? t("sources.none")
                  : t("sources.noneReady"),
              }
            : {})}
          onKeyDown={noRepeat}
          onClick={(event) => {
            if (!deliberate(event)) return;
            // Confirmed before the URL moves on, so the next step never
            // renders on choices that do not reach it yet.
            if (flushSync(() => install.confirmSources())) go("scope");
          }}
        >
          {t("footer.continue")}
        </Button>
      )
    ) : step === "scope" ? (
      <>
        {backButton}
        <Button
          key="continue"
          icon="chevron-right"
          onKeyDown={noRepeat}
          onClick={(event) => {
            if (!deliberate(event)) return;
            if (flushSync(() => install.confirmScope())) go("products");
            else {
              setAppMissing(true);
              focusOn("scope", APP_FIELD);
            }
          }}
        >
          {t("footer.continue")}
        </Button>
      </>
    ) : step === "products" ? (
      <>
        {backButton}
        <Button
          key="continue"
          icon="chevron-right"
          {...gate.buttonProps}
          onClick={(event) => {
            if (gate.accept(event)) go("review");
          }}
        >
          {t("footer.continue")}
        </Button>
      </>
    ) : step === "review" ? (
      <>
        {backButton}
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
          onClick={(event) => wizard.create(event, install.missing.length > 0)}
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
      data-testid="store-install"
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
      ) : step === "scope" ? (
        <ScopeStep
          install={install}
          appError={
            install.fieldError?.field === "scope"
              ? install.fieldError.message
              : appMissing
                ? t("scope.appMissing")
                : null
          }
        />
      ) : step === "products" ? (
        <ProductsStep
          install={install}
          showMissing={reviewSeen}
          error={
            install.fieldError?.field === "products"
              ? install.fieldError.message
              : null
          }
        />
      ) : step === "review" ? (
        <ReviewStep
          workspaceId={workspaceId}
          install={install}
          onNewSetup={wizard.installAnother}
          onReveal={(target) => {
            const item = install.missing.find(
              (entry) => missingTarget(entry) === target,
            );
            if (item) focusOn(item.step, target);
          }}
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
