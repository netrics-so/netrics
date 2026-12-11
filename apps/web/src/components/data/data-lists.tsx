"use client";

import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { Spinner } from "@netrics/ui/components/spinner";
import { LinkTab, LinkTabs } from "@netrics/ui/components/tabs";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useParams } from "next/navigation";

import { useT } from "@/lib/i18n/client";

import { DatasetList } from "./dataset-list";
import { DATA_SECTIONS, editorHref } from "./editor-param";
import type { DataListsProps } from "./list-frame";
import { ModelList } from "./model-list";
import { PreparationList } from "./preparation-list";

export type { DataListsProps, DeleteKind, RowUpdate } from "./list-frame";

/*
 * The three lists of Data & measures (spec "List page", plan Task 24):
 * tables, preparations and models, one at a time (`?section=`). Each
 * list lives in its own file; list-frame.tsx holds what they share.
 */
export function DataLists(props: DataListsProps) {
  const { section } = props;
  // A list per section, so each keeps its own query hooks.
  return section === "datasets" ? (
    <DatasetList key="datasets" {...props} />
  ) : section === "preparations" ? (
    <PreparationList key="preparations" {...props} />
  ) : (
    <ModelList key="models" {...props} />
  );
}

/**
 * The page while it loads, shaped like it so nothing jumps when it
 * arrives: the tabs without figures, the toolbar with a spinner and the
 * table's skeleton rows. The URL is not known here, so no tab is current.
 */
export function DataListsSkeleton() {
  const t = useT("data.list");
  const { workspaceId } = useParams<{ workspaceId: string }>();
  // The Tables list's columns, with the same widths and priorities, so
  // the skeleton gives way at the width the loaded list does.
  const columns: DataTableColumn<{ id: string }>[] = [
    {
      id: "name",
      header: t("columns.name"),
      role: "primary",
      priority: "always",
      cell: () => null,
      sortValue: () => null,
    },
    {
      id: "source",
      header: t("columns.source"),
      minWidth: 7,
      width: "content",
      maxWidth: 40,
      omittable: true,
      cell: () => null,
      truncate: () => "",
    },
    {
      id: "rows",
      header: t("columns.rows"),
      minWidth: 5,
      omittable: true,
      align: "end",
      cell: () => null,
      sortValue: () => null,
    },
  ];
  return (
    <>
      <LinkTabs label={t("tabsLabel")} aria-busy="true">
        {DATA_SECTIONS.map((key) => (
          <LinkTab
            key={key}
            count="–"
            render={<Link href={editorHref(workspaceId, null, key)} />}
          >
            {t(`tabs.${key}`)}
          </LinkTab>
        ))}
      </LinkTabs>
      <Toolbar
        label={t("toolbarLabels.datasets")}
        search={{
          value: "",
          onValueChange: () => {},
          label: t("toolbarLabels.datasets"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        actions={<Spinner label={t("loading")} />}
      />
      <DataTable<{ id: string }>
        label={t("tabs.datasets")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={6}
        empty={null}
      />
    </>
  );
}
