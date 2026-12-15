"use client";

import { versionLine } from "@/lib/store-updates";

import { withChoice } from "./update/decisions";
import { ProgressView, StatusLine, Steps } from "./update/progress-view";
import { ReviewView } from "./update/review-view";
import {
  useStoreUpdate,
  type StoreUpdateReviewProps,
} from "./update/use-store-update";

// What the tests, the install form and the route pages import from here.
export {
  DashboardSteps,
  confirmSwap,
  swapConfirmation,
} from "./update/dashboard-steps";
export { ProgressView, ReviewView, Steps, withChoice };

/**
 * A store-template update (11E), from review to the screens: 1 review the
 * plan and apply it as data drafts, 2 publish the drafts in data settings,
 * 3 create the updated dashboard copy, 4 compare it in Studio, 5 swap it
 * onto the original's screens, with switching back afterwards.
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
  if (stage === "unavailable")
    return <p className="notice">{t("unavailable")}</p>;
  if (stage === "upToDate") return <p className="notice">{t("upToDate")}</p>;
  const versions = versionLine(install, stage === "review" ? null : update);
  return (
    <div className="store-update">
      {confirmation.dialog}
      {impactConfirmation.dialog}
      <p className="store-update-versions muted">
        {versions.from === versions.to
          ? // The same version, rebuilt for changed apps (#709).
            t("appsChanged", { version: versions.to })
          : t("versions", versions)}
      </p>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {stage === "review" ? (
        <div ref={focusTarget} tabIndex={-1} className="store-update-focus">
          <StatusLine announcement={announcement} />
          <Steps current={1} />
          {plan ? (
            <ReviewView
              plan={plan}
              decisions={decisions}
              onDecide={(ref, choice) =>
                setDecisions((current) => withChoice(current, ref, choice))
              }
              onApply={() => void apply()}
              pending={pending === "apply"}
              notice={notice}
              error={null}
            />
          ) : planError ? (
            <div className="error" role="alert">
              <p>{planError}</p>
              <button type="button" onClick={() => void loadPlan()}>
                {t("retry")}
              </button>
            </div>
          ) : (
            <p className="muted">{t("loading")}</p>
          )}
          {install.lastUpdate &&
          install.lastUpdate.dashboards.some(
            (entry) => entry.swappedAt !== null,
          ) ? (
            // The previous update's finished steps never stand above the
            // new review (#783): only its switch back, behind a disclosure.
            <details className="store-update-previous">
              <summary>{t("previousUpdate")}</summary>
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
            </details>
          ) : null}
        </div>
      ) : update ? (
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
      ) : null}
    </div>
  );
}
