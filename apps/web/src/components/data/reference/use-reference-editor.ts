"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { canonicalJson, type DataField, type DataType } from "@netrics/domain";
import { validateDatasetPage } from "@netrics/contracts";
import type { EditableGridHandle } from "@netrics/ui/components/editable-grid";
import { useConfirmation } from "@/components/confirm-dialog";
import {
  readReference,
  readReferenceGeneration,
  saveReferencePages,
  type ReferenceTable,
} from "@/lib/data-api";
import type { TextReading } from "@netrics/domain";
import {
  dataErrorKey,
  manualKeyRefusal,
  newDataId,
  referenceRecordPages,
} from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import {
  codeIs,
  kept,
  SAVED,
  useSaveConflict,
} from "@/components/save-conflict/use-save-conflict";
import {
  importPasted,
  NO_PASTE,
  pastedFailure,
  type Pasted,
} from "./reference-import";
import {
  pasteBlock as pasteInto,
  removeColumn,
  removeRows as removeFrom,
  retypeColumn,
  typeCell,
} from "./reference-column";
import {
  cellProblems,
  isBlank,
  markedIn,
  referencePayload,
  scaleMarks,
  tableIntegrity,
} from "./reference-logic";
import { problemText as describe } from "./reference-problems";
import { answerReading, readingQuestion } from "./reference-question";
import { loadedRow, newRow, type ReferenceRow } from "./reference-reading";

export type ReferenceEditorProps = {
  workspaceId: string;
  initial?: ReferenceTable;
  /** Saved: the host closes the editor onto the list. */
  onSaved: () => void;
  /** Back to data: the host asks about unsaved changes. */
  onClose: () => void;
  /** Unsaved changes, for the host's leave guard. */
  onDirty: (dirty: boolean) => void;
  /**
   * A save conflict's "Load theirs" read the table as the server has it
   * now: the host opens the editor again on it, clean (#1207).
   */
  onLoaded?: (table: ReferenceTable) => void;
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
  onLoaded,
}: ReferenceEditorProps) {
  const t = useT("data");
  const conflictT = useT("saveConflict");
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
      ? initial.records.map((record) =>
          loadedRow(initial.definition.fields, record.values),
        )
      : [newRow(2)],
  );
  const [keyFields, setKeyFields] = useState<string[]>(
    initial?.definition.keyFields ?? ["id"],
  );
  // Every field id the table had in this session and no longer has: a
  // pasted table never gives one of them to another column (#1206).
  const gone = useRef(new Set<string>());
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
  const [pasted, setPasted] = useState<Pasted>(NO_PASTE);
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

  const problemText = useCallback(
    (problem: Parameters<typeof describe>[1]) => describe(t, problem, locale),
    [t, locale],
  );
  // Under each pasted column (#958): the first cell that will not save,
  // and the question it asks while cells of it read in two ways.
  const pastedFailures = useMemo(
    () =>
      Object.fromEntries(
        fields.flatMap((field, column) =>
          pasted.inferences[field.id]
            ? [[field.id, pastedFailure(field.type, rows, column)]]
            : [],
        ),
      ),
    [fields, rows, pasted],
  );
  const readingQuestions = useMemo(
    () =>
      Object.fromEntries(
        fields.map((field, column) => [
          field.id,
          readingQuestion(field, column, rows, pasted, locale),
        ]),
      ),
    [fields, rows, pasted, locale],
  );

  // A marked cell whose field's question is open waits for the answer.
  const problems = useMemo(
    () =>
      cellProblems(fields, keyFields, rows, (row, column) => {
        const question = readingQuestions[fields[column]!.id];
        return !!question && !question.answered && question.rows.has(row.key);
      }),
    [fields, keyFields, rows, readingQuestions],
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

  const edited = () => setError(null);
  const setName = (value: string) => {
    setNameState(value);
    if (value.trim()) setNameError(null);
  };
  const setDays = (value: string) => {
    setDaysState(value);
    setDaysError(null);
  };

  // A cell typed, and rows removed, take their text from the column: it
  // is read again from what is left (#1181).
  function changeCell(row: number, column: number, text: string) {
    const next = typeCell(rows, fields, { row, column }, text, locale, pasted);
    setRows(next.rows);
    setPasted(next.pasted);
    edited();
  }
  function pasteBlock(row: number, column: number, block: string[][]) {
    const at = { row, column };
    const result = pasteInto(rows, fields, at, block, locale, pasted);
    setRows(result.rows);
    setPasted(result.pasted);
    // Notices have no neutral kind yet: these say what needs a look.
    if (result.unread)
      notify({
        kind: "error",
        title: t("referenceEditor.pastedUnread", { count: result.unread }),
      });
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
    const next = removeFrom(rows, fields, indexes, locale, pasted);
    setRows(next.rows);
    setPasted(next.pasted);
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
    // A lower scale asks nothing (the values stay, marked, and a higher
    // one clears them): it says how many values it marked.
    fields.forEach((old, column) => {
      const now = next.find((field) => field.id === old.id);
      if (!now || now.scale === old.scale) return;
      const count =
        scaleMarks(now, rows, column) - scaleMarks(old, rows, column);
      if (count > 0)
        notify({
          kind: "error",
          title: t("referenceEditor.scaleMarked", { count, field: now.name }),
        });
    });
    edited();
  }

  async function changeType(id: string, type: DataType) {
    const column = fields.findIndex((field) => field.id === id);
    const field = fields[column];
    if (!field || field.type === type) return;
    // Every cell read again by the one reader (retypeCells).
    const next = retypeColumn(rows, column, field, type, locale, pasted);
    const count = markedIn(
      { ...field, type },
      next.rows,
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
    setRows(next.rows);
    setPasted(next.pasted);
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

  /** The answer to a pasted column's question: how its text is read. */
  function chooseReading(id: string, reading: TextReading) {
    const column = fields.findIndex((field) => field.id === id);
    if (column < 0) return;
    const next = answerReading(
      rows,
      column,
      fields[column]!,
      reading,
      locale,
      pasted,
    );
    setRows(next.rows);
    setPasted(next.pasted);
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
    // The field at its column, its cells and kept text in one step: they
    // cannot fall out of step (#1206).
    const next = removeColumn({ fields, rows, pasted, keyFields }, column);
    gone.current.add(id);
    setFields(next.fields);
    setRows(next.rows);
    setKeyFields(next.keyFields);
    setPasted(next.pasted);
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
    const saved = initial?.definition.fields ?? [];
    const result = importPasted(text, locale, {
      saved,
      taken: [...fields.map((field) => field.id), ...gone.current],
    });
    if (!result) return false;
    for (const field of fields) gone.current.add(field.id);
    setFields(result.fields);
    setRows(result.rows);
    setPasted(result.pasted);
    setKeyFields(
      keyFields.every((id) => result.fields.some((field) => field.id === id))
        ? keyFields
        : [result.fields[0]!.id],
    );
    setPasteOpen(false);
    edited();
    return true;
  }

  /**
   * Stops at the first thing the server would refuse and shows it: the
   * name or the days in the fields pane, else the first marked cell in
   * the rows pane (brought forward below 1020 px) or its field's open
   * question in the fields pane, focused, with the problem in the banner.
   */
  function valid(): boolean {
    // Fields and cells that disagree are never saved (#1206): said with
    // the field, in the fields pane.
    const broken = tableIntegrity(fields, rows);
    if (broken) {
      setError(
        broken.kind === "sharedId"
          ? t("referenceEditor.sharedFieldId", {
              field: broken.field,
              other: broken.other,
            })
          : t("referenceEditor.cellsDisagree", {
              field: broken.field,
              row: broken.row + 1,
            }),
      );
      setPane("edit");
      return false;
    }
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
    // A key of structured data (an old table's): its type, in the
    // fields pane.
    const jsonKey = fields.find(
      (field) => field.type === "json" && keyFields.includes(field.id),
    );
    if (jsonKey) {
      setError(t("referenceEditor.jsonKeyProblem", { field: jsonKey.name }));
      setPane("edit");
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-field-type="${jsonKey.id}"]`)
          ?.focus(),
      );
      return false;
    }
    const first = problems.first;
    if (first) {
      const field = fields[first.column]!;
      // A cell that reads in two ways is answered by its field's
      // question, in the fields pane; any other in its cell.
      const asked = first.problem.kind === "twoReadings";
      setError(
        t("referenceEditor.cellProblem", {
          row: first.row + 1,
          field: field.name,
          problem: problemText(first.problem),
        }),
      );
      setPane(asked ? "edit" : "preview");
      requestAnimationFrame(() =>
        asked
          ? document
              .querySelector<HTMLElement>(
                `[data-reading-question="${field.id}"] button`,
              )
              ?.focus()
          : grid.current?.focusCell(first.row, first.column),
      );
      return false;
    }
    return true;
  }

  // Someone else saved first (#1207): the draft stays; the reader loads
  // theirs (the host opens the editor on it again) or saves the draft over
  // it, naming the generation there now.
  // The editor is mounted per table (the host keys it): its id is the key.
  const conflict = useSaveConflict({
    key: initial?.datasetId ?? "new",
    errorText: (failure) => saveErrorText(failure),
    // The table itself gone (it reads no other record).
    isGone: codeIs("data_source_not_found"),
    leave: { label: t("back"), onLeave: onClose },
    overwrite: async (signal) => {
      if (!initial) return kept();
      // The checks a normal save runs: they mark what stops it.
      if (!valid()) return kept(conflictT("fixFirst"));
      const generation = await readReferenceGeneration(
        workspaceId,
        initial.datasetId,
      );
      if (signal.aborted) return kept();
      await send(generation);
      return SAVED;
    },
    load: async (signal) => {
      if (!initial) return;
      const theirs = await readReference(workspaceId, initial.datasetId);
      if (signal.aborted) return;
      onDirty(false);
      notify({ kind: "success", title: conflictT("loaded") });
      onLoaded?.(theirs);
    },
  });

  async function save() {
    // A second Save while one runs is ignored.
    if (persisting.current) return;
    try {
      // While the conflict's choice is open, only its Banner overwrites.
      await conflict.guard(async () => {
        if (valid()) await send(initial?.generationId ?? null);
      });
    } catch (failure) {
      setError(saveErrorText(failure));
    }
  }

  /**
   * What a refused save says: a key the API refused (#1170) with its
   * field and value, any other failure as every data editor says it.
   */
  function saveErrorText(failure: unknown): string {
    const refusal = manualKeyRefusal(failure);
    if (!refusal) return t(`errors.${dataErrorKey(failure)}`);
    const nameOf = (id: string) =>
      fields.find((each) => each.id === id)?.name ?? id;
    const field = nameOf(refusal.fieldId);
    if (refusal.kind === "empty")
      return t("referenceEditor.keyEmptyRefused", { field });
    // The answer names the first key field: with several, the combination
    // of their values is what two rows share.
    if (keyFields.length > 1)
      return t("referenceEditor.keyCombinationRefused", {
        fields: new Intl.ListFormat(locale, { type: "conjunction" }).format(
          keyFields.map(nameOf),
        ),
        field,
        value: refusal.value,
      });
    return t("referenceEditor.keySharedRefused", {
      field,
      value: refusal.value,
    });
  }

  /**
   * Sends the table naming `generationId` (the one it was opened at, or
   * the one there now for "Save mine anyway"). Rejects when it fails.
   */
  async function send(generationId: string | null) {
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
          ...(initial ? { datasetId: initial.datasetId, generationId } : {}),
        },
        (saved, total) => setProgress({ saved, total }),
      );
      onDirty(false);
      // Rows with nothing in them are left out of a save: said so.
      const blank = rows.filter(isBlank).length;
      notify({
        kind: "success",
        title: t("referenceSaved"),
        ...(blank
          ? {
              detail: t("referenceEditor.blankRowsSkipped", {
                count: blank,
              }),
            }
          : {}),
      });
      onSaved();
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
    /** Someone else saved first: the choice's Banner (#1207). */
    conflictBanner: conflict.banner,
    progress,
    dirty,
    pasted,
    pastedFailures,
    readingQuestions,
    chooseReading,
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
