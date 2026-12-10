"use client";

import type { SyncRun } from "@netrics/contracts";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useMemo, type ReactNode } from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  errorText,
  RESULT_TONES,
  resultOf,
  useErrorParts,
} from "../../../sync/sync-runs-table";

/*
 * The Overview tab's newest runs of one source (plan Task 13), with the
 * Sync health table's words for results, modes and errors. The rows link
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
  const errorParts = useErrorParts();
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
        cell: (run) => {
          const result = resultOf(run);
          return (
            <StatusChip tone={RESULT_TONES[result]}>
              {health(`results.${result}`)}
            </StatusChip>
          );
        },
      },
      {
        id: "mode",
        header: t("columns.mode"),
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
      {
        id: "error",
        header: t("columns.error"),
        priority: "low",
        cell: (run): ReactNode => {
          const parts = errorParts(run);
          if (parts === null) return "—";
          if (!parts.reason) return parts.label;
          return parts.english ? (
            <>
              {parts.label}: <span lang="en">{parts.reason}</span>
            </>
          ) : (
            errorText(parts)
          );
        },
        truncate: (run) => errorText(errorParts(run)),
      },
    ];
    return all.filter((column) => column !== null);
  }, [t, health, locale, errorParts, rowCounts]);

  return (
    <DataTable<SyncRun>
      label={t("tableLabel")}
      columns={columns}
      rows={runs}
      rowKey={(run) => run.id}
      locale={locale}
      phoneDetail={(run) => {
        const parts = errorParts(run);
        return parts ? errorText(parts) : health(`modes.${run.mode}`);
      }}
      empty={<EmptyState icon="activity" title={emptyText} />}
    />
  );
}
