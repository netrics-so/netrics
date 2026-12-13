"use client";

import { useMemo } from "react";

import type { SyncRun } from "@netrics/contracts";
import {
  chipLeastWidth,
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Spinner } from "@netrics/ui/components/spinner";

import { PageLink } from "@/components/data-area/page-link";
import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/data-area/relative-time";
import {
  errorContent,
  SyncRunResultChip,
  useDuration,
  useErrorParts,
} from "@/components/data-area/sync-run-parts";
import { useUrlState } from "@/components/data-area/use-url-state";
import { useLocale, useT } from "@/lib/i18n/client";

import { connectionRunsHref } from "./runs-page";

/**
 * The Sync tab's run history (spec "Detail page": the full run history,
 * paged; plan Task 14): every run of this source, newest first, 25 to a
 * page on the server (`?tab=sync&page=N`), with the Sync health table's
 * columns but the source and the error: Started (as wide as its
 * times), Result, Mode, Duration and Rows written (not for a custom API,
 * which writes no observations), and a failed run's whole error as a
 * line under its row at every width (rowDetail; never cut, never only a
 * tooltip, nothing measured after load). Where the table is narrow,
 * Mode, Duration and Rows give way first, to the row's line. Pages are
 * links followed in the tab's transition, the current page staying,
 * with a spinner, until the next is there.
 */
export function ConnectionRunsTable({
  basePath,
  runs,
  page,
  total,
  pageSize,
  rowCounts,
  emptyText,
}: {
  /** The connection page's path (Overview's URL). */
  basePath: string;
  runs: SyncRun[];
  /** From 1, the page shown. */
  page: number;
  /** All runs of the source. */
  total: number;
  pageSize: number;
  /** Whether the runs write observations (not a custom API's). */
  rowCounts: boolean;
  /** Why there is no run yet. */
  emptyText: string;
}) {
  const t = useT("sources.syncHealth");
  const runsText = useT("sources.connectionPage.sync");
  const locale = useLocale();
  const duration = useDuration();
  const errorParts = useErrorParts();
  const url = useUrlState();
  const columns = useMemo((): DataTableColumn<SyncRun>[] => {
    const number = new Intl.NumberFormat(locale);
    const all: (DataTableColumn<SyncRun> | null)[] = [
      {
        id: "started",
        header: t("columns.started"),
        role: "primary",
        priority: "always",
        // As wide as its times: the room goes to the error line.
        width: "content",
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        cell: (run) => <RelativeTime value={run.startedAt} locale={locale} />,
      },
      {
        id: "result",
        header: t("columns.result"),
        role: "status",
        minWidth: chipLeastWidth([
          t("results.succeeded"),
          t("results.failed"),
          t("results.running"),
        ]),
        cell: (run) => <SyncRunResultChip run={run} />,
      },
      {
        id: "mode",
        header: t("columns.mode"),
        priority: "low",
        minWidth: 7,
        cell: (run) => t(`modes.${run.mode}`),
      },
      {
        id: "duration",
        header: t("columns.duration"),
        minWidth: 5,
        priority: "low",
        align: "end",
        cell: (run) => duration(run) ?? "—",
      },
      rowCounts
        ? {
            id: "rows",
            header: t("columns.rows"),
            minWidth: 5,
            priority: "low",
            align: "end",
            cell: (run) => number.format(run.observationsWritten),
          }
        : null,
    ];
    return all.filter((column) => column !== null);
  }, [t, locale, duration, rowCounts]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const shown = Math.min(Math.max(1, page), pageCount);
  const from = (shown - 1) * pageSize;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {total > 0 ? (
        <p className="m-0 flex items-center gap-2 text-[13px] leading-5 text-ink-muted">
          <span aria-live="polite">{t("count", { count: total })}</span>
          {url.pending ? <Spinner label={t("loading")} /> : null}
        </p>
      ) : null}
      <DataTable<SyncRun>
        label={runsText("runsTableLabel")}
        columns={columns}
        rows={runs}
        rowKey={(run) => run.id}
        locale={locale}
        // A failed run's whole error, under its row.
        rowDetail={(run) => {
          const parts = errorParts(run);
          return parts ? errorContent(parts) : null;
        }}
        empty={<EmptyState icon="activity" title={emptyText} />}
        footer={
          runs.length > 0 && total > pageSize ? (
            <Pagination
              label={t("pagesLabel")}
              page={shown}
              pageCount={pageCount}
              rangeText={t("range", {
                from: from + 1,
                to: from + runs.length,
                total,
              })}
              previousLabel={t("previous")}
              nextLabel={t("next")}
              pageLabel={(entry) => t("page", { page: entry })}
              link={(entry, props) => (
                <PageLink
                  href={connectionRunsHref(basePath, entry)}
                  {...props}
                />
              )}
            />
          ) : undefined
        }
      />
    </div>
  );
}
