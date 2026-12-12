"use client";

import type { SyncRun } from "@netrics/contracts";
import {
  chipLeastWidth,
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { useMemo } from "react";

import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/data-area/relative-time";
import {
  errorContent,
  SyncRunResultChip,
  useErrorParts,
} from "@/components/data-area/sync-run-parts";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The Overview tab's newest runs of one source (plan Task 13), with the
 * Sync health table's words for results, modes and errors; a failed
 * run's whole error is a line under its row (rowDetail, as on the Sync
 * tab). The rows link nowhere: the Sync tab has the whole history. A
 * custom API has no observations, so its runs show no row count.
 */
export function RecentRuns({
  runs,
  rowCounts,
  emptyText,
}: {
  runs: SyncRun[];
  /** Whether the runs write observations (not a custom API's). */
  rowCounts: boolean;
  /** Why there is no run yet. */
  emptyText: string;
}) {
  const t = useT("sources.connectionPage.runs");
  const health = useT("sources.syncHealth");
  const locale = useLocale();
  const errorParts = useErrorParts();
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
          health("results.succeeded"),
          health("results.failed"),
          health("results.running"),
        ]),
        cell: (run) => <SyncRunResultChip run={run} />,
      },
      {
        id: "mode",
        header: t("columns.mode"),
        priority: "low",
        minWidth: 7,
        cell: (run) => health(`modes.${run.mode}`),
      },
      rowCounts
        ? {
            id: "rows",
            header: t("columns.rows"),
            minWidth: 5,
            align: "end",
            cell: (run) => number.format(run.observationsWritten),
          }
        : null,
    ];
    return all.filter((column) => column !== null);
  }, [t, health, locale, rowCounts]);

  return (
    <DataTable<SyncRun>
      label={t("tableLabel")}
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
    />
  );
}
