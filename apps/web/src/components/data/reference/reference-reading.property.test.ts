/**
 * The reference editor's invariant, as a property over generated values
 * and every short sequence of the actions that read a cell: after each
 * action a cell either holds exactly the number that was entered, or it
 * is marked and Save is blocked. It never holds another number.
 *
 * Values: thousands to millions, 0 to 4 decimals, negatives, plus the
 * values of the reviews (1.234, 1.000, 1.085, 0.5). Entered as a user of
 * the page's language types them (with and without thousands separators),
 * or, for "Paste a table", in one notation per column (German or
 * English, in either language's page).
 */
import { describe, expect, it } from "vitest";
import type { DataField, DataType, Locale } from "@netrics/domain";
import { referenceCellValue } from "@/lib/data-editing";
import {
  answerReading,
  forgetPasted,
  importPasted,
  readingQuestion,
  retypeColumn,
  type Pasted,
} from "./reference-import";
import {
  cellProblems,
  pasteIntoRows,
  recordValues,
  referencePayload,
  valueProblem,
} from "./reference-logic";
import {
  newRow,
  readCell,
  writeCell,
  type ReferenceRow,
} from "./reference-reading";

type Notation = "de" | "en";
type Want = { negative: boolean; whole: string; fraction: string };

/** A small seeded generator (mulberry32): the same values on every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMED: Want[] = [
  "1.234",
  "1.000",
  "1.085",
  "-2.250",
  "0.5",
  "1234.5",
].map((text) => {
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  return { negative: text.startsWith("-"), whole: whole!, fraction };
});

function generated(seed: number, count: number): Want[] {
  const next = random(seed);
  return Array.from({ length: count }, () => {
    const digits = 1 + Math.floor(next() * 7);
    const whole = String(Math.floor(next() * 10 ** digits));
    const places = Math.floor(next() * 5);
    const fraction = Array.from({ length: places }, () =>
      Math.floor(next() * 10),
    ).join("");
    return { negative: next() < 0.25, whole, fraction };
  });
}

/** The value in stored notation: -1234.50. */
const stored = (want: Want) =>
  (want.negative ? "-" : "") +
  want.whole +
  (want.fraction ? "." + want.fraction : "");

/** As a person writes it: 1.234,5 or 1234,5 in German, 1,234.5 in English. */
function written(want: Want, notation: Notation, grouped: boolean) {
  const [decimal, group] = notation === "de" ? [",", "."] : [".", ","];
  const whole = grouped
    ? want.whole.replace(/\B(?=(\d{3})+$)/g, group)
    : want.whole;
  return (
    (want.negative ? "-" : "") +
    whole +
    (want.fraction ? decimal + want.fraction : "")
  );
}

/** A number without leading and trailing zeros: 1.50 and 1.5 are equal. */
function canonical(text: string): string | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const whole = match[2]!.replace(/^0+(?=\d)/, "");
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  const zero = /^0*$/.test(whole + fraction);
  return (
    (match[1] && !zero ? "-" : "") + whole + (fraction ? "." + fraction : "")
  );
}

type Target = { type: DataType; scale?: number };
const TARGETS: Record<string, Target> = {
  text: { type: "string" },
  integer: { type: "integer" },
  number: { type: "number" },
  decimal2: { type: "decimal", scale: 2 },
  decimal: { type: "decimal" },
};
type Action = keyof typeof TARGETS | "type" | "block" | "table" | "answer";
const ACTIONS: Action[] = [
  ...Object.keys(TARGETS),
  "type",
  "block",
  "table",
  "answer",
];

type State = {
  fields: DataField[];
  rows: ReferenceRow[];
  pasted: Pasted | null;
  /** The text each row's value was last entered as. */
  entered: string[];
};

/** One run: the page's language, the pasted table's notation, the values. */
type Run = {
  locale: Locale;
  notation: Notation;
  wants: Want[];
  /** Which values are written with thousands separators. */
  grouped: boolean[];
};

function start(run: Run, target: Target): State {
  return {
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "v", name: "V", nullable: true, ...target },
    ],
    rows: run.wants.map((_, index) =>
      writeCell(newRow(2), 0, { text: `r${index}`, read: true, stored: false }),
    ),
    pasted: null,
    entered: run.wants.map(() => ""),
  };
}

/** The editor's own steps, as use-reference-editor.ts takes them. */
function act(state: State, action: Action, run: Run): State {
  const field = state.fields[1]!;
  const typed = run.wants.map((want, index) =>
    written(want, run.locale, run.grouped[index]!),
  );
  const touched = () =>
    forgetPasted(
      state.pasted,
      new Map(state.rows.map((row) => [row.key, [1]])),
    );
  switch (action) {
    case "type":
      return {
        ...state,
        rows: state.rows.map((row, index) =>
          writeCell(row, 1, readCell(field.type, typed[index]!, run.locale)),
        ),
        pasted: touched(),
        entered: typed,
      };
    case "block":
      return {
        ...state,
        rows: pasteIntoRows(
          state.rows,
          state.fields,
          { row: 0, column: 1 },
          typed.map((text) => [text]),
          run.locale,
        ).rows,
        pasted: touched(),
        entered: typed,
      };
    case "table": {
      const texts = run.wants.map((want, index) =>
        written(want, run.notation, run.grouped[index]!),
      );
      const result = importPasted(
        ["ID\tV", ...texts.map((text, index) => `r${index}\t${text}`)].join(
          "\n",
        ),
        run.locale,
        state.fields,
      )!;
      return { ...result, entered: texts };
    }
    case "answer": {
      const question = readingQuestion(
        field,
        1,
        state.rows,
        state.pasted,
        run.locale,
      );
      if (!question || !state.pasted) return state;
      // The user answers truthfully: the notation the table was written in.
      const answer = question.answers.find(
        ({ reading }) =>
          reading.decimalSeparator === (run.notation === "de" ? "," : "."),
      )!;
      return {
        ...state,
        ...answerReading(
          state.rows,
          1,
          field,
          answer.reading,
          run.locale,
          state.pasted,
        ),
      };
    }
    default: {
      const target = TARGETS[action]!;
      const next =
        target.type === field.type
          ? { rows: state.rows, pasted: state.pasted }
          : retypeColumn(
              state.rows,
              1,
              field,
              target.type,
              run.locale,
              state.pasted,
            );
      return {
        ...state,
        ...next,
        fields: [
          state.fields[0]!,
          { id: "v", name: "V", nullable: true, ...target },
        ],
      };
    }
  }
}

/** What is wrong after a step, or null: the invariant itself. */
function violation(state: State, run: Run): string | null {
  const field = state.fields[1]!;
  let marks = 0;
  for (const [index, row] of state.rows.entries()) {
    const text = row.cells[1] ?? "";
    if (row.unread?.includes(1) || valueProblem(field, text, false)) {
      marks++;
      continue;
    }
    const want = canonical(stored(run.wants[index]!));
    const saved = referenceCellValue(field.type, text, true);
    const same =
      field.type === "string"
        ? // Text keeps the user's text, or the stored form of the value.
          saved === state.entered[index] || canonical(String(saved)) === want
        : canonical(String(saved)) === want &&
          (field.type === "decimal"
            ? typeof saved === "string"
            : typeof saved === "number");
    if (!same)
      return `row ${index}: entered ${state.entered[index]} (${want}), saves ${JSON.stringify(saved)} as ${field.type}, unmarked`;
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
        // The same beside values that settle the reading.
        [...NAMED, ...generated(seed * 7, 4)],
        generated(seed * 13, 8),
      ];
      for (const wants of sets)
        out.push({
          locale,
          notation,
          wants,
          grouped: wants.map(() => next() < 0.4),
        });
    }
  return out;
}

/** Actions after the entry. */
const DEPTH = 3;

describe("reference editor: no path stores another number than the one entered", () => {
  const entries: Action[] = ["type", "block", "table"];
  for (const [name, target] of Object.entries(TARGETS))
    it(`a ${name} field: every entry, then every sequence of up to three actions, in de and en`, () => {
      let checked = 0;
      // Every sequence, as a tree: each state is checked once.
      const visit = (state: State, run: Run, steps: Action[]) => {
        const wrong = violation(state, run);
        if (wrong)
          throw new Error(
            `${wrong}\n  page ${run.locale}, table notation ${run.notation}, field ${name}, after ${steps.join(" → ")}`,
          );
        checked++;
        if (steps.length > DEPTH) return;
        for (const action of ACTIONS)
          visit(act(state, action, run), run, [...steps, action]);
      };
      for (const run of runs())
        for (const entry of entries)
          visit(act(start(run, target), entry, run), run, [entry]);
      expect(checked).toBe(runs().length * entries.length * (1 + 9 + 81 + 729));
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
          null,
        ).rows;
        expect(text[0]!.cells[0]).toBe("1.234");
        const back = retypeColumn(
          text,
          0,
          { id: "v", name: "V", type: "string", nullable: true },
          type,
          locale,
          null,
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
