"use client";
import { useCallback, useId, useMemo, useRef } from "react";
import { EditableGrid } from "@netrics/ui/components/editable-grid";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { cellShown } from "./reference-reading";
import type { ReferenceEditorController } from "./use-reference-editor";

const FIGURES = new Set(["integer", "number", "decimal"]);

/**
 * The right pane: the rows as an editable grid (one column per field,
 * the type under its name), with Add row under it and how to use it
 * (the keys, what an empty cell means). Cells show stored values in the
 * page's notation; a cell the server would refuse is marked with why.
 */
export function ReferenceRows({
  editor,
}: {
  editor: Pick<
    ReferenceEditorController,
    | "t"
    | "locale"
    | "fields"
    | "rows"
    | "errors"
    | "busy"
    | "grid"
    | "changeCell"
    | "pasteBlock"
    | "addRow"
    | "removeRows"
    | "setCellDirty"
  >;
}) {
  const { t, locale, fields } = editor;
  const headingId = useId();
  const columns = useMemo(
    () =>
      fields.map((field) => ({
        id: field.id,
        label: field.name,
        description: t(`types.${field.type}`),
        align: FIGURES.has(field.type) ? ("end" as const) : ("start" as const),
      })),
    [fields, t],
  );
  // Unread text (a German 1.234) shows as typed. The marks are indexed
  // by row once per render and read through a ref, so `format` stays the
  // same function and a change of one row does not render all of them.
  const unread = useRef(new Map<string, readonly number[] | undefined>());
  unread.current = new Map(editor.rows.map((row) => [row.key, row.unread]));
  const format = useCallback(
    (value: string, column: number, rowKey: string) =>
      unread.current.get(rowKey)?.includes(column)
        ? value
        : cellShown(fields[column]?.type ?? "string", value, locale),
    [fields, locale],
  );
  const labels = useMemo(
    () => ({
      addRow: t("addRow"),
      cell: (row: number, column: string) =>
        t("referenceEditor.cell", { column, row: row + 1 }),
      selectRow: (row: number) =>
        t("referenceEditor.selectRow", { row: row + 1 }),
      rowMenu: (row: number) =>
        t("referenceEditor.rowActions", { row: row + 1 }),
      removeRow: t("referenceEditor.removeRow"),
      removeSelected: (count: number) =>
        t("referenceEditor.removeRows", { count }),
      clearSelection: t("referenceEditor.clearSelection"),
      selected: (count: number) => t("referenceEditor.selected", { count }),
    }),
    [t],
  );
  return (
    <section
      aria-labelledby={headingId}
      className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-1"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="m-0 text-lg font-semibold text-ink">
          {t("referenceEditor.preview")}
        </h2>
        <p className="m-0 text-sm text-ink-muted tabular-nums">
          {t("referenceEditor.rowCount", { count: editor.rows.length })}
        </p>
      </div>
      <EditableGrid
        ref={editor.grid}
        label={t("referenceEditor.rowsLabel")}
        description={t("referenceEditor.gridKeys")}
        columns={columns}
        rows={editor.rows}
        format={format}
        errors={editor.errors}
        disabled={editor.busy}
        labels={labels}
        onCellChange={editor.changeCell}
        onPaste={editor.pasteBlock}
        onAddRow={editor.addRow}
        onRemoveRows={editor.removeRows}
        onEditingChange={editor.setCellDirty}
        empty={
          <EmptyState
            icon="table"
            title={t("referenceEditor.noRows")}
            description={t("referenceEditor.noRowsDescription")}
          />
        }
      />
      <Disclosure label={t("referenceEditor.gridMore")}>
        <p>{t("referenceEditor.gridPaste")}</p>
        <p>{t("referenceCellHint")}</p>
      </Disclosure>
    </section>
  );
}
