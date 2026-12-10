"use client";

import { useMemo, useState } from "react";

import type {
  ConnectionDataset,
  ConnectionDatasetRetention,
  ConnectionRetention,
} from "@netrics/contracts";
import {
  DataTable,
  type DataTableColumn,
  type DataTableProps,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Switch } from "@netrics/ui/components/switch";

import { NameWithLine } from "@/components/data-area/name-with-line";
import { useLocale, useT } from "@/lib/i18n/client";

import { useDatasetChoice } from "./dataset-settings";
import { RetentionFlyout, RetentionNote } from "./retention-settings";

/*
 * The Datasets tab's table (spec "Detail page": a DataTable with a Switch
 * per dataset; plan Task 14): one row per dataset (a custom API's
 * streams), its name with what it does now and how long its data is
 * kept (its second line, at every width), a switch and its rows. The
 * row menu changes the retention (a flyout) and removes a turned-off
 * dataset's stored data (after the impact confirmation); a table with
 * nothing to put in it has no menu.
 *
 * - A required dataset's switch is read-only and says why ("Always
 *   synced"); so is a custom API's last stream that is on.
 * - A member who may not change the source (a viewer, or a setup that is
 *   not finished: `readOnlyReason`) sees every switch read-only, the
 *   reason above the table, and the menu's actions disabled with it.
 * - A dataset never collected says "Not collected yet"; one whose
 *   history is incomplete says so in its line.
 * - The switch shows "Sync" and is named "Sync <dataset>", described by
 *   its row's name and state.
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
  /** The row counts were asked for and could not be loaded. */
  rowCountsFailed?: boolean;
  /** Datasets whose history is incomplete (`history.incompleteDatasets`). */
  incompleteKeys?: readonly string[];
  /** Latest observations show on the tab (the empty state points there). */
  latestShown?: boolean;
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
  rowCountsFailed = false,
  incompleteKeys = [],
  latestShown = false,
}: DatasetsTableProps) {
  const t = useT("connections.datasets");
  const page = useT("sources.connectionPage.datasets");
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
  /** On, and nothing stored yet. */
  const notCollected = (row: Row) =>
    row.enabled && row.sourceId === null && !row.hasData;
  const keptText = (row: Row) =>
    row.retention === null
      ? null
      : row.retention.effectiveDays === null
        ? page("keptForever")
        : page("keptFor", { days: row.retention.effectiveDays });
  /** The row's second line: its state, its history, its retention. */
  const lineText = (row: Row) =>
    [
      stateText(row),
      notCollected(row) ? page("notCollected") : null,
      incompleteKeys.includes(row.key) ? page("historyIncomplete") : null,
      keptText(row),
    ]
      .filter((part) => part !== null)
      .join(" · ");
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
          <NameWithLine
            id={nameId(row)}
            title={row.name}
            line={lineText(row)}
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
            aria-label={page("switchName", { name: row.name })}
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
    ];
    return all.filter((column) => column !== null);
  }, [page, t, locale, streams, locked, rowCounts, choice, incompleteKeys]);

  const editingRow = rows.find((row) => row.key === editing) ?? null;
  // A menu only where something in it can apply.
  const menu =
    retention !== null || rows.some((row) => !row.enabled && row.removable);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {reason !== null && rows.length > 0 ? (
        <p className="m-0 text-[13px] leading-5 break-words text-ink-muted">
          {reason}
        </p>
      ) : null}
      {rowCountsFailed && rows.length > 0 ? (
        <p
          role="status"
          className="m-0 text-[13px] leading-5 break-words text-warn-ink"
        >
          {page("rowsFailed")}
        </p>
      ) : null}
      <DataTable<Row>
        label={page(streams ? "tableLabelStreams" : "tableLabel")}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.key}
        locale={locale}
        {...(menu
          ? ({
              rowMenuLabel: (row: Row) => page("menuLabel", { name: row.name }),
              // Per row: a row with nothing to offer has no menu.
              rowMenu: (row: Row) => {
                const removable = !row.enabled && row.removable;
                if (row.retention === null && !removable) return null;
                return (
                  <>
                    {row.retention !== null ? (
                      <DropdownMenuItem
                        icon="pencil"
                        disabled={locked}
                        disabledReason={reason ?? undefined}
                        onClick={() => setEditing(row.key)}
                      >
                        {page("changeRetention")}
                      </DropdownMenuItem>
                    ) : null}
                    {removable ? (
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
                );
              },
            } satisfies Pick<DataTableProps<Row>, "rowMenu" | "rowMenuLabel">)
          : ({} as { rowMenu?: never; rowMenuLabel?: never }))}
        empty={
          <EmptyState
            icon="table"
            title={page("emptyTitle")}
            description={page(
              latestShown ? "emptyDescription" : "emptyDescriptionNoMetrics",
            )}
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
