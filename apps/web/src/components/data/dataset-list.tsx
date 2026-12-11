"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import {
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import Link from "next/link";
import { useMemo } from "react";

import type { DataSource } from "@/lib/data-api";
import { useLocale, useT } from "@/lib/i18n/client";

import { editorHref } from "./editor-param";
import { InPageLink } from "./in-page-link";
import { ListFrame, useKindLabel, type DataListsProps } from "./list-frame";

/*
 * The Tables list: every table the editors read (connector datasets,
 * reference tables, preparation outputs). A row opens the table's
 * read-only preview (`?table=`); preparing it or editing a reference
 * table are explicit items of its menu and its preview.
 */

export function DatasetList(props: DataListsProps) {
  const { workspaceId, data, connectionNames, projectName } = props;
  const t = useT("data.list");
  const locale = useLocale();
  const dataT = useT("data");
  const kindLabel = useKindLabel(projectName);
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const previewHref = (row: DataSource) =>
    editorHref(workspaceId, { kind: "table", id: row.id }, "datasets");
  const prepareHref = (row: DataSource) =>
    editorHref(
      workspaceId,
      { kind: "preparation", id: "new", sourceId: row.id },
      "datasets",
    );
  const source = (row: DataSource) =>
    row.connectionId ? (connectionNames[row.connectionId] ?? null) : null;
  const columns = useMemo<DataTableColumn<DataSource>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName title={row.name} description={kindLabel(row)} />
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
        cell: (row) => source(row) ?? "—",
        truncate: (row) => source(row) ?? "—",
      },
      {
        id: "rows",
        header: t("columns.rows"),
        minWidth: 5,
        omittable: true,
        align: "end",
        cell: (row) =>
          row.rowCount === null ? "—" : number.format(row.rowCount),
        sortValue: (row) => row.rowCount,
      },
    ],
    [t, kindLabel, number, connectionNames],
  );
  // Connections often hold tables of the same name ("Signups"): ordered
  // by their source first, so the (stable) sort by name lists them the
  // same in every load.
  const rows = useMemo(() => {
    const collator = new Intl.Collator(locale);
    const sourceOf = (row: DataSource) =>
      row.connectionId ? (connectionNames[row.connectionId] ?? "") : "";
    return [...data.sources].sort(
      (a, b) =>
        collator.compare(sourceOf(a), sourceOf(b)) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  }, [data.sources, connectionNames, locale]);
  return (
    <ListFrame<DataSource>
      section="datasets"
      rows={rows}
      columns={columns}
      rowHref={previewHref}
      rowMenu={(row) => (
        <>
          <DropdownMenuItem
            icon="table"
            render={<InPageLink href={previewHref(row)} rowId={row.id} />}
          >
            {t("menu.preview")}
          </DropdownMenuItem>
          <DropdownMenuItem
            icon="build"
            render={<InPageLink href={prepareHref(row)} rowId={row.id} />}
          >
            {t("menu.prepare")}
          </DropdownMenuItem>
          {row.kind === "manual" ? (
            <DropdownMenuItem
              icon="pencil"
              render={
                <InPageLink
                  rowId={row.id}
                  href={editorHref(
                    workspaceId,
                    { kind: "reference", id: row.id },
                    "datasets",
                  )}
                />
              }
            >
              {t("menu.editReference")}
            </DropdownMenuItem>
          ) : null}
        </>
      )}
      phoneDetail={(row) =>
        [
          source(row),
          row.rowCount === null
            ? null
            : t("phoneRows", { count: row.rowCount }),
        ]
          .filter(Boolean)
          .join(" · ") || null
      }
      empty={
        <EmptyState
          icon="database"
          title={dataT("emptyDatasets")}
          description={dataT("emptyDatasetsHint")}
          action={
            <Actions>
              <Button icon="plug" asChild>
                <Link href={`/workspaces/${workspaceId}/connections/new`}>
                  {t("empty.datasetsAction")}
                </Link>
              </Button>
              <Button variant="secondary" icon="table" asChild>
                <InPageLink
                  href={editorHref(
                    workspaceId,
                    { kind: "reference", id: "new" },
                    "datasets",
                  )}
                >
                  {t("empty.referenceAction")}
                </InPageLink>
              </Button>
            </Actions>
          }
        />
      }
    />
  );
}
