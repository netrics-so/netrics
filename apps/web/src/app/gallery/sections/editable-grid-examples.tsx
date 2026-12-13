"use client";

import {
  EditableGrid,
  type EditableGridRow,
} from "@netrics/ui/components/editable-grid";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { useMemo, useState } from "react";

import { useT } from "@/lib/i18n/client";

/**
 * Sample data, not text: a value without a break opportunity, so the
 * grid proves it cuts it instead of widening the page (Review Focus 1).
 */
const LONG = `plan_${"monthly_invoice_line_".repeat(8)}total`;

/**
 * The EditableGrid examples: a price list that works (edit, paste, add
 * and remove rows), with a duplicate code marked in two rows, a long
 * unbroken value cut with its title, and a second grid with no rows.
 */
export function EditableGridExamples({ empty }: { empty?: boolean }) {
  const t = useT("gallery.editableGrid");
  const [rows, setRows] = useState<EditableGridRow[]>(() =>
    empty
      ? []
      : [
          { key: "a", cells: ["A-1", t("row1"), "9.50"] },
          { key: "b", cells: ["B-2", t("row2"), "29.00"] },
          { key: "c", cells: ["A-1", t("row3"), "95.00"] },
          { key: "d", cells: ["C-3", LONG, "120.00"] },
        ],
  );
  const columns = useMemo(
    () => [
      { id: "code", label: t("code"), description: t("text") },
      { id: "name", label: t("name"), description: t("text") },
      {
        id: "price",
        label: t("price"),
        description: t("decimal"),
        align: "end" as const,
      },
    ],
    [t],
  );
  // The two rows that share "A-1", while they still do, each naming the
  // other.
  const errors = useMemo(() => {
    const shared = rows.filter((row) => row.cells[0] === "A-1");
    return new Map(
      shared.length === 2
        ? [
            [shared[0]!.key, new Map([[0, t("duplicate")]])],
            [shared[1]!.key, new Map([[0, t("duplicateFirst")]])],
          ]
        : [],
    );
  }, [rows, t]);
  const labels = useMemo(
    () => ({
      addRow: t("addRow"),
      cell: (row: number, column: string) =>
        t("cell", { column, row: row + 1 }),
      selectRow: (row: number) => t("selectRow", { row: row + 1 }),
      rowMenu: (row: number) => t("rowActions", { row: row + 1 }),
      removeRow: t("removeRow"),
      removeSelected: (count: number) => t("removeRows", { count }),
      clearSelection: t("clearSelection"),
      selected: (count: number) => t("selected", { count }),
    }),
    [t],
  );
  const write = (row: number, column: number, text: string) =>
    setRows((list) => {
      const next = [...list];
      const base = next[row] ?? {
        key: `new-${next.length}-${Date.now()}`,
        cells: ["", "", ""],
      };
      next[row] = {
        ...base,
        cells: base.cells.map((cell, at) => (at === column ? text : cell)),
      };
      return next;
    });
  return (
    <div className={empty ? "flex flex-col" : "flex h-96 flex-col"}>
      <EditableGrid
        label={t("label")}
        description={empty ? undefined : t("description")}
        data-testid={empty ? "gallery-editable-grid-empty" : undefined}
        columns={columns}
        rows={rows}
        errors={errors}
        labels={labels}
        onCellChange={write}
        onPaste={(row, column, block) =>
          block.forEach((values, offset) =>
            values.forEach((value, j) => {
              if (column + j < columns.length)
                write(row + offset, column + j, value);
            }),
          )
        }
        onAddRow={() =>
          setRows((list) => [
            ...list,
            { key: `new-${list.length}-${Date.now()}`, cells: ["", "", ""] },
          ])
        }
        onRemoveRows={(indexes) =>
          setRows((list) => list.filter((_, index) => !indexes.includes(index)))
        }
        empty={
          <EmptyState
            icon="table"
            title={t("emptyTitle")}
            description={t("emptyDescription")}
          />
        }
      />
    </div>
  );
}
