import Link from "next/link";
import { useEffect, useRef, type Ref } from "react";

import type { StoreTemplateUpdate } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { dashboardsHref, dataRecordHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify, type NoticeHandle } from "@/lib/notify/notify-provider";
import { progressStep, swapState } from "@/lib/store-updates";

import {
  DashboardSteps,
  ProblemText,
  type DashboardActions,
  type Problem,
  type PublishFailure,
} from "./dashboard-steps";
import { dashboardStepStates } from "./update-steps";
import type { Screen } from "./use-store-update";

/** A step that succeeded, announced to the customer. */
export type Announcement =
  "applied" | "published" | "copy" | "swap" | "swapBack" | "close";

/**
 * Says a step that succeeded once, as a notice (the shell shows it and
 * reads it out): every success of the update is a notice. Renders
 * nothing; the page renders one at a time (the review's, or the steps').
 * Said once per announcement: React's development re-run of effects and
 * a re-render with the same one say nothing again, and the hook clears
 * the announcement before each step, so the same step twice is said
 * twice. A step that follows at once (the copy made right after Apply or
 * Publish all) takes the earlier notice's place instead of queueing
 * behind it: what is said is where the update stands now.
 */
export function StatusLine({
  announcement,
}: {
  announcement: Announcement | null;
}) {
  const t = useT("storeUpdate");
  const notify = useNotify();
  const said = useRef<Announcement | null>(null);
  const shown = useRef<NoticeHandle | undefined>(undefined);
  useEffect(() => {
    if (announcement === said.current) return;
    said.current = announcement;
    if (!announcement) return;
    shown.current?.dismiss();
    shown.current = notify({
      kind: "success",
      title: t(`done.${announcement}`),
    });
  }, [announcement]);
  return null;
}

/**
 * One request at a time from these steps: a second press while the first
 * is on its way sends nothing (the buttons turn busy only after the next
 * render, so two presses in one task would both pass). Released after
 * the task; by then the request's pending state disables the buttons.
 */
function useOnce() {
  const running = useRef(false);
  return (run: () => void) => () => {
    if (running.current) return;
    running.current = true;
    run();
    window.setTimeout(() => {
      running.current = false;
    });
  };
}

/**
 * Steps 2–5 of an applied update, or of a previous one to switch again:
 * Publish (the drafts in order), then per dashboard of the update one
 * Card with its copy, comparison and screens. A finished update leads
 * with its done state.
 */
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
  /** A closed update shown above a new review: its screens only. */
  previous?: boolean;
  /** The step that just succeeded, said as a notice. */
  announcement?: Announcement | null;
  /** Takes focus after a step succeeds. */
  focusRef?: Ref<HTMLDivElement>;
}) {
  const t = useT("storeUpdate");
  const once = useOnce();
  const current = progressStep(update);
  const unpublished = update.drafts.some((draft) => !draft.published);
  const finished = current === 6 && !previous;
  return (
    <div
      className="flex min-w-0 flex-col gap-6 outline-none"
      ref={focusRef}
      tabIndex={-1}
      {...(previous ? {} : { role: "region", "aria-label": t("steps.label") })}
    >
      {previous ? null : <StatusLine announcement={announcement} />}
      {finished ? (
        <Card
          headingLevel={2}
          title={t("progress.doneTitle")}
          // Finished means every dashboard is switched (progressStep 6;
          // the server closes the update with the last switch), so the
          // screens show the updated dashboards.
          description={t("progress.doneOnScreens")}
          actions={
            <Button variant="secondary" size="small" asChild>
              <Link href={dashboardsHref(workspaceId)}>
                {t("progress.closeUpdate")}
              </Link>
            </Button>
          }
        />
      ) : null}
      {previous ? null : (
        <PublishStep
          workspaceId={workspaceId}
          update={update}
          unpublished={unpublished}
          canPublish={canPublish && closable}
          pending={pending}
          publishFailure={publishFailure}
          onPublishAll={once(actions.publishAll)}
          onRefresh={once(actions.refresh)}
        />
      )}
      {update.dashboards.length === 0 ? (
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          {t("progress.noDashboards")}
        </p>
      ) : (
        update.dashboards.map((entry) => (
          <DashboardSteps
            key={entry.key}
            workspaceId={workspaceId}
            entry={entry}
            // The name of the one in use: once switched, the copy has
            // it and the archived original's name carries the date.
            name={
              dashboardNames[
                swapState(entry) === "swapped" && entry.copyId
                  ? entry.copyId
                  : entry.originalId
              ] ??
              dashboardNames[entry.originalId] ??
              ""
            }
            screens={screens}
            canCopy={canCopy}
            canSwap={canSwap}
            pending={pending}
            problem={problem?.key === entry.key ? problem : null}
            actions={actions}
            steps={dashboardStepStates(update, entry)}
            once={once}
          />
        ))
      )}
      {problem && problem.key === "" ? <ProblemText problem={problem} /> : null}
    </div>
  );
}

type Draft = StoreTemplateUpdate["drafts"][number];

/**
 * Step 2: the drafts in publishing order, each a link to its editor in
 * data settings, "Publish all in order" behind the impact question, and
 * where a run stopped: the draft's error under its row, and above the
 * table what is published and what is not.
 */
function PublishStep({
  workspaceId,
  update,
  unpublished,
  canPublish,
  pending,
  publishFailure,
  onPublishAll,
  onRefresh,
}: {
  workspaceId: string;
  update: StoreTemplateUpdate;
  unpublished: boolean;
  canPublish: boolean;
  pending: string | null;
  publishFailure: PublishFailure | null;
  onPublishAll: () => void;
  onRefresh: () => void;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const busy = pending !== null;
  const draftHref = (draft: Pick<Draft, "kind" | "recordId">) =>
    dataRecordHref(workspaceId, draft.kind, draft.recordId);
  const failedError = publishFailure
    ? apiErrorMessage(new ApiError(400, publishFailure.error), locale)
    : null;
  const columns: DataTableColumn<Draft>[] = [
    {
      id: "item",
      label: t("progress.columns.item"),
      role: "primary",
      width: "fill",
      cell: (draft) => draft.name,
    },
    {
      id: "kind",
      label: t("progress.columns.kind"),
      priority: "low",
      cell: (draft) => t(`kinds.${draft.kind}`),
    },
    {
      id: "state",
      label: t("progress.columns.state"),
      role: "status",
      cell: (draft) =>
        draft.published ? (
          <StatusChip tone="ok">{t("progress.published")}</StatusChip>
        ) : draft.stale ? (
          <StatusChip tone="warning">{t("progress.stale")}</StatusChip>
        ) : (
          <StatusChip
            tone={publishFailure?.key === draft.key ? "error" : "neutral"}
          >
            {t("progress.draft")}
          </StatusChip>
        ),
    },
  ];
  const footer =
    update.drafts.length > 0 && unpublished ? (
      <>
        <Button
          variant="secondary"
          icon="refresh"
          loading={pending === "refresh:"}
          disabled={busy}
          {...(busy && pending !== "refresh:"
            ? { disabledReason: t("progress.busyReason") }
            : {})}
          onClick={onRefresh}
        >
          {t("progress.checkAgain")}
        </Button>
        {canPublish ? (
          <Button
            variant="primary"
            loading={pending === "publishAll"}
            disabled={busy}
            {...(busy && pending !== "publishAll"
              ? { disabledReason: t("progress.busyReason") }
              : {})}
            onClick={onPublishAll}
          >
            {pending === "publishAll"
              ? t("progress.publishingAll")
              : t("progress.publishAll")}
          </Button>
        ) : null}
      </>
    ) : null;
  return (
    <Card
      headingLevel={2}
      title={t("steps.publish")}
      description={
        update.drafts.length === 0
          ? t("progress.noDrafts")
          : unpublished
            ? t("progress.publishIntro")
            : t("progress.publishedAll")
      }
      actions={
        update.drafts.length > 0 && !unpublished ? (
          <StatusChip tone="ok">{t("progress.stepDone")}</StatusChip>
        ) : null
      }
      footer={footer}
    >
      {publishFailure ? (
        <StopBanner
          workspaceId={workspaceId}
          update={update}
          publishFailure={publishFailure}
        />
      ) : null}
      {update.drafts.length > 0 ? (
        <DataTable
          label={t("progress.draftsLabel")}
          columns={columns}
          rows={update.drafts}
          rowKey={(draft) => draft.key}
          rowLink={(draft, content) => (
            <Link href={draftHref(draft)}>{content}</Link>
          )}
          rowDetail={(draft) =>
            publishFailure?.key === draft.key
              ? failedError
              : !draft.published && draft.stale
                ? t("progress.staleDetail")
                : null
          }
          locale={locale}
          empty={null}
        />
      ) : null}
    </Card>
  );
}

/**
 * Where "Publish all in order" stopped: the draft, how many drafts above
 * it it published (the run goes in order, so a draft published by hand
 * further down is not counted), and the one next step its error asks
 * for: Publish all again for a draft edited since the question (as the
 * row's error says), else fix it in data settings.
 */
function StopBanner({
  workspaceId,
  update,
  publishFailure,
}: {
  workspaceId: string;
  update: StoreTemplateUpdate;
  publishFailure: PublishFailure;
}) {
  const t = useT("storeUpdate");
  const at = update.drafts.findIndex(
    (draft) => draft.key === publishFailure.key,
  );
  const before = (at < 0 ? [] : update.drafts.slice(0, at)).filter(
    (draft) => draft.published,
  ).length;
  const again = publishFailure.error === "store_update_draft_changed";
  return (
    <Banner
      tone="error"
      role="alert"
      title={t("progress.publishFailed", { name: publishFailure.name })}
      action={
        again ? null : (
          <Button variant="secondary" size="small" asChild>
            <Link
              href={dataRecordHref(
                workspaceId,
                publishFailure.kind,
                publishFailure.recordId,
              )}
            >
              {t("progress.openDraft")}
            </Link>
          </Button>
        )
      }
    >
      {t("progress.publishDone", { count: before })}{" "}
      {again ? t("progress.publishAgain") : t("progress.publishFix")}
    </Banner>
  );
}
