/**
 * The column rule as a property, for columns the sequence test does not
 * write: values in mixed notations, either answer to the field's question
 * (also the wrong one), a later block after an answer, evidence edited
 * or removed before ambiguous text arrives (#1181), and dates. Data comes
 * as a pasted table, a pasted block, or a loaded Text column given a type.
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
import {
  pasteBlock,
  removeRows,
  retypeColumn,
  typeCell,
} from "./reference-column";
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
      fields,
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

  it.each(["number", "decimal"] as const)(
    "a %s column: evidence edited, cleared, pasted over or removed, then ambiguous text arrives (#1181)",
    (type) => {
      let reopened = 0;
      let answeredRuns = 0;
      for (const locale of NOTATIONS) {
        const next = random(locale === "de" ? 41 : 42);
        const ambiguous = () =>
          String(1 + Math.floor(next() * 999)) +
          (next() < 0.5 ? "," : ".") +
          String(Math.floor(next() * 1000)).padStart(3, "0");
        for (let run = 0; run < 400; run++) {
          // Two to six values: ambiguous ones beside any notation and shape.
          const texts = Array.from(
            { length: 2 + Math.floor(next() * 5) },
            () =>
              next() < 0.5
                ? ambiguous()
                : written(
                    {
                      ...generated(next, 1)[0]!,
                      whole: String(1 + Math.floor(next() * 99)),
                    },
                    next() < 0.5 ? "de" : "en",
                    shape(next),
                  ),
          );
          let state = enter([...texts, "", ""], type, "block", locale);
          const before = readingQuestion(
            state.fields[1]!,
            1,
            state.rows,
            state.pasted,
            locale,
          );
          if (next() < 0.5) {
            const options = answered(state, locale);
            const pick = options[Math.floor(next() * options.length)];
            if (pick) {
              state = pick;
              answeredRuns++;
            }
          }
          // What each row holds now: an original text, or a whole number
          // typed or pasted over it.
          const holds = new Map(
            state.rows.map((row, index) => [row.key, texts[index] ?? ""]),
          );
          const original = new Set(
            state.rows.slice(0, texts.length).map((row) => row.key),
          );
          // The evidence goes: each value with even odds, one at least.
          const keys = state.rows.slice(0, texts.length).map((row) => row.key);
          const gone = keys.filter((_, index) => index === 0 || next() < 0.5);
          for (const key of gone) {
            const at = state.rows.findIndex((row) => row.key === key);
            const how = Math.floor(next() * 4);
            const whole = String(1 + Math.floor(next() * 99));
            original.delete(key);
            const change =
              how === 3
                ? removeRows(
                    state.rows,
                    state.fields,
                    [at],
                    locale,
                    state.pasted,
                  )
                : how === 2
                  ? pasteBlock(
                      state.rows,
                      state.fields,
                      { row: at, column: 1 },
                      [[whole]],
                      locale,
                      state.pasted,
                    )
                  : typeCell(
                      state.rows,
                      state.fields,
                      { row: at, column: 1 },
                      how === 1 ? "" : whole,
                      locale,
                      state.pasted,
                    );
            state = { ...state, rows: change.rows, pasted: change.pasted };
            if (how === 3) holds.delete(key);
            else holds.set(key, how === 1 ? "" : whole);
          }
          const left = state.rows.map((row) => holds.get(row.key)!);
          const leftOriginal = state.rows
            .filter((row) => original.has(row.key))
            .map((row) => holds.get(row.key)!);
          const standing = state.pasted.chosen.v?.decimalSeparator;
          // An answer stands only while text it was given for is left:
          // text the two notations read as different numbers.
          if (standing)
            expect(
              left.some((text) => {
                const [de, en] = [meant(text, "de"), meant(text, "en")];
                return de !== null && en !== null && de !== en;
              }),
            ).toBe(true);
          const notation = (separator: "," | "." | undefined) =>
            separator ? SEPARATOR[separator] : undefined;
          const expectLeft = standing
            ? left.map((text) => meant(text, notation(standing)!))
            : allowed(left, NOTATIONS, meant, undefined);
          check(
            state,
            left,
            expectLeft,
            savedNumber,
            `page ${locale}, removed`,
          );
          // The line never claims a reading the text left does not say.
          const now = readingQuestion(
            state.fields[1]!,
            1,
            state.rows,
            state.pasted,
            locale,
          );
          if (now?.byValues) {
            const inUse = notation(now.answers[0].reading.decimalSeparator);
            const all = (reading: Notation) =>
              leftOriginal.every((text) => meant(text, reading) !== null);
            expect(
              inUse && all(inUse) && !all(inUse === "de" ? "en" : "de"),
            ).toBe(true);
          }
          if (before?.byValues && now && !now.answered) reopened++;

          // Ambiguous text arrives in the spare rows: one value typed or
          // pasted, or a block of two.
          const spare = state.rows.findIndex((row) => !keys.includes(row.key));
          const arriving =
            next() < 0.4 ? [ambiguous(), ambiguous()] : [ambiguous()];
          const mode =
            arriving.length > 1 ? "block" : next() < 0.5 ? "typed" : "pasted";
          const after =
            mode === "typed"
              ? typeCell(
                  state.rows,
                  state.fields,
                  { row: spare, column: 1 },
                  arriving[0]!,
                  locale,
                  state.pasted,
                )
              : pasteBlock(
                  state.rows,
                  state.fields,
                  { row: spare, column: 1 },
                  arriving.map((text) => [text]),
                  locale,
                  state.pasted,
                );
          const arrived: State = {
            ...state,
            rows: after.rows,
            pasted: after.pasted,
          };
          const newKeys = arrived.rows
            .slice(spare, spare + arriving.length)
            .map((row) => row.key);
          arriving.forEach((text, index) => holds.set(newKeys[index]!, text));
          const all = arrived.rows.map((row) => holds.get(row.key) ?? "");
          const isNew = (key: string) => newKeys.includes(key);
          const settledLeft = (() => {
            const fits = (reading: Notation) =>
              left.every((text) => !text || meant(text, reading) !== null);
            return fits("de") !== fits("en")
              ? fits("de")
                ? "de"
                : "en"
              : undefined;
          })();
          // Ambiguous text never joins an answer: the answer ends, the
          // text it read keeps its value, and the new text is read with
          // what the answer left marked (it no longer reads that text).
          const marked = new Set(
            state.rows
              .filter((row) => row.unread?.includes(1))
              .map((row) => row.key),
          );
          const kept = (key: string) =>
            !isNew(key) && !marked.has(key) && !!holds.get(key);
          const rest = arrived.rows.filter((row) => !kept(row.key));
          const restAllowed = allowed(
            rest.map((row) => holds.get(row.key) ?? ""),
            NOTATIONS,
            meant,
            undefined,
          );
          const expectAll = standing
            ? arrived.rows.map((row) =>
                kept(row.key)
                  ? meant(holds.get(row.key)!, notation(standing)!)
                  : restAllowed[rest.indexOf(row)]!,
              )
            : mode === "block"
              ? allowed(all, NOTATIONS, meant, undefined)
              : arrived.rows.map((row, index) =>
                  !isNew(row.key)
                    ? (expectLeft[
                        state.rows.findIndex((old) => old.key === row.key)
                      ] ?? null)
                    : // One value: in the page's notation, unless the column
                      // reads the other way, where it may only be marked.
                      settledLeft && settledLeft !== locale
                      ? null
                      : meant(all[index]!, locale),
                );
          check(
            arrived,
            all,
            expectAll,
            savedNumber,
            `page ${locale}, ${standing ? "answered" : "unanswered"}, then ${mode} ${arriving.join(" ")}`,
          );
        }
      }
      // Evidence removal reopened a settled column often enough, and
      // answers were in play.
      expect(reopened).toBeGreaterThan(20);
      expect(answeredRuns).toBeGreaterThan(100);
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
