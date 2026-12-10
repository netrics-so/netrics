"use client";

import { useMemo } from "react";

import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";

import { NameWithLine } from "@/components/data-area/name-with-line";
import { useLocale, useT } from "@/lib/i18n/client";

/** One latest value, as the server formatted it for the viewer. */
export type ObservationRow = {
  id: string;
  /** The metric's name, or its key when the workspace has no name for it. */
  metric: string;
  metricKey: string;
  /** The resource's name, its id, or null. */
  resource: string | null;
  /** The breakdown in words ("Country DE · Device mobile"), or "". */
  breakdown: string;
  /** The reporting day, YYYY-MM-DD. */
  day: string;
  /** The value in the viewer's number format. */
  value: string;
};

/**
 * The Datasets tab's latest observations (#623, plan Task 14): the
 * newest values of the source's metrics, values of 0 left out (the card
 * says so). The breakdown (or, without one, the metric's key) is the
 * metric's second line at every width, wrapping (never only a tooltip);
 * the resource is cut likewise; the value is a figure at the end. On
 * phones the resource and day are the row's second line.
 */
export function ObservationsTable({
  rows,
  emptyText,
}: {
  rows: ObservationRow[];
  /** Why there is nothing to list (none yet, or every value was 0). */
  emptyText: string;
}) {
  const t = useT("connections.detail.observations");
  const page = useT("sources.connectionPage.datasets");
  const locale = useLocale();
  const columns = useMemo(
    (): DataTableColumn<ObservationRow>[] => [
      {
        id: "metric",
        header: t("metric"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          // The breakdown is the second line, at every width: rows per
          // country differ only there. Without one, the metric's key.
          <NameWithLine
            title={row.metric}
            line={
              row.breakdown ||
              (row.metric !== row.metricKey ? row.metricKey : undefined)
            }
          />
        ),
      },
      {
        id: "resource",
        header: t("resource"),
        truncate: (row) => row.resource ?? "—",
        cell: (row) => row.resource ?? "—",
      },
      {
        id: "day",
        header: t("day"),
        cell: (row) => row.day,
      },
      {
        id: "value",
        header: t("value"),
        priority: "always",
        align: "end",
        cell: (row) => row.value,
      },
    ],
    [t],
  );
  return (
    <DataTable<ObservationRow>
      label={page("observationsTableLabel")}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      locale={locale}
      phoneDetail={(row) =>
        [row.resource, row.day].filter((part) => part).join(" · ")
      }
      empty={<EmptyState icon="activity" title={emptyText} />}
    />
  );
}
