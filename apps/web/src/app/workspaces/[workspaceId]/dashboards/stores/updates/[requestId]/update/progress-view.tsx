import Link from "next/link";
import type { Ref } from "react";

import type { StoreTemplateUpdate } from "@netrics/contracts";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { progressStep } from "@/lib/store-updates";

import {
  DashboardSteps,
  ProblemText,
  type DashboardActions,
  type Problem,
  type PublishFailure,
} from "./dashboard-steps";
import type { Screen } from "./use-store-update";

/** The five steps, with the current one marked. */
export function Steps({ current }: { current: number }) {
  const t = useT("storeUpdate");
  const steps = ["review", "publish", "copy", "compare", "swap"] as const;
  return (
    <ol className="store-update-steps" aria-label={t("steps.label")}>
      {steps.map((step, index) => {
        const number = index + 1;
        const state =
          number < current ? "done" : number === current ? "current" : "todo";
        return (
          <li
            key={step}
            className={`store-update-step store-update-step--${state}`}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="store-update-step-number" aria-hidden="true">
              {state === "done" ? "✓" : number}
            </span>
            <span>
              {t(`steps.${step}`)}
              {state === "done" ? (
                <span className="visually-hidden"> ({t("steps.done")})</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A step that succeeded, announced to the customer. */
export type Announcement =
  "applied" | "published" | "copy" | "swap" | "swapBack" | "close";

/** Always present, so screen readers announce the text once it is filled. */
export function StatusLine({
  announcement,
}: {
  announcement: Announcement | null;
}) {
  const t = useT("storeUpdate");
  return (
    <p className={announcement ? "notice" : "visually-hidden"} role="status">
      {announcement ? t(`done.${announcement}`) : ""}
    </p>
  );
}

/** Steps 2–5 of an applied update, or of a previous one to swap again. */
export function ProgressView({
  workspaceId,
  update,
  screens,
  dashboardNames,
  canCopy,
  canSwap,
  canPublish = false,
  pending,
  problem,
  publishFailure = null,
  actions,
  closable = false,
  previous = false,
  announcement = null,
  focusRef,
  withSteps = true,
}: {
  workspaceId: string;
  update: StoreTemplateUpdate;
  screens: Screen[] | null;
  dashboardNames: Record<string, string>;
  canCopy: boolean;
  canSwap: boolean;
  /** data:publish: "Publish all in order" (#783). */
  canPublish?: boolean;
  pending: string | null;
  problem: Problem | null;
  /** The draft "Publish all in order" stopped at. */
  publishFailure?: PublishFailure | null;
  actions: DashboardActions;
  /** An open update can be stopped. */
  closable?: boolean;
  /** A closed update shown above a new review: its swap only. */
  previous?: boolean;
  /** The step that just succeeded, announced in a status line. */
  announcement?: Announcement | null;
  /** Takes focus after a step succeeds. */
  focusRef?: Ref<HTMLDivElement>;
  /** Its own list of steps; false inside the frame, whose Stepper shows them. */
  withSteps?: boolean;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const current = progressStep(update);
  const unpublished = update.drafts.some((draft) => !draft.published);
  return (
    <div
      className="store-update-progress store-update-focus"
      ref={focusRef}
      tabIndex={-1}
    >
      {previous ? null : <StatusLine announcement={announcement} />}
      {previous || !withSteps ? null : <Steps current={current} />}
      {previous ? null : (
        <section className="card store-update-stage">
          <h2>{t("steps.publish")}</h2>
          {update.drafts.length === 0 ? (
            <p className="muted">{t("progress.noDrafts")}</p>
          ) : (
            <>
              <p className="muted">{t("progress.publishIntro")}</p>
              <ul className="store-update-drafts">
                {update.drafts.map((draft) => (
                  <li key={draft.recordId}>
                    <span className="store-update-kind">
                      {t(`kinds.${draft.kind}`)}
                    </span>{" "}
                    <strong>{draft.name}</strong>{" "}
                    <span
                      className={
                        draft.published
                          ? "store-update-state store-update-state--done"
                          : "store-update-state"
                      }
                    >
                      {draft.published
                        ? t("progress.published")
                        : draft.stale
                          ? t("progress.stale")
                          : t("progress.draft")}
                    </span>{" "}
                    {draft.published ? null : (
                      <Link
                        href={`/workspaces/${workspaceId}/data?${draft.kind}=${encodeURIComponent(draft.recordId)}`}
                      >
                        {t("progress.openDraft")}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {publishFailure ? (
                <p className="error" role="alert">
                  {t("progress.publishFailed", {
                    name: publishFailure.name,
                    error: apiErrorMessage(
                      new ApiError(400, publishFailure.error),
                      locale,
                    ),
                  })}{" "}
                  <Link
                    href={`/workspaces/${workspaceId}/data?${publishFailure.kind}=${encodeURIComponent(publishFailure.recordId)}`}
                  >
                    {t("progress.openDraft")}
                  </Link>
                </p>
              ) : null}
              {unpublished ? (
                <div className="actions">
                  {canPublish && closable ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={actions.publishAll}
                      disabled={pending !== null}
                    >
                      {pending === "publishAll"
                        ? t("progress.publishingAll")
                        : t("progress.publishAll")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={actions.refresh}
                    disabled={pending !== null}
                  >
                    {t("progress.checkAgain")}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>
      )}
      {update.dashboards.length === 0 ? (
        <p className="muted">{t("progress.noDashboards")}</p>
      ) : (
        update.dashboards.map((entry) => (
          <DashboardSteps
            key={entry.key}
            workspaceId={workspaceId}
            entry={entry}
            name={dashboardNames[entry.originalId] ?? ""}
            screens={screens}
            unpublished={unpublished}
            canCopy={canCopy}
            canSwap={canSwap}
            pending={pending}
            problem={problem?.key === entry.key ? problem : null}
            actions={actions}
          />
        ))
      )}
      {problem && problem.key === "" ? <ProblemText problem={problem} /> : null}
      {closable ? (
        <p>
          <button
            type="button"
            className="link-button"
            onClick={actions.close}
            disabled={pending !== null}
          >
            {pending === "close:" ? t("progress.closing") : t("progress.close")}
          </button>
        </p>
      ) : current === 6 && !previous ? (
        <p className="muted">{t("progress.finished")}</p>
      ) : null}
    </div>
  );
}
