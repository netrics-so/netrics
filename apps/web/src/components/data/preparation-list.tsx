"use client";

import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useCallback, useMemo } from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import type {
  PreparationDraft,
  DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { referencedSourceIds } from "@/lib/project-pickers";

import { editorHref } from "./editor-param";
import { InPageLink } from "./in-page-link";
import {
  DeleteItem,
  ListFrame,
  RecordItems,
  recordDescription,
  useStatus,
  type DataListsProps,
} from "./list-frame";

/** The Preparations list: each opens its editor on this page. */

/** The names of the tables a definition reads, as one line. */
export function useSourceNames(data: WorkspaceData) {
  return useCallback(
    (definition: unknown) => {
      const names = new Map(data.sources.map((s) => [s.id, s.name]));
      return [...referencedSourceIds(definition)]
        .map((id) => names.get(id))
        .filter((name): name is string => !!name)
        .join(", ");
    },
    [data.sources],
  );
}

export function PreparationList(props: DataListsProps) {
  const { workspaceId, data, updateOf } = props;
  const t = useT("data.list");
  const dataT = useT("data");
  const locale = useLocale();
  const status = useStatus();
  const sourceNames = useSourceNames(data);
  const open = (row: PreparationDraft) =>
    editorHref(
      workspaceId,
      { kind: "preparation", id: row.id },
      "preparations",
    );
  const columns = useMemo<DataTableColumn<PreparationDraft>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            title={row.name}
            description={recordDescription(dataT, row, updateOf(row.id))}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "source",
        header: t("columns.source"),
        minWidth: 7,
        // A source's name: as wide as it is, cut only when room runs out,
        // so the name column takes the spare width. Stacked rows say it
        // in their phoneDetail.
        width: "content",
        // Up to 40 rem before the name takes the rest: source names are
        // often longer than the tables' own.
        maxWidth: 40,
        omittable: true,
        cell: (row) => sourceNames(row.graph) || "—",
        truncate: (row) => sourceNames(row.graph) || "—",
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        // Its longest chip: the table stacks before a chip is cut.
        minWidth: chipLeastWidth(
          data.preparations.map((row) => status(row).label),
        ),
        cell: (row) => {
          const { tone, label } = status(row);
          return <StatusChip tone={tone}>{label}</StatusChip>;
        },
        sortValue: (row) => status(row).order,
      },
      {
        id: "updated",
        header: t("columns.updated"),
        minWidth: 5.5,
        priority: "low",
        cell: (row) => <RelativeTime value={row.updatedAt} locale={locale} />,
        sortValue: (row) => Date.parse(row.updatedAt),
      },
    ],
    [t, dataT, locale, status, sourceNames, updateOf, data.preparations],
  );
  return (
    <ListFrame<PreparationDraft>
      section="preparations"
      rows={data.preparations}
      columns={columns}
      rowHref={open}
      rowMenu={(row) => (
        <>
          <RecordItems
            open={open(row)}
            history={editorHref(
              workspaceId,
              { kind: "preparation", id: row.id },
              "preparations",
              { history: true },
            )}
            rowId={row.id}
            update={updateOf(row.id)}
          />
          <DeleteItem kind="preparation" item={row} props={props} />
        </>
      )}
      // The source; the update time is on the row's line.
      phoneDetail={(row) => sourceNames(row.graph) || null}
      empty={
        <EmptyState
          icon="build"
          title={dataT("emptyPreparations")}
          description={dataT("emptyPreparationsHint")}
          action={
            <Button icon="plus" asChild>
              <InPageLink
                href={editorHref(
                  workspaceId,
                  { kind: "preparation", id: "new" },
                  "preparations",
                )}
              >
                {t("empty.preparationsAction")}
              </InPageLink>
            </Button>
          }
        />
      }
    />
  );
}
