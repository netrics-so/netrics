"use client";

import { useMemo, useState } from "react";

import type {
  ConnectionDataset,
  ConnectionDatasetRetention,
  ConnectionRetention,
} from "@netrics/contracts";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Switch } from "@netrics/ui/components/switch";

import { useLocale, useT } from "@/lib/i18n/client";

import { useDatasetChoice } from "./dataset-settings";
import { RetentionFlyout, RetentionNote } from "./retention-settings";

/*
 * The Datasets tab's table (spec "Detail page": a DataTable with a Switch
 * per dataset; plan Task 14): one row per dataset (a custom API's
 * streams), its name with what it does now, a switch, its rows and how
 * long its data is kept. The row menu changes the retention (a flyout)
 * and removes a turned-off dataset's stored data (after the impact
 * confirmation).
 *
 * - A required dataset's switch is read-only and says why ("Always
 *   synced"); so is a custom API's last stream that is on.
 * - A member who may not change the source (a viewer, or a setup that is
 *   not finished: `readOnlyReason`) sees every switch read-only, the
 *   reason above the table, and the menu's actions disabled with it.
 * - The switch is named "Synced" and described by its row's name and
 *   state, so a screen reader hears which dataset it switches.
 */

export type DatasetsTableProps = {
  workspaceId: string;
  connectionId: string;
  datasets: ConnectionDataset[];
  /** The connection's retention; null when its connector keeps none. */
  retention: ConnectionRetention | null;
  /** The member may change the source (connections:update). */
  canUpdate: boolean;
  /** A custom API connection: its datasets are the definition's streams. */
  streams: boolean;
  /**
   * Why nothing can be changed now (the role, an unfinished setup), or
   * null; the frame's rule (header-reasons.ts, editReason).
   */
  readOnlyReason?: string | null;
  /** Stored rows by dataset key; null leaves the column out (a viewer). */
  rowCounts?: Record<string, number> | null;
};

type Row = ConnectionDataset & {
  retention: ConnectionDatasetRetention | null;
};

export function DatasetsTable({
  workspaceId,
  connectionId,
  datasets: initial,
  retention,
  canUpdate,
  streams,
  readOnlyReason = null,
  rowCounts = null,
}: DatasetsTableProps) {
  const t = useT("connections.datasets");
  const page = useT("sources.connectionPage.datasets");
  const kept = useT("connections.retention");
  const locale = useLocale();
  const choice = useDatasetChoice({
    workspaceId,
    connectionId,
    datasets: initial,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const reason = canUpdate ? readOnlyReason : (readOnlyReason ?? t("readOnly"));
  const locked = reason !== null;
  const onCount = choice.datasets.filter((d) => d.enabled).length;

  const rows: Row[] = useMemo(
    () =>
      choice.datasets.map((dataset) => ({
        ...dataset,
        retention:
          retention?.datasets.find((d) => d.key === dataset.key) ?? null,
      })),
    [choice.datasets, retention],
  );

  /** A custom API keeps one stream on: it would sync nothing. */
  const lastOn = (row: Row) => streams && row.enabled && onCount === 1;
  const stateText = (row: Row) =>
    !row.optional
      ? t("required")
      : row.enabled
        ? lastOn(row)
          ? t("lastStream")
          : t("synced")
        : row.hasData
          ? t("offWithData")
          : t("off");
  const keptText = (row: Row) =>
    row.retention === null
      ? "—"
      : row.retention.effectiveDays === null
        ? kept("forever")
        : page("keptDays", { days: row.retention.effectiveDays });
  const nameId = (row: Row) => `dataset-${connectionId}-${row.key}`;

  const columns = useMemo((): DataTableColumn<Row>[] => {
    const number = new Intl.NumberFormat(locale);
    const all: (DataTableColumn<Row> | null)[] = [
      {
        id: "name",
        header: page(streams ? "columns.stream" : "columns.dataset"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            id={nameId(row)}
            title={row.name}
            description={stateText(row)}
          />
        ),
      },
      {
        id: "synced",
        header: page("columns.synced"),
        // On phones under the name, which keeps the whole first line.
        priority: "always",
        cell: (row) => (
          <Switch
            label={page("switchLabel")}
            aria-describedby={nameId(row)}
            checked={row.enabled}
            readOnly={
              locked ||
              !row.optional ||
              lastOn(row) ||
              choice.pendingKey !== null
            }
            onCheckedChange={(next) => choice.toggle(row, next)}
          />
        ),
      },
      rowCounts
        ? {
            id: "rows",
            header: page("columns.rows"),
            // From 1020 px: below it the name and its switch fill the row.
            priority: "low",
            align: "end",
            cell: (row) => {
              const count = row.sourceId ? rowCounts[row.key] : undefined;
              return count === undefined ? "—" : number.format(count);
            },
          }
        : null,
      retention
        ? {
            id: "kept",
            header: page("columns.kept"),
            priority: "low",
            truncate: keptText,
            cell: keptText,
          }
        : null,
    ];
    return all.filter((column) => column !== null);
  }, [page, t, kept, locale, streams, locked, rowCounts, retention, choice]);

  const editingRow = rows.find((row) => row.key === editing) ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {reason !== null && rows.length > 0 ? (
        <p className="m-0 text-[13px] leading-5 break-words text-ink-muted">
          {reason}
        </p>
      ) : null}
      <DataTable<Row>
        label={page(streams ? "tableLabelStreams" : "tableLabel")}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.key}
        locale={locale}
        phoneDetail={(row) =>
          row.retention ? `${page("columns.kept")}: ${keptText(row)}` : null
        }
        rowMenuLabel={(row) => page("menuLabel", { name: row.name })}
        rowMenu={(row) => (
          <>
            <DropdownMenuItem
              icon="pencil"
              disabled={locked || row.retention === null}
              disabledReason={
                row.retention === null
                  ? page("noRetention")
                  : (reason ?? undefined)
              }
              onClick={() => setEditing(row.key)}
            >
              {page("changeRetention")}
            </DropdownMenuItem>
            {!row.enabled && row.removable ? (
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={locked || choice.pendingKey !== null}
                disabledReason={reason ?? undefined}
                onClick={() => choice.removeData(row)}
              >
                {page("removeData")}
              </DropdownMenuItem>
            ) : null}
          </>
        )}
        empty={
          <EmptyState
            icon="table"
            title={page("emptyTitle")}
            description={page("emptyDescription")}
          />
        }
      />
      {retention && rows.length > 0 ? (
        <RetentionNote retention={retention} />
      ) : null}
      {retention && editingRow?.retention ? (
        <RetentionFlyout
          key={editingRow.key}
          workspaceId={workspaceId}
          connectionId={connectionId}
          retention={retention}
          dataset={editingRow.retention}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      ) : null}
      {choice.dialog}
    </div>
  );
}
