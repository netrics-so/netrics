"use client";

import type { SyncRun } from "@netrics/contracts";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { useMemo } from "react";

import {
  RunStartedCell,
  SyncRunResultChip,
} from "@/components/data-area/sync-run-parts";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The Overview tab's newest runs of one source (plan Task 13), with the
 * Sync health table's words for results, modes and errors; a failed
 * run's whole error is a line under its start (as on the Sync tab). The rows link
 * nowhere: the Sync tab has the whole history. A custom API has no
 * observations, so its runs show no row count.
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
  const columns = useMemo((): DataTableColumn<SyncRun>[] => {
    const number = new Intl.NumberFormat(locale);
    const all: (DataTableColumn<SyncRun> | null)[] = [
      {
        id: "started",
        header: t("columns.started"),
        role: "primary",
        priority: "always",
        // When it started, and a failed run's whole error under it.
        cell: (run) => <RunStartedCell run={run} />,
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
        cell: (run) => health(`modes.${run.mode}`),
      },
      rowCounts
        ? {
            id: "rows",
            header: t("columns.rows"),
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
      phoneDetail={(run) => health(`modes.${run.mode}`)}
      empty={<EmptyState icon="activity" title={emptyText} />}
    />
  );
}
