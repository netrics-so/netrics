"use client";
import { useMemo } from "react";
import type { ModelDimension } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useLocale } from "@/lib/i18n/client";
import { DimensionFlyout } from "./dimension-flyout";
import { dimensionReads, dimensionType, problemText } from "./item-text";
import { itemActions } from "./model-item-actions";
import {
  dimensionProblems,
  dimensionUses,
  type ItemProblem,
} from "./model-items";
import { RowButton, useItemFlyout } from "./use-item-flyout";
import type { ModelEditorController } from "./use-model-editor";

type Row = { dimension: ModelDimension; label: string; problem?: ItemProblem };

/**
 * The model's dimensions as a list in the order the model defines: the
 * name with the column and table it reads under it (it opens the
 * dimension's flyout), its type (a date's or a time's grain) and, only
 * when something is wrong, its status with the reason under the row. The
 * row menu edits, duplicates or removes one; Remove is refused, naming
 * what reads it, while windows are dated by it or the shared filter
 * names it. "New dimension" is above the list and in its empty state.
 */
export function ModelDimensions({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    definition,
    sources,
    selectedSources,
    fieldsFor,
    labels,
    dimensionName,
    filterText,
    locked,
    parts: { item, setItem },
  } = editor;
  const locale = useLocale();
  const known = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);
  const flyout = useItemFlyout(item, "dimension");
  const actions = itemActions(editor);
  // The focus goes back to the control that opened the flyout (a menu's
  // item hands it to the menu's button by itself).
  const open = (
    next: Parameters<typeof setItem>[0],
    from: HTMLElement | null = null,
  ) => {
    flyout.opener.current = from;
    setItem(next);
  };
  const tableName = (id: string) =>
    sources.find((s) => s.id === id)?.name ?? id;
  const rows: Row[] = definition.dimensions.map((dimension) => {
    const problem = dimensionProblems(
      definition,
      fieldsFor,
      known,
      dimension,
    )[0];
    return {
      dimension,
      label: dimensionName(dimension.id),
      ...(problem ? { problem } : {}),
    };
  });
  const newDimension = (
    <Button
      variant="secondary"
      icon="plus"
      disabled={locked || !selectedSources.length}
      disabledReason={
        selectedSources.length
          ? undefined
          : t("modelEditor.needsTableDimension")
      }
      onClick={(event) =>
        open({ kind: "dimension", id: null }, event.currentTarget)
      }
    >
      {t("modelEditor.newDimension")}
    </Button>
  );
  const columns: DataTableColumn<Row>[] = [
    {
      id: "name",
      label: t("modelEditor.columnName"),
      role: "primary",
      cell: (row) => (
        <DataTableName
          title={row.label}
          description={dimensionReads(t, row.dimension, {
            tableName,
            fieldsFor,
          })}
        />
      ),
    },
    {
      id: "type",
      label: t("modelEditor.columnType"),
      priority: "low",
      cell: (row) => dimensionType(t, row.dimension, fieldsFor),
    },
  ];
  if (rows.some((row) => row.problem))
    columns.push({
      id: "status",
      label: t("modelEditor.columnStatus"),
      role: "status",
      cell: (row) =>
        row.problem ? (
          <StatusChip tone={row.problem.kind === "error" ? "error" : "warning"}>
            {t(
              row.problem.kind === "error"
                ? "modelEditor.error"
                : "modelEditor.incomplete",
            )}
          </StatusChip>
        ) : null,
    });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {rows.length ? (
        <div className="flex justify-end">{newDimension}</div>
      ) : null}
      <DataTable<Row>
        ref={flyout.table}
        label={t("modelEditor.dimensionsTable")}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.dimension.id}
        locale={locale}
        rowLink={(row, content) => (
          <RowButton
            onOpen={() =>
              open(
                { kind: "dimension", id: row.dimension.id },
                flyout.rowLink(row.dimension.id),
              )
            }
          >
            {content}
          </RowButton>
        )}
        rowDetail={(row) => (row.problem ? problemText(t, row.problem) : null)}
        rowMenuLabel={(row) =>
          t("modelEditor.itemActions", { name: row.label })
        }
        rowMenu={(row) => {
          const id = row.dimension.id;
          const uses = dimensionUses(definition, id, filterText);
          // Windows dated by it, measures that keep it separate, the
          // shared filter: each named once.
          const names = [
            ...new Set(
              [...uses.measures, ...uses.scoped].map(
                (m) => labels.get(m.id) ?? m.name,
              ),
            ),
            ...(uses.sharedFilter ? [t("modelEditor.sharedFilterUse")] : []),
          ];
          return (
            <>
              <DropdownMenuItem
                icon="pencil"
                onClick={() => open({ kind: "dimension", id })}
              >
                {t("modelEditor.editItem")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="copy"
                onClick={() =>
                  open({ kind: "dimension", id: null, copyOf: id })
                }
              >
                {t("modelEditor.duplicate")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={names.length > 0}
                disabledReason={
                  names.length
                    ? t("modelEditor.inUseBy", { names: names.join(", ") })
                    : undefined
                }
                onClick={() => actions.removeDimension(id)}
              >
                {t("remove")}
              </DropdownMenuItem>
            </>
          );
        }}
        empty={
          <EmptyState
            icon="table"
            title={t("modelEditor.noDimensionsTitle")}
            description={t("noDimensions")}
            action={newDimension}
          />
        }
      />
      {flyout.shown ? (
        <DimensionFlyout
          key={flyout.shown.key}
          editor={editor}
          item={flyout.shown.item}
          open={flyout.open}
          returnFocusTo={flyout.opener}
          onClose={() => setItem(null)}
        />
      ) : null}
    </div>
  );
}
