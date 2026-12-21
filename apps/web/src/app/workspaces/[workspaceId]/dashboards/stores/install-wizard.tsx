"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { flushSync } from "react-dom";

import type { StoreTemplateOptions } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Stepper, type StepperStep } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { ShallowLink } from "@/components/page/shallow-link";
import { appPortfolioHref, templatesHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";
import { usePressGate } from "@/lib/press-gate";
import {
  pushPageState,
  replacePageState,
  useFinishedPageStates,
  useLeaveGuard,
} from "@/lib/leave-guard";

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

/**
 * A footer press that is the person's own decision on this step: not the
 * second click of a double click (`detail` > 1), which the browser hit-
 * tests anew after the step changed, so it lands on the next step's
 * button.
 */
function deliberate(event: MouseEvent<HTMLButtonElement>): boolean {
  return event.detail <= 1;
}
/** A held Enter repeats: only its first press acts. */
function noRepeat(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.repeat && (event.key === "Enter" || event.key === " "))
    event.preventDefault();
}

/** A step's control to focus once that step shows. */
type PendingFocus = { step: StoreInstallStep; id: string };

/** Focuses `id`, or the first control inside it (a group of boxes). */
function focusControl(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const control = element.matches("input, button, a[href], [tabindex]")
    ? element
    : (element.querySelector<HTMLElement>(
        'input:not([type="hidden"]), button, a[href], [tabindex="0"]',
      ) ?? element);
  control.focus({ preventScroll: true });
  control.scrollIntoView?.({ block: "center" });
}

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
 * dashboard exists, so the install is never offered twice.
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
  const common = useT("common");
  const router = useRouter();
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
  const step = resolveStoreStep(requested, {
    sources: install.sources,
    scopeChosen: install.scopeChosen,
    installed: install.result !== null,
  });
  const index = STORE_INSTALL_STEPS.indexOf(step);
  const href = (target: StoreInstallStep) =>
    storeStepHref(base, target, connection);
  /** To a step: one history entry, none for the step already shown. */
  const go = (target: StoreInstallStep) => {
    const next = href(target);
    if (next !== window.location.pathname + window.location.search)
      pushPageState(next);
  };

  // Changed and not installed: leaving asks, browser Back included.
  const leaveDialog = useLeaveGuard(install.dirty, common("leaveUnsaved"), {
    history: true,
    // Leave at a Back with nothing of the app below (a new tab): to
    // Templates, not nowhere.
    onLeaveInPlace: () => router.push(templatesHref(workspaceId)),
  });

  // A `?step=` the choices do not reach (a reload, a link typed by hand,
  // Back or Forward to a step the choices no longer reach) is written as
  // the step shown, whenever the URL changes to one, once the sources are
  // known. Not once installed: every step shows Done then.
  // Not before the session's install was looked for: a reload on Done
  // or Back from its dashboard must not be written as another step.
  const known = install.optionsState === "ready" && install.checked;
  const installed = install.result !== null;
  useEffect(() => {
    if (!known || installed) return;
    if (requested !== undefined && requested !== step)
      replacePageState(href(step));
    // href follows base and connection, which the URL holds.
  }, [known, installed, requested, step]);

  // Installed: Done for what it made on every step, and one Back from it
  // leaves the wizard, past its steps (lib/leave-guard).
  useFinishedPageStates(step === "done" && installed);

  // The action of a step that just appeared ("Create dashboard", and the
  // Continue that leads to Review) takes a pointer press only once the
  // step has been on screen for a moment (usePressGate): a double click,
  // a slow second click or a double tap that began on the step before
  // never installs. Keyboard presses count at once.
  const gate = usePressGate(step);

  // The focus after a step change goes to the title (WizardFrame), unless
  // a field is waiting for it: this effect runs after the frame's.
  const [pendingFocus, setPendingFocus] = useState<PendingFocus | null>(null);
  useEffect(() => {
    if (!pendingFocus || pendingFocus.step !== step) return;
    focusControl(pendingFocus.id);
    setPendingFocus(null);
  }, [pendingFocus, step]);
  const focusOn = (target: StoreInstallStep, id: string) => {
    setPendingFocus({ step: target, id });
    if (target !== step) go(target);
  };

  // An error the server tied to a choice: to its step, at its field.
  const fieldError = install.fieldError;
  const shownError = useRef(fieldError);
  useEffect(() => {
    if (!fieldError || shownError.current === fieldError) return;
    shownError.current = fieldError;
    focusOn(fieldError.step, FIELD_IDS[fieldError.field]);
    // focusOn reads the step of this render.
  }, [fieldError]);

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

  const stepLabels = {
    sources: t("stepper.steps.sources"),
    scope: t("stepper.steps.scope"),
    products: t("stepper.steps.products"),
    review: t("stepper.steps.review"),
    done: t("stepper.steps.done"),
  };
  const steps: StepperStep[] = STORE_INSTALL_STEPS.map((id, at) => {
    const state = at < index ? "done" : at === index ? "current" : "upcoming";
    // A done step is a link back while the choices can change.
    const link = state === "done" && install.result === null;
    return {
      id,
      label: stepLabels[id],
      state,
      ...(link ? { render: <ShallowLink href={href(id)} /> } : {}),
    };
  });
  const stepper = (
    <Stepper
      label={t("stepper.label")}
      compactText={t("stepper.compact", {
        current: index + 1,
        total: STORE_INSTALL_STEPS.length,
      })}
      stateLabels={{
        done: t("stepper.completed"),
        upcoming: t("stepper.upcoming"),
      }}
      steps={steps}
    />
  );

  // One install at a time (the hook sends once; a second press waits for
  // the same answer), and one move to Done for it.
  const toDone = useRef(false);
  const create = async (event: MouseEvent<HTMLButtonElement>) => {
    if (!gate.accept(event) || install.missing.length) return;
    if ((await install.install()) && !toDone.current) {
      toDone.current = true;
      go("done");
    }
  };
  /** "Install another": forget the made one, a new wizard from Sources. */
  const startOver = () => {
    install.startOver();
    toDone.current = false;
    setReviewSeen(false);
    go("sources");
  };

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
          onPointerDown={gate.onPointerDown}
          onKeyDown={gate.onKeyDown}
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
          onPointerDown={gate.onPointerDown}
          onKeyDown={gate.onKeyDown}
          onClick={(event) => void create(event)}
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
      stepper={install.checked ? stepper : null}
      step={step}
      footer={install.checked ? footer : null}
      data-testid="store-install"
      {...(install.checked ? { "data-step": step } : {})}
    >
      {leaveDialog}
      {!install.checked ? (
        <div className="flex min-w-0 flex-col gap-4" aria-busy="true">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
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
          install={install}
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
          onInstallAnother={startOver}
        />
      ) : null}
    </WizardFrame>
  );
}
