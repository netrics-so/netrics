"use client";

import { Button } from "@netrics/ui/components/button";
import {
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useMemo } from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import type { ModelDraft } from "@/lib/data-api";
import { useLocale, useT } from "@/lib/i18n/client";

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

/** The Models list: each opens its editor on this page. */

export function ModelList(props: DataListsProps) {
  const { workspaceId, data, updateOf } = props;
  const t = useT("data.list");
  const dataT = useT("data");
  const locale = useLocale();
  const status = useStatus();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const open = (row: ModelDraft) =>
    editorHref(workspaceId, { kind: "model", id: row.id }, "models");
  const columns = useMemo<DataTableColumn<ModelDraft>[]>(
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
        id: "tables",
        header: t("columns.tables"),
        align: "end",
        priority: "low",
        cell: (row) => number.format(row.definition.datasets.length),
        sortValue: (row) => row.definition.datasets.length,
      },
      {
        id: "measures",
        header: t("columns.measures"),
        align: "end",
        cell: (row) => number.format(row.definition.measures.length),
        sortValue: (row) => row.definition.measures.length,
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (row) => {
          const { tone, label } = status(row);
          return <StatusChip tone={tone}>{label}</StatusChip>;
        },
        sortValue: (row) => status(row).order,
      },
      {
        id: "updated",
        header: t("columns.updated"),
        priority: "low",
        cell: (row) => <RelativeTime value={row.updatedAt} locale={locale} />,
        sortValue: (row) => Date.parse(row.updatedAt),
      },
    ],
    [t, dataT, locale, number, status, updateOf],
  );
  return (
    <ListFrame<ModelDraft>
      section="models"
      rows={data.models}
      columns={columns}
      rowHref={open}
      rowMenu={(row) => (
        <>
          <RecordItems
            open={open(row)}
            history={editorHref(
              workspaceId,
              { kind: "model", id: row.id },
              "models",
              { history: true },
            )}
            rowId={row.id}
            update={updateOf(row.id)}
          />
          <DeleteItem kind="model" item={row} props={props} />
        </>
      )}
      phoneDetail={(row) => (
        <>
          {`${t("phoneMeasures", { count: row.definition.measures.length })} · `}
          <RelativeTime value={row.updatedAt} locale={locale} />
        </>
      )}
      empty={
        <EmptyState
          icon="dashboard"
          title={dataT("emptyModels")}
          description={dataT("emptyModelsHint")}
          action={
            <Button icon="plus" asChild>
              <InPageLink
                href={editorHref(
                  workspaceId,
                  { kind: "model", id: "new" },
                  "models",
                )}
              >
                {t("empty.modelsAction")}
              </InPageLink>
            </Button>
          }
        />
      }
    />
  );
}
