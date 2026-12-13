"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canonicalJson,
  type ColumnInference,
  type DataField,
  type DataType,
  type TextReading,
} from "@netrics/domain";
import { validateDatasetPage } from "@netrics/contracts";
import type { EditableGridHandle } from "@netrics/ui/components/editable-grid";
import { useConfirmation } from "@/components/confirm-dialog";
import { saveReferencePages, type ReferenceTable } from "@/lib/data-api";
import {
  cellProblem,
  dataErrorKey,
  importedColumnCells,
  inferEnteredTable,
  newDataId,
  parseEnteredTable,
  referenceCellText,
  referenceRecordPages,
  retypePastedColumn,
} from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import {
  cellProblems,
  cellStored,
  isBlank,
  newRow,
  pasteIntoRows,
  referencePayload,
  unreadable,
  type CellProblem,
  type ReferenceRow,
} from "./reference-logic";

export type ReferenceEditorProps = {
  workspaceId: string;
  initial?: ReferenceTable;
  /** Saved: the host closes the editor onto the list. */
  onSaved: () => void;
  /** Back to data: the host asks about unsaved changes. */
  onClose: () => void;
  /** Unsaved changes, for the host's leave guard. */
  onDirty: (dirty: boolean) => void;
};

/**
 * The last pasted table (#958): each column's inferred type, how its
 * chosen type reads, and each row's pasted text (null once its cell is
 * edited; rows added since have none), so a changed type reads exactly
 * the pasted text again.
 */
type Pasted = {
  inferences: Record<string, ColumnInference>;
  readings: Record<string, { reading?: TextReading; assumed?: boolean }>;
  cells: ReadonlyMap<string, readonly (string | null)[]>;
};

/** The flyout open: a field's (its id), a new field's (null), or none. */
export type FieldFlyoutState = { id: string | null } | null;

const MAX_KEY_FIELDS = 10;

/**
 * The reference table editor's state and actions (the frame, the panes
 * and the flyouts read slices of it). A new object each render: pass
 * slices, do not memoise on it.
 */
export function useReferenceEditor({
  workspaceId,
  initial,
  onSaved,
  onDirty,
  onClose,
}: ReferenceEditorProps) {
  const t = useT("data");
  const locale = useLocale();
  const notify = useNotify();
  const confirmation = useConfirmation();
  const [name, setNameState] = useState(initial?.definition.name ?? "");
  const [key] = useState(
    () => initial?.definition.key ?? "reference_" + newDataId(),
  );
  const [fields, setFields] = useState<DataField[]>(
    () =>
      initial?.definition.fields ?? [
        { id: "id", name: "ID", type: "string", nullable: false },
        { id: "name", name: t("name"), type: "string", nullable: true },
      ],
  );
  const [rows, setRows] = useState<ReferenceRow[]>(() =>
    initial
      ? initial.records.map((record) => ({
          key: newDataId(),
          cells: initial.definition.fields.map((field) =>
            referenceCellText(field.type, record.values[field.id]),
          ),
        }))
      : [newRow(2)],
  );
  const [keyFields, setKeyFields] = useState<string[]>(
    initial?.definition.keyFields ?? ["id"],
  );
  const [retention, setRetention] = useState<"days" | "forever">(
    initial?.definition.retentionDays === null || !initial ? "forever" : "days",
  );
  const [days, setDaysState] = useState(
    String(initial?.definition.retentionDays ?? 30),
  );
  const [busy, setBusy] = useState(false);
  const persisting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    saved: number;
    total: number;
  } | null>(null);
  const [pasted, setPasted] = useState<Pasted | null>(null);
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [nameError, setNameError] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const daysInput = useRef<HTMLInputElement>(null);
  const grid = useRef<EditableGridHandle>(null);
  const [fieldFlyout, setFieldFlyout] = useState<FieldFlyoutState>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [itemDirty, setItemDirty] = useState(false);
  const [cellDirty, setCellDirty] = useState(false);

  // Key order never makes the editor dirty; blank rows count as rows.
  const current = canonicalJson({
    name,
    fields,
    rows: rows.map((row) => row.cells),
    keyFields,
    retention,
    days,
  });
  const baseline = useRef(current);
  const dirty = current !== baseline.current;
  useEffect(() => {
    onDirty(dirty || itemDirty || cellDirty);
  }, [dirty, itemDirty, cellDirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const problems = useMemo(
    () => cellProblems(fields, keyFields, rows),
    [fields, keyFields, rows],
  );
  const problemText = useCallback(
    (problem: CellProblem) =>
      problem.kind === "keyMissing"
        ? t("referenceEditor.problems.keyMissing")
        : problem.kind === "keyTaken"
          ? t("referenceEditor.problems.keyTaken", {
              value: problem.value,
              row: problem.row,
            })
          : problem.kind === "missing"
            ? t("referenceEditor.problems.missing")
            : t(
                `referenceEditor.problems.${
                  problem.type === "decimal" ? "number" : problem.type
                }`,
              ),
    [t],
  );
  const errors = useMemo(
    () =>
      new Map(
        [...problems.byRow].map(([row, cells]) => [
          row,
          new Map(
            [...cells].map(([column, problem]) => [
              column,
              problemText(problem),
            ]),
          ),
        ]),
      ),
    [problems, problemText],
  );
  // The first cell of each pasted column that will not save (#958).
  const pastedFailures = useMemo(
    () =>
      Object.fromEntries(
        fields.flatMap((field, column) =>
          pasted?.inferences[field.id]
            ? [
                [
                  field.id,
                  cellProblem(
                    field.type,
                    rows.map((row) => row.cells[column] ?? ""),
                  ),
                ],
              ]
            : [],
        ),
      ),
    [fields, rows, pasted],
  );

  const edited = () => setError(null);
  const setName = (value: string) => {
    setNameState(value);
    if (value.trim()) setNameError(null);
  };
  const setDays = (value: string) => {
    setDaysState(value);
    setDaysError(null);
  };
  /** Cells written by hand or by a paste: no longer the pasted text. */
  const forget = (touched: ReadonlyMap<string, readonly number[]>) =>
    setPasted(
      (state) =>
        state && {
          ...state,
          cells: new Map(
            [...state.cells].map(([row, cells]) => {
              const columns = touched.get(row);
              return [
                row,
                columns
                  ? cells.map((cell, at) =>
                      columns.includes(at) ? null : cell,
                    )
                  : cells,
              ];
            }),
          ),
        },
    );

  function changeCell(row: number, column: number, text: string) {
    const target = rows[row];
    const field = fields[column];
    if (!target || !field) return;
    const stored = cellStored(field.type, text, locale);
    setRows((list) =>
      list.map((item) =>
        item.key === target.key
          ? {
              ...item,
              cells: item.cells.map((cell, at) =>
                at === column ? stored : cell,
              ),
            }
          : item,
      ),
    );
    forget(new Map([[target.key, [column]]]));
    edited();
  }
  function pasteBlock(row: number, column: number, block: string[][]) {
    const result = pasteIntoRows(rows, fields, { row, column }, block, locale);
    setRows(result.rows);
    const width = Math.max(...block.map((values) => values.length));
    const columns = Array.from({ length: width }, (_, at) => column + at);
    forget(new Map([...result.touched].map((rowKey) => [rowKey, columns])));
    if (result.dropped)
      notify({
        kind: "error",
        title: t("referenceEditor.pastedPastEnd", { count: result.dropped }),
      });
    edited();
  }
  function addRow() {
    setRows((list) => [...list, newRow(fields.length)]);
    edited();
  }
  function removeRows(indexes: number[]) {
    setRows((list) => list.filter((_, index) => !indexes.includes(index)));
    edited();
  }

  /** The flyout's fields applied: a new field gets an empty cell per row. */
  function applyFields(next: DataField[]) {
    const known = new Set(fields.map((field) => field.id));
    const added = next.filter((field) => !known.has(field.id));
    setFields(next);
    if (added.length)
      setRows((list) =>
        list.map((row) => ({
          ...row,
          cells: [...row.cells, ...added.map(() => "")],
        })),
      );
    setFieldFlyout(null);
    edited();
  }

  async function changeType(id: string, type: DataType) {
    const column = fields.findIndex((field) => field.id === id);
    const field = fields[column];
    if (!field || field.type === type) return;
    const retyped = pasted?.inferences[id]
      ? retypePastedColumn(
          rows.map((row) => row.cells),
          rows.map((row) => pasted.cells.get(row.key)),
          column,
          type,
          locale,
        )
      : null;
    const nextRows = retyped
      ? rows.map((row, index) => ({ ...row, cells: retyped.rows[index]! }))
      : rows;
    const count = unreadable(
      field,
      type,
      nextRows,
      column,
      keyFields.includes(id),
    );
    if (
      count > 0 &&
      !(await confirmation.ask({
        title: t("referenceEditor.changeTypeTitle", {
          name: field.name,
          type: t(`types.${type}`),
        }),
        text: t("referenceEditor.changeTypeText", {
          count,
          type: t(`types.${type}`),
        }),
        confirm: t("referenceEditor.changeType"),
        cancel: t("referenceEditor.keepType", {
          type: t(`types.${field.type}`),
        }),
      }))
    )
      return;
    if (retyped) {
      setRows(nextRows);
      const { rows: _rows, ...reading } = retyped;
      setPasted(
        (state) =>
          state && { ...state, readings: { ...state.readings, [id]: reading } },
      );
    }
    setFields((list) =>
      list.map((item) =>
        item.id === id
          ? {
              ...item,
              type,
              // A format is for numbers only (#959).
              ...(["integer", "number", "decimal"].includes(type)
                ? {}
                : { format: undefined }),
            }
          : item,
      ),
    );
    edited();
  }

  async function removeField(id: string) {
    const column = fields.findIndex((field) => field.id === id);
    const field = fields[column];
    if (!field) return;
    const count = rows.filter((row) => (row.cells[column] ?? "") !== "").length;
    if (
      count > 0 &&
      !(await confirmation.ask({
        title: t("referenceEditor.removeFieldTitle", { name: field.name }),
        text: t("referenceEditor.removeFieldText", { count }),
        confirm: t("referenceEditor.removeField"),
        cancel: t("cancel"),
        destructive: true,
      }))
    )
      return;
    setFields((list) => list.filter((item) => item.id !== id));
    setRows((list) =>
      list.map((row) => ({
        ...row,
        cells: row.cells.filter((_, at) => at !== column),
      })),
    );
    setKeyFields((list) => list.filter((item) => item !== id));
    setPasted(
      (state) =>
        state && {
          ...state,
          cells: new Map(
            [...state.cells].map(([row, cells]) => [
              row,
              cells.filter((_, at) => at !== column),
            ]),
          ),
        },
    );
    edited();
  }

  const keyChange = (next: string[]) => {
    setKeyFields(next);
    edited();
  };
  const makeKey = (id: string) => keyChange([id]);
  const addToKey = (id: string) =>
    keyChange(
      keyFields.length < MAX_KEY_FIELDS ? [...keyFields, id] : keyFields,
    );
  const removeFromKey = (id: string) =>
    keyChange(keyFields.filter((item) => item !== id));

  /** The pasted table replaces fields and rows; false when it does not read. */
  function importTable(text: string): boolean {
    let imported: ReturnType<typeof parseEnteredTable>;
    try {
      imported = parseEnteredTable(text);
    } catch {
      return false;
    }
    // Types are inferred from the pasted values (#958); a column of the
    // table being edited keeps its type.
    const inferred = inferEnteredTable(imported, locale);
    const next = inferred.fields.map(
      (field) =>
        initial?.definition.fields.find((old) => old.name === field.name) ??
        field,
    );
    const columns = next.map((field, index) =>
      importedColumnCells(
        imported.rows.map((row) => row[index] ?? ""),
        field.type,
        locale,
      ),
    );
    const nextRows = imported.rows.map((_, row) => ({
      key: newDataId(),
      cells: columns.map((column) => column.cells[row] ?? ""),
    }));
    setFields(next);
    setRows(nextRows);
    setPasted({
      inferences: Object.fromEntries(
        next.map((field, index) => [field.id, inferred.inferences[index]!]),
      ),
      readings: Object.fromEntries(
        next.map((field, index) => {
          const { reading, assumed } = columns[index]!;
          return [
            field.id,
            {
              ...(reading ? { reading } : {}),
              ...(assumed !== undefined ? { assumed } : {}),
            },
          ];
        }),
      ),
      cells: new Map(
        imported.rows.map((row, index) => [nextRows[index]!.key, [...row]]),
      ),
    });
    setKeyFields(
      keyFields.every((id) => next.some((field) => field.id === id))
        ? keyFields
        : [next[0]!.id],
    );
    setPasteOpen(false);
    edited();
    return true;
  }

  /**
   * Stops at the first thing the server would refuse and shows it: the
   * name or the days in the fields pane, else the first marked cell in
   * the rows pane (brought forward below 1020 px), focused, with the
   * problem in the banner.
   */
  function valid(): boolean {
    if (!name.trim()) {
      setNameError(t("referenceEditor.nameRequired"));
      setPane("edit");
      requestAnimationFrame(() => nameInput.current?.focus());
      return false;
    }
    if (retention === "days" && !/^\s*[1-9]\d*\s*$/.test(days)) {
      setDaysError(t("referenceEditor.daysInvalid"));
      setPane("edit");
      requestAnimationFrame(() => daysInput.current?.focus());
      return false;
    }
    const first = problems.first;
    if (first) {
      setError(
        t("referenceEditor.cellProblem", {
          row: first.row + 1,
          field: fields[first.column]?.name ?? "",
          problem: problemText(first.problem),
        }),
      );
      setPane("preview");
      requestAnimationFrame(() =>
        grid.current?.focusCell(first.row, first.column),
      );
      return false;
    }
    return true;
  }

  async function save() {
    // A second Save while one runs is ignored.
    if (persisting.current) return;
    if (!valid()) return;
    persisting.current = true;
    setError(null);
    setBusy(true);
    try {
      const { definition, records } = referencePayload({
        initial: initial?.definition,
        key,
        name,
        version: (initial?.definition.version ?? 0) + 1,
        keyFields,
        retentionDays: retention === "forever" ? null : Number(days),
        fields,
        rows,
      });
      for (const page of referenceRecordPages(records))
        validateDatasetPage(definition, {
          datasetKey: key,
          schemaVersion: definition.version,
          refreshKey: "validation",
          pageKey: "validation",
          previousPageKey: null,
          complete: true,
          records: page,
        });
      await saveReferencePages(
        workspaceId,
        {
          definition,
          records,
          ...(initial
            ? {
                datasetId: initial.datasetId,
                generationId: initial.generationId,
              }
            : {}),
        },
        (saved, total) => setProgress({ saved, total }),
      );
      onDirty(false);
      onSaved();
    } catch (failure) {
      setError(t(`errors.${dataErrorKey(failure)}`));
    } finally {
      persisting.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  return {
    t,
    locale,
    confirmation,
    initial,
    title: name.trim() || t("referenceEditor.untitled"),
    name,
    setName,
    nameError,
    nameInput,
    fields,
    rows,
    blankRows: rows.filter(isBlank).length,
    keyFields,
    retention,
    setRetention: (value: "days" | "forever") => {
      setRetention(value);
      setDaysError(null);
      edited();
    },
    days,
    setDays,
    daysError,
    daysInput,
    busy,
    error,
    progress,
    dirty,
    pasted,
    pastedFailures,
    errors,
    grid,
    pane,
    setPane,
    fieldFlyout,
    setFieldFlyout,
    pasteOpen,
    setPasteOpen,
    setItemDirty,
    setCellDirty,
    changeCell,
    pasteBlock,
    addRow,
    removeRows,
    applyFields,
    changeType,
    removeField,
    makeKey,
    addToKey,
    removeFromKey,
    maxKeyFields: MAX_KEY_FIELDS,
    importTable,
    save,
    onClose,
  };
}

export type ReferenceEditorController = ReturnType<typeof useReferenceEditor>;
