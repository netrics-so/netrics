/**
 * The reference editor's invariant, as a property over generated values
 * and every short sequence of the actions that read a cell: after each
 * action a cell either holds exactly the number that was entered, or it
 * is marked and Save is blocked. It never holds another number.
 *
 * Values (reference-property-kit.ts): the reviews' values, and seeded
 * ones of 1 to 20 digits with 0 to 4 decimals, written plain, with
 * thousands separators, in scientific notation, with leading zeros, or
 * with separators nobody reads. Typed, they are in the page's notation;
 * data (a pasted block or table, a loaded Text column) is in one notation
 * per column, German or English, in either language's page.
 */
import { describe, expect, it } from "vitest";
import type { DataField, DataType, Locale } from "@netrics/domain";
import { referenceCellValue } from "@/lib/data-editing";
import {
  dropPastedColumn,
  forgetPasted,
  importPasted,
  NO_PASTE,
  type Pasted,
} from "./reference-import";
import { pasteBlock, retypeColumn } from "./reference-column";
import {
  cellProblems,
  pasteIntoRows,
  recordValues,
  referencePayload,
  valueProblem,
} from "./reference-logic";
import {
  canonical,
  generated,
  NAMED,
  random,
  savedNumber,
  shape,
  stored,
  want,
  written,
  type Notation,
  type Shape,
  type Want,
} from "./reference-property-kit";
import { answerReading, readingQuestion } from "./reference-question";
import {
  loadedRow,
  newRow,
  readCell,
  withoutColumn,
  writeCell,
  type ReferenceRow,
} from "./reference-reading";

type Target = { type: DataType; scale?: number };
const TARGETS: Record<string, Target> = {
  text: { type: "string" },
  integer: { type: "integer" },
  number: { type: "number" },
  decimal2: { type: "decimal", scale: 2 },
  decimal: { type: "decimal" },
};
type Entry = "type" | "block" | "table" | "load";
type Action =
  | keyof typeof TARGETS
  | Exclude<Entry, "load">
  /** One cell typed over. */
  | "edit"
  /** The field's question answered, truthfully. */
  | "answer"
  /** The field before the value's removed; a field added after it. */
  | "remove"
  | "add";
const ACTIONS: Action[] = [
  ...Object.keys(TARGETS),
  "type",
  "block",
  "table",
  "edit",
  "answer",
  "remove",
  "add",
];

type State = {
  fields: DataField[];
  rows: ReferenceRow[];
  pasted: Pasted;
  /** The value each row means, and the text it was last entered as. */
  wants: Want[];
  entered: string[];
  /** The notation the values were last entered in. */
  notation: Notation;
};

/** One run: the page's language, the data's notation, the values. */
type Run = {
  locale: Locale;
  notation: Notation;
  wants: Want[];
  shapes: Shape[];
};

const valueField = (target: Target): DataField => ({
  id: "v",
  name: "V",
  nullable: true,
  ...target,
});
const column = (state: State) =>
  state.fields.findIndex((field) => field.id === "v");

function start(run: Run, target: Target): State {
  const fields: DataField[] = [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "x", name: "X", type: "string", nullable: true },
    valueField(target),
  ];
  return {
    fields,
    rows: run.wants.map((_, index) => loadedRow(fields, { id: `r${index}` })),
    pasted: NO_PASTE,
    wants: run.wants,
    entered: run.wants.map(() => ""),
    notation: run.notation,
  };
}

/** A stored table: each value as its type holds it (cut to what fits). */
function load(run: Run, target: Target): State {
  const state = start(run, target);
  const fits = (value: Want): Want =>
    target.type === "integer" || target.type === "number"
      ? {
          ...value,
          whole: value.whole.slice(0, 15),
          fraction:
            target.type === "integer"
              ? ""
              : value.fraction.slice(0, Math.max(0, 15 - value.whole.length)),
        }
      : target.scale !== undefined
        ? { ...value, fraction: value.fraction.slice(0, target.scale) }
        : value;
  const wants = run.wants.map(fits);
  const texts = wants.map((value, index) =>
    target.type === "string"
      ? written(value, run.notation, run.shapes[index]!)
      : stored(value),
  );
  return {
    ...state,
    wants,
    entered: texts,
    rows: texts.map((text, index) =>
      loadedRow(state.fields, {
        id: `r${index}`,
        v:
          target.type === "integer" || target.type === "number"
            ? Number(text)
            : text,
      }),
    ),
  };
}

/** The editor's own steps, as use-reference-editor.ts takes them. */
function act(state: State, action: Action, run: Run): State {
  const at = column(state);
  const field = state.fields[at]!;
  const texts = (notation: Notation) =>
    state.wants.map((value, index) =>
      written(value, notation, run.shapes[index]!),
    );
  switch (action) {
    case "type": {
      const typed = texts(run.locale);
      return {
        ...state,
        rows: state.rows.map((row, index) =>
          writeCell(row, at, readCell(field.type, typed[index]!, run.locale)),
        ),
        pasted: forgetPasted(
          state.pasted,
          new Map(state.rows.map((row) => [row.key, [at]])),
        ),
        entered: typed,
        notation: run.locale,
      };
    }
    case "edit": {
      // A value written the same in every notation.
      const row = state.rows[0]!;
      return {
        ...state,
        rows: [
          writeCell(row, at, readCell(field.type, "42", run.locale)),
          ...state.rows.slice(1),
        ],
        pasted: forgetPasted(state.pasted, new Map([[row.key, [at]]])),
        wants: [want("42"), ...state.wants.slice(1)],
        entered: ["42", ...state.entered.slice(1)],
      };
    }
    case "block": {
      const data = texts(run.notation);
      return {
        ...state,
        ...pasteBlock(
          state.rows,
          state.fields,
          { row: 0, column: at },
          data.map((text) => [text]),
          run.locale,
          state.pasted,
        ),
        entered: data,
        notation: run.notation,
      };
    }
    case "table": {
      const data = texts(run.notation);
      const result = importPasted(
        [
          state.fields.map((item) => item.name).join("\t"),
          ...data.map((text, index) =>
            state.fields
              .map((item) =>
                item.id === "v" ? text : item.id === "id" ? `r${index}` : "",
              )
              .join("\t"),
          ),
        ].join("\n"),
        run.locale,
        { saved: state.fields, taken: [] },
      )!;
      return { ...state, ...result, entered: data, notation: run.notation };
    }
    case "answer": {
      const question = readingQuestion(
        field,
        at,
        state.rows,
        state.pasted,
        run.locale,
      );
      if (!question || question.answered) return state;
      // The user answers truthfully: the notation the values are written in.
      const answer = question.answers.find(
        ({ reading }) =>
          reading.decimalSeparator === (state.notation === "de" ? "," : "."),
      )!;
      return {
        ...state,
        ...answerReading(
          state.rows,
          at,
          field,
          answer.reading,
          run.locale,
          state.pasted,
        ),
      };
    }
    case "remove":
      return state.fields[1]!.id !== "x"
        ? state
        : {
            ...state,
            fields: state.fields.filter((item) => item.id !== "x"),
            rows: state.rows.map((row) => withoutColumn(row, 1)),
            pasted: dropPastedColumn(state.pasted, 1),
          };
    case "add":
      return state.fields.some((item) => item.id === "n")
        ? state
        : {
            ...state,
            fields: [
              ...state.fields,
              { id: "n", name: "N", type: "string", nullable: true },
            ],
            rows: state.rows.map((row) => ({
              ...row,
              cells: [...row.cells, ""],
            })),
          };
    default: {
      const target = TARGETS[action]!;
      const next =
        target.type === field.type
          ? { rows: state.rows, pasted: state.pasted }
          : retypeColumn(
              state.rows,
              at,
              field,
              target.type,
              run.locale,
              state.pasted,
            );
      return {
        ...state,
        ...next,
        fields: state.fields.map((item) =>
          item.id === "v" ? valueField(target) : item,
        ),
      };
    }
  }
}

/** What is wrong after a step, or null: the invariant itself. */
function violation(state: State): string | null {
  const at = column(state);
  const field = state.fields[at]!;
  let marks = 0;
  for (const [index, row] of state.rows.entries()) {
    const text = row.cells[at] ?? "";
    if (row.unread?.includes(at) || valueProblem(field, text, false)) {
      marks++;
      continue;
    }
    const meant = canonical(stored(state.wants[index]!));
    const saved = referenceCellValue(field.type, text, true);
    const same =
      field.type === "string"
        ? // Text keeps the user's text, or the stored form of the value.
          saved === state.entered[index] || savedNumber(saved) === meant
        : savedNumber(saved) === meant &&
          (field.type === "decimal"
            ? typeof saved === "string"
            : typeof saved === "number");
    if (!same)
      return `row ${index}: entered ${state.entered[index]} (${meant}), saves ${JSON.stringify(saved)} as ${field.type}, unmarked`;
  }
  // A marked cell blocks the save, in the editor (`valid()` stops at
  // `first`) and in the payload itself.
  const blocked = cellProblems(state.fields, ["id"], state.rows).first;
  if (!!blocked !== marks > 0) return "marks and the save's check disagree";
  const payload = () =>
    referencePayload({
      initial: undefined,
      key: "reference_property",
      name: "Property",
      version: 1,
      keyFields: ["id"],
      retentionDays: null,
      fields: state.fields,
      rows: state.rows,
    });
  if (state.rows.some((row) => row.unread?.length)) {
    try {
      payload();
      return "a marked cell reached the payload";
    } catch {
      /* Refused, as it must be. */
    }
  }
  return null;
}

function runs(): Run[] {
  const out: Run[] = [];
  let seed = 1;
  for (const locale of ["de", "en"] as const)
    for (const notation of ["de", "en"] as const) {
      const next = random(seed++);
      const sets: Want[][] = [
        // The reviews' values alone: every one reads in two ways.
        NAMED.slice(0, 4),
        // The same beside values that may settle the reading.
        [...NAMED.slice(0, 3), ...generated(next, 5)],
      ];
      for (const wants of sets)
        out.push({
          locale,
          notation,
          wants,
          // The reviews' values as they stand, the others in every shape.
          shapes: wants.map((_, index) =>
            index < 3 ? (next() < 0.5 ? "plain" : "grouped") : shape(next),
          ),
        });
    }
  return out;
}

/** Actions after the entry. */
const DEPTH = 3;
const STATES = Array.from(
  { length: DEPTH + 1 },
  (_, depth) => ACTIONS.length ** depth,
).reduce((sum, count) => sum + count, 0);

describe("reference editor: no path stores another number than the one entered", () => {
  const entries: Entry[] = ["type", "block", "table", "load"];
  for (const [name, target] of Object.entries(TARGETS))
    it(`a ${name} field: every entry, then every sequence of up to three actions, in de and en`, () => {
      let checked = 0;
      // Every sequence, as a tree: each state is checked once.
      const visit = (state: State, run: Run, steps: string[]) => {
        const wrong = violation(state);
        if (wrong)
          throw new Error(
            `${wrong}\n  page ${run.locale}, data notation ${run.notation}, field ${name}, after ${steps.join(" → ")}`,
          );
        checked++;
        if (steps.length > DEPTH) return;
        for (const action of ACTIONS)
          visit(act(state, action, run), run, [...steps, action]);
      };
      for (const run of runs())
        for (const entry of entries)
          visit(
            entry === "load"
              ? load(run, target)
              : act(start(run, target), entry, run),
            run,
            [entry],
          );
      expect(checked).toBe(runs().length * entries.length * STATES);
    }, 120_000);

  it("the reviews' probes: a stored 1.234 is read back as 1.234 or marked, never as 1234", () => {
    for (const locale of ["de", "en"] as const)
      for (const type of ["decimal", "number", "integer"] as const) {
        const row = writeCell(
          newRow(1),
          0,
          readCell("decimal", "1.234", locale, { stored: true }),
        );
        const text = retypeColumn(
          [row],
          0,
          { id: "v", name: "V", type: "decimal", nullable: true },
          "string",
          locale,
          NO_PASTE,
        ).rows;
        expect(text[0]!.cells[0]).toBe("1.234");
        const back = retypeColumn(
          text,
          0,
          { id: "v", name: "V", type: "string", nullable: true },
          type,
          locale,
          NO_PASTE,
        ).rows[0]!;
        if (type === "integer") expect(back.unread).toEqual([0]);
        else expect(back).toMatchObject({ cells: ["1.234"] });
        expect(back.cells[0]).not.toBe("1234");
      }
  });

  it("typed text is the user's: its mark does not outlive an edit, a paste or a removed column", () => {
    const stored1 = readCell("decimal", "1.234", "de", { stored: true });
    const row = writeCell(writeCell(newRow(2), 0, stored1), 1, stored1);
    expect(row.stored).toEqual([0, 1]);
    // Edited to the very same characters: the user's text now.
    const edited = writeCell(row, 1, readCell("string", "1.234", "de"));
    expect(edited.stored).toEqual([0]);
    const pasted = pasteIntoRows(
      [row],
      [
        { id: "a", name: "A", type: "string", nullable: true },
        { id: "b", name: "B", type: "string", nullable: true },
      ],
      { row: 0, column: 0 },
      [["1.234", "1.234"]],
      "de",
    ).rows[0]!;
    expect(pasted.stored).toBeUndefined();
    expect(writeCell(row, 0, readCell("string", "", "de")).stored).toEqual([1]);
  });

  it("the row's size and the payload build a row's values with one function: an empty key is \"\" in both", () => {
    const fields: DataField[] = [
      { id: "id", name: "ID", type: "string", nullable: true },
      { id: "v", name: "V", type: "integer", nullable: true },
    ];
    const row = writeCell(newRow(2), 1, readCell("integer", "5", "en"));
    const sized = recordValues(fields, [0], row);
    const sent = referencePayload({
      initial: undefined,
      key: "reference_property",
      name: "Property",
      version: 1,
      keyFields: ["id"],
      retentionDays: null,
      fields,
      rows: [row],
    }).records[0]!.values;
    expect(sized).toEqual(sent);
    expect(sized).toEqual({ id: "", v: 5 });
  });
});
