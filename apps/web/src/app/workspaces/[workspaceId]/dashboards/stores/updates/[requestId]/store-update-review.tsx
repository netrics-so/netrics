"use client";

import Link from "next/link";
import { useRef } from "react";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Heading } from "@netrics/ui/components/heading";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Stepper } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { dashboardsHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { versionLine } from "@/lib/store-updates";

import { withChoice } from "./update/decisions";
import { ProgressView, StatusLine } from "./update/progress-view";
import {
  ApplyButton,
  ReviewContent,
  reviewProgress,
  useDecidedText,
} from "./update/review-view";
import {
  UPDATE_STEPS,
  currentUpdateStep,
  updateSteps,
} from "./update/update-steps";
import {
  useStoreUpdate,
  type StoreUpdateReviewProps,
} from "./update/use-store-update";

/**
 * A store-template update (11E), from review to the screens: 1 review the
 * plan and apply it as data drafts, 2 publish the drafts in data settings,
 * 3 create the updated dashboard copy, 4 compare it in Studio, 5 swap it
 * onto the original's screens, with switching back afterwards.
 *
 * One client component for both routes (App and Developer Portfolio), in
 * a WizardFrame without `?step=`: the step is the update's state on the
 * server (stageOf, progressStep), so the Stepper shows progress and its
 * done steps are not links (spec "Page patterns used"). The decisions
 * are unsaved work: the leave guard sits here, above every state the page
 * shows, and the page never writes the URL. After "Apply as drafts" the
 * review turns clean (the plan goes) and the page moves on in place.
 */
export function StoreUpdateReview(props: StoreUpdateReviewProps) {
  const {
    t,
    workspaceId,
    screens,
    dashboardNames,
    canCopy,
    canSwap,
    canPublish,
    install,
    stage,
    update,
    plan,
    planError,
    loadPlan,
    decisions,
    setDecisions,
    notice,
    error,
    pending,
    problem,
    publishFailure,
    announcement,
    focusTarget,
    apply,
    actions,
    confirmation,
    impactConfirmation,
  } = useStoreUpdate(props);
  const common = useT("common");
  // Decided and not applied yet: leaving asks, browser Back included.
  const dirty =
    stage === "review" && plan !== null && Object.keys(decisions).length > 0;
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });
  // One apply at a time: a second click while the first is on its way
  // sends nothing (the button turns busy only after the next render).
  const applying = useRef(false);
  const onApply = () => {
    if (applying.current) return;
    applying.current = true;
    void apply().finally(() => {
      applying.current = false;
    });
  };
  // Stopping asks first (the hook's question); a second press in the
  // same moment asks nothing more.
  const stopping = useRef(false);
  const onStop = () => {
    if (stopping.current) return;
    stopping.current = true;
    actions.close();
    window.setTimeout(() => {
      stopping.current = false;
    });
  };
  const title = t("title", { name: install.name });
  const back = (
    <Button variant="ghost" icon="chevron-left" asChild>
      <Link href={dashboardsHref(workspaceId)}>{t("back")}</Link>
    </Button>
  );

  // "Change apps" (an App Portfolio the role may edit) where changing
  // the apps works: beside the review, and once the update is up to date
  // or finished. While an update is open the scope page says it comes
  // first, so the link is not offered then.
  const changeApps = props.changeAppsHref ? (
    <Button variant="secondary" size="small" asChild>
      <Link href={props.changeAppsHref}>{t("changeApps")}</Link>
    </Button>
  ) : null;

  if (stage === "unavailable" || stage === "upToDate")
    return (
      <Page width="full">
        <PageHeader breadcrumb={back} title={title} />
        {stage === "unavailable" ? (
          <EmptyState
            icon="warning"
            title={t("unavailableTitle")}
            description={t("unavailable")}
          />
        ) : (
          <EmptyState icon="check" title={t("upToDate")} action={changeApps} />
        )}
      </Page>
    );

  const versions = versionLine(install, stage === "review" ? null : update);
  const current = currentUpdateStep(stage, update);
  const stepper = (
    <Stepper
      label={t("stepper.label")}
      compactText={
        current < UPDATE_STEPS.length
          ? t("stepper.compact", {
              current: current + 1,
              total: UPDATE_STEPS.length,
            })
          : t("stepper.finished")
      }
      stateLabels={{
        done: t("stepper.done"),
        upcoming: t("stepper.upcoming"),
      }}
      steps={updateSteps(current, {
        review: t("stepper.review"),
        publish: t("stepper.publish"),
        copy: t("stepper.copy"),
        compare: t("stepper.compare"),
        switch: t("stepper.switch"),
      })}
    />
  );
  const progress = plan ? reviewProgress(plan, decisions) : null;
  const errorBanner = error ? (
    <Banner tone="error" role="alert" title={error} />
  ) : null;

  return (
    <WizardFrame
      title={title}
      description={
        versions.from === versions.to
          ? // The same version, rebuilt for changed apps (#709).
            t("appsChanged", { version: versions.to })
          : t("versions", versions)
      }
      back={back}
      stepper={stepper}
      // The Stepper keeps to the column the step uses, so it reads with
      // the step at every width.
      stepperWidth="column"
      footerStart={
        progress ? (
          <Decided progress={progress} />
        ) : stage === "finished" ? (
          changeApps
        ) : stage === "progress" && update ? (
          // The way out of an open update, where a wizard keeps its
          // cancel: the footer's start. The steps hold their own actions.
          <Button
            variant="ghost"
            loading={pending === "close:"}
            disabled={pending !== null}
            {...(pending !== null && pending !== "close:"
              ? { disabledReason: t("progress.busyReason") }
              : {})}
            onClick={onStop}
          >
            {pending === "close:" ? t("progress.closing") : t("progress.close")}
          </Button>
        ) : null
      }
      footer={
        stage === "review" ? (
          <ApplyButton
            missing={progress?.missing.length ?? 0}
            pending={pending === "apply"}
            onApply={onApply}
            unavailableReason={
              progress
                ? null
                : planError
                  ? t("applyReasonFailed")
                  : t("loading")
            }
          />
        ) : null
      }
    >
      {confirmation.dialog}
      {impactConfirmation.dialog}
      {leaveDialog}
      {stage === "review" ? (
        <div
          ref={focusTarget}
          tabIndex={-1}
          className="flex min-w-0 flex-col gap-6 outline-none"
        >
          <StatusLine announcement={announcement} />
          {install.lastUpdate &&
          install.lastUpdate.dashboards.some(
            (entry) => entry.swappedAt !== null,
          ) ? (
            // The previous update's finished steps never stand in the
            // new review (#783): only its switch back, behind a
            // disclosure above it.
            <Disclosure label={t("previousUpdate")}>
              <ProgressView
                workspaceId={workspaceId}
                update={install.lastUpdate}
                screens={screens}
                dashboardNames={dashboardNames}
                canCopy={canCopy}
                canSwap={canSwap}
                pending={pending}
                problem={problem}
                actions={actions}
                previous
              />
            </Disclosure>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Heading>{t("reviewTitle")}</Heading>
            {changeApps}
          </div>
          {plan ? (
            <ReviewContent
              plan={plan}
              decisions={decisions}
              onDecide={(ref, choice) =>
                setDecisions((current) => withChoice(current, ref, choice))
              }
              pending={pending === "apply"}
              notice={notice}
            />
          ) : planError ? (
            <Banner
              tone="error"
              role="alert"
              title={planError}
              action={
                <Button
                  variant="secondary"
                  size="small"
                  icon="refresh"
                  onClick={() => void loadPlan()}
                >
                  {t("retry")}
                </Button>
              }
            />
          ) : (
            <ReviewLoading text={t("loading")} />
          )}
          {/* Next to "Apply as drafts", where the failure is heard. */}
          {errorBanner}
        </div>
      ) : update ? (
        <div className="flex min-w-0 flex-col gap-6">
          {errorBanner}
          <ProgressView
            focusRef={focusTarget}
            announcement={announcement}
            workspaceId={workspaceId}
            update={update}
            screens={screens}
            dashboardNames={dashboardNames}
            canCopy={canCopy}
            canSwap={canSwap}
            canPublish={canPublish}
            pending={pending}
            problem={problem}
            publishFailure={publishFailure}
            actions={actions}
            closable={stage === "progress"}
          />
        </div>
      ) : null}
    </WizardFrame>
  );
}

/** "2 of 3 decided" at the footer's start, beside Apply. */
function Decided({
  progress,
}: {
  progress: ReturnType<typeof reviewProgress>;
}) {
  return (
    <p className="m-0 text-[13px] leading-5 text-ink-muted tabular-nums">
      {useDecidedText(progress)}
    </p>
  );
}

/** The review while its plan loads: what is loading, and cards to come. */
function ReviewLoading({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true">
      <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
        {text}
      </p>
      <Skeleton className="h-4 w-2/3" />
      {[0, 1].map((card) => (
        <Card key={card}>
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="w-3/4" />
          <Skeleton className="w-1/2" />
        </Card>
      ))}
    </div>
  );
}
