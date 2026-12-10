"use client";

import { useMemo } from "react";

import type { SyncRun } from "@netrics/contracts";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Spinner } from "@netrics/ui/components/spinner";

import { PageLink } from "@/components/data-area/page-link";
import { RelativeTime } from "@/components/data-area/relative-time";
import {
  errorContent,
  errorText,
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
 * columns but the source: Started (the row's name), Result, Mode,
 * Duration, Rows written (not for a custom API, which writes no
 * observations) and Error, cut with the provider's whole words as its
 * title. Below 1020 px Mode, Rows and Error go; on phones the second
 * line is the duration and the error. Pages are links followed in the
 * tab's transition, the current page staying, with a spinner, until the
 * next is there.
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
  const errorParts = useErrorParts();
  const duration = useDuration();
  const url = useUrlState();
  const columns = useMemo((): DataTableColumn<SyncRun>[] => {
    const number = new Intl.NumberFormat(locale);
    const all: (DataTableColumn<SyncRun> | null)[] = [
      {
        id: "started",
        header: t("columns.started"),
        role: "primary",
        priority: "always",
        cell: (run) => <RelativeTime value={run.startedAt} locale={locale} />,
      },
      {
        id: "result",
        header: t("columns.result"),
        role: "status",
        cell: (run) => <SyncRunResultChip run={run} />,
      },
      {
        id: "mode",
        header: t("columns.mode"),
        priority: "low",
        cell: (run) => t(`modes.${run.mode}`),
      },
      {
        id: "duration",
        header: t("columns.duration"),
        align: "end",
        cell: (run) => duration(run) ?? "—",
      },
      rowCounts
        ? {
            id: "rows",
            header: t("columns.rows"),
            priority: "low",
            align: "end",
            cell: (run) => number.format(run.observationsWritten),
          }
        : null,
      {
        id: "error",
        header: t("columns.error"),
        priority: "low",
        // The provider's English words are marked lang="en".
        cell: (run) => errorContent(errorParts(run)),
        truncate: (run) => errorText(errorParts(run)),
      },
    ];
    return all.filter((column) => column !== null);
  }, [t, locale, duration, errorParts, rowCounts]);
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
        phoneDetail={(run) =>
          [duration(run), errorText(errorParts(run))]
            .filter((part) => part)
            .join(" · ") || t(`modes.${run.mode}`)
        }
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
