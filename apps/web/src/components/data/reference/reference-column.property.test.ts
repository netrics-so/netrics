/**
 * The column rule as a property, for columns the sequence test does not
 * write: values in mixed notations, either answer to the field's question
 * (also the wrong one), a later block after an answer, and dates. Data
 * comes as a pasted table, a pasted block, or a loaded Text column given a
 * type. Sequences of edits in any order are reference-model.property.test.ts.
 *
 * The oracle is the tests' own reading (`meant`, `meantDate`). An
 * unmarked cell must hold what its text is in the notation the user
 * answered; without an answer, in the one notation that reads every
 * value of the column; and where that does not decide, its text must
 * have one meaning only. Anything else must be marked.
 */
import { describe, expect, it } from "vitest";
import type { DataField, DataType, Locale } from "@netrics/domain";
import { referenceCellValue } from "@/lib/data-editing";
import { importPasted, NO_PASTE, type Pasted } from "./reference-import";
import { pasteBlock, retypeColumn } from "./reference-column";
import { valueProblem } from "./reference-logic";
import {
  generated,
  meant,
  meantDate,
  random,
  savedNumber,
  shape,
  written,
  type Notation,
} from "./reference-property-kit";
import { answerReading, readingQuestion } from "./reference-question";
import { loadedRow, type ReferenceRow } from "./reference-reading";

type Entry = "table" | "block" | "text";
type State = { fields: DataField[]; rows: ReferenceRow[]; pasted: Pasted };

/** The texts as a column of `type`, by one of the three ways data comes. */
function enter(
  texts: string[],
  type: DataType,
  entry: Entry,
  locale: Locale,
): State {
  const fields: DataField[] = [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "v", name: "V", type, nullable: true },
  ];
  const empty = texts.map((_, index) => loadedRow(fields, { id: `r${index}` }));
  if (entry === "table") {
    const table = importPasted(
      ["ID\tV", ...texts.map((text, index) => `r${index}\t${text}`)].join("\n"),
      locale,
      { saved: fields, taken: [] },
    )!;
    return table;
  }
  if (entry === "block")
    return {
      fields,
      ...pasteBlock(
        empty,
        fields,
        { row: 0, column: 1 },
        texts.map((text) => [text]),
        locale,
        NO_PASTE,
      ),
    };
  const text: DataField = { ...fields[1]!, type: "string" };
  return {
    fields,
    ...retypeColumn(
      texts.map((value, index) =>
        loadedRow([fields[0]!, text], { id: `r${index}`, v: value }),
      ),
      1,
      text,
      type,
      locale,
      NO_PASTE,
    ),
  };
}

/** Each of the field's question's answers given, if it asks. */
function answered(state: State, locale: Locale): State[] {
  const field = state.fields[1]!;
  const question = readingQuestion(field, 1, state.rows, state.pasted, locale);
  return (question?.answers ?? []).map((answer) => ({
    ...state,
    ...answerReading(
      state.rows,
      1,
      field,
      answer.reading,
      locale,
      state.pasted,
    ),
  }));
}

/**
 * The rule, from the oracle's two readings of each text: what an
 * unmarked cell may hold. `said`: the reading the user answered.
 */
function allowed<Reading extends string>(
  texts: string[],
  readings: readonly [Reading, Reading],
  read: (text: string, reading: Reading) => string | null,
  said: Reading | undefined,
): (string | null)[] {
  const [a, b] = readings;
  const all = (reading: Reading) =>
    texts.every((text) => !text.trim() || read(text, reading) !== null);
  const settled = said ?? (all(a) !== all(b) ? (all(a) ? a : b) : undefined);
  return texts.map((text) => {
    const [first, second] = [read(text, a), read(text, b)];
    if (settled) return read(text, settled);
    // Nothing decides: only a text with one meaning may be read.
    return first !== null && second !== null && first !== second
      ? null
      : (first ?? second);
  });
}

function check(
  state: State,
  texts: string[],
  expected: (string | null)[],
  saved: (value: unknown) => string | null,
  where: string,
) {
  const field = state.fields[1]!;
  state.rows.forEach((row, index) => {
    const text = row.cells[1] ?? "";
    if (row.unread?.includes(1) || valueProblem(field, text, false)) return;
    const value = saved(referenceCellValue(field.type, text, true));
    if (value !== expected[index])
      throw new Error(
        `"${texts[index]}" in [${texts.join(" | ")}] saves ${value}, unmarked; the rule allows ${expected[index]} (${where})`,
      );
  });
}

const NOTATIONS = ["de", "en"] as const;
const SEPARATOR = { ",": "de", ".": "en" } as const;

describe("the column rule: values in mixed notations, and either answer", () => {
  it.each(["integer", "number", "decimal"] as const)(
    "a %s column never holds a number its text does not mean",
    (type) => {
      let columns = 0;
      let answers = 0;
      for (const locale of NOTATIONS)
        for (const entry of ["table", "block", "text"] as const) {
          const next = random(locale === "de" ? 11 : 12);
          for (let run = 0; run < 400; run++) {
            // Two to five values, each in its own notation and shape; one
            // column in three in a single notation.
            const one = next() < 0.33 ? NOTATIONS[run % 2]! : undefined;
            const texts = generated(next, 2 + Math.floor(next() * 4)).map(
              (value) =>
                written(
                  // Short enough for every type to hold exactly.
                  { ...value, whole: value.whole.slice(0, 7) },
                  one ?? (next() < 0.5 ? "de" : "en"),
                  shape(next),
                ),
            );
            const state = enter(texts, type, entry, locale);
            const where = `${entry}, page ${locale}`;
            check(
              state,
              texts,
              allowed(texts, NOTATIONS, meant, undefined),
              savedNumber,
              where,
            );
            for (const after of answered(state, locale)) {
              answers++;
              const said: Notation =
                SEPARATOR[after.pasted.chosen.v!.decimalSeparator as "," | "."];
              check(
                after,
                texts,
                allowed(texts, NOTATIONS, meant, said),
                savedNumber,
                `${where}, answered ${said}`,
              );
            }
            columns++;
          }
        }
      expect(columns).toBe(2400);
      // The question was asked, and answered both ways, often enough.
      expect(answers).toBeGreaterThan(300);
    },
  );

  it.each(["number", "decimal"] as const)(
    "a %s column: an answer, then a later block, which the answer never decides",
    (type) => {
      let ended = 0;
      let stood = 0;
      for (const locale of NOTATIONS) {
        const next = random(locale === "de" ? 31 : 32);
        for (let run = 0; run < 400; run++) {
          // Block 1: two or three values that read in two ways (1,234).
          const first = Array.from(
            { length: 2 + Math.floor(next() * 2) },
            () =>
              String(1 + Math.floor(next() * 999)) +
              (next() < 0.5 ? "," : ".") +
              String(Math.floor(next() * 1000)).padStart(3, "0"),
          );
          // Block 2, into new rows: any notation and shape; one block in
          // four holds only values that are the same either way.
          const plain = next() < 0.25;
          const second = generated(next, 2 + Math.floor(next() * 3)).map(
            (value) =>
              plain
                ? value.whole.slice(0, 5)
                : written(
                    { ...value, whole: value.whole.slice(0, 7) },
                    next() < 0.5 ? "de" : "en",
                    shape(next),
                  ),
          );
          const start = enter(first, type, "block", locale);
          for (const said of answered(start, locale)) {
            const how: Notation =
              SEPARATOR[said.pasted.chosen.v!.decimalSeparator as "," | "."];
            const other: Notation = how === "de" ? "en" : "de";
            const state: State = {
              fields: said.fields,
              ...pasteBlock(
                [
                  ...said.rows,
                  ...second.map((_, index) =>
                    loadedRow(said.fields, { id: `s${index}` }),
                  ),
                ],
                said.fields,
                { row: first.length, column: 1 },
                second.map((text) => [text]),
                locale,
                said.pasted,
              ),
            };
            // The rule, from the oracle: the answer stands for the new
            // block only if none of its values is another number in the
            // other notation; else the block is read on its own.
            const stands = second.every((text) => {
              const there = meant(text, other);
              return there === null || there === meant(text, how);
            });
            if (stands) stood++;
            else ended++;
            check(
              state,
              [...first, ...second],
              [
                // The text the answer was given for keeps its reading.
                ...first.map((text) => meant(text, how)),
                ...(stands
                  ? second.map((text) => meant(text, how))
                  : allowed(second, NOTATIONS, meant, undefined)),
              ],
              savedNumber,
              `page ${locale}, answered ${how}, the answer ${stands ? "stands" : "ends"}`,
            );
          }
        }
      }
      // Both outcomes were generated often.
      expect(ended).toBeGreaterThan(300);
      expect(stood).toBeGreaterThan(100);
    },
  );

  it("a date column never holds a day its text does not mean", () => {
    const ORDERS = ["dmy", "mdy"] as const;
    const pad = (value: number) => String(value).padStart(2, "0");
    let columns = 0;
    for (const locale of NOTATIONS)
      for (const entry of ["table", "block", "text"] as const) {
        const next = random(locale === "de" ? 21 : 22);
        for (let run = 0; run < 400; run++) {
          const texts = Array.from(
            { length: 2 + Math.floor(next() * 4) },
            () => {
              // Days up to 28 (and often up to 12, which fit either
              // order), in one of four ways of writing.
              const [d, m] = [
                1 + Math.floor(next() * (next() < 0.6 ? 12 : 28)),
                1 + Math.floor(next() * 12),
              ];
              const how = Math.floor(next() * 4);
              return how === 0
                ? `2026-${pad(m)}-${pad(d)}`
                : how === 1
                  ? `${pad(d)}.${pad(m)}.2026`
                  : how === 2
                    ? `${pad(d)}/${pad(m)}/2026`
                    : `${m}/${d}/2026`;
            },
          );
          const state = enter(texts, "date", entry, locale);
          const day = (value: unknown) =>
            typeof value === "string" ? value : null;
          const where = `${entry}, page ${locale}`;
          check(
            state,
            texts,
            allowed(texts, ORDERS, meantDate, undefined),
            day,
            where,
          );
          for (const after of answered(state, locale)) {
            const said = after.pasted.chosen.v!.dateOrder!;
            check(
              after,
              texts,
              allowed(texts, ORDERS, meantDate, said),
              day,
              `${where}, answered ${said}`,
            );
          }
          columns++;
        }
      }
    expect(columns).toBe(2400);
  });
});
