/**
 * The reference editor's reading as a model-based property (#1181
 * review): random sequences of what a user does to two number (or date)
 * columns, in any order, with ambiguous text arriving at any point:
 * type a value, paste a block of 1–3 rows over 1–2 columns, clear a cell,
 * undo and redo a cell's text (the grid's in-cell undo commits as
 * typing), add and remove rows, answer a field's question either way and
 * flip the "in use" switch.
 *
 * After every step the oracle checks the invariant itself, from the
 * cells' original text and what the field shows, sharing no code with
 * the reader (`meant`, `meantDate`):
 *
 *   every unmarked cell holds the value its original text means under
 *   the reading the field shows (its answer or the reading its values
 *   chose, else the page's notation), or the value its text has under
 *   every reading, or the value the user's last answer for the field
 *   gave it. Anything else must be marked.
 *
 * Seeded and bounded; a failure prints the sequence that led to it.
 * PROPERTY_SEEDS=n runs n seeds per case (default 4).
 */
import { describe, expect, it } from "vitest";
import type { DataField, Locale, TextReading } from "@netrics/domain";
import { referenceCellValue } from "@/lib/data-editing";
import { NO_PASTE, type Pasted } from "./reference-import";
import { pasteBlock, removeRows, typeCell } from "./reference-column";
import {
  meant,
  meantDate,
  random,
  savedNumber,
} from "./reference-property-kit";
import { answerReading, readingQuestion } from "./reference-question";
import { loadedRow, newRow, type ReferenceRow } from "./reference-reading";

type Kind = "number" | "date";
type Notation = "de" | "en" | "dmy" | "mdy";
type State = { rows: ReferenceRow[]; pasted: Pasted };

const SEEDS = Number(process.env.PROPERTY_SEEDS ?? 4);
const RUNS = 250;
const STEPS = 16;

const READINGS: Record<Kind, readonly [Notation, Notation]> = {
  number: ["de", "en"],
  date: ["dmy", "mdy"],
};
const page = (kind: Kind, locale: Locale): Notation =>
  kind === "number" ? locale : locale === "en" ? "mdy" : "dmy";
const notationOf = (reading: TextReading): Notation | undefined =>
  reading.decimalSeparator
    ? reading.decimalSeparator === ","
      ? "de"
      : "en"
    : reading.dateOrder;

/** What a text means under a notation, as the saved value would be. */
function means(kind: Kind, text: string, notation: Notation): string | null {
  const trimmed = text.trim();
  return kind === "number"
    ? meant(trimmed, notation as "de" | "en")
    : meantDate(trimmed, notation as "dmy" | "mdy");
}

/** Texts people write, many of them ambiguous. */
function writer(kind: Kind, next: () => number) {
  const int = (max: number) => Math.floor(next() * max);
  const pad = (value: number) => String(value).padStart(2, "0");
  return (): string => {
    const at = next();
    if (kind === "number") {
      const whole = 1 + int(998);
      const sep = next() < 0.5 ? "," : ".";
      const other = sep === "," ? "." : ",";
      if (at < 0.4) return `${whole}${sep}${pad(int(100))}${int(10)}`;
      if (at < 0.65) return `${whole}${sep}${1 + int(9)}`;
      if (at < 0.8) return String(int(500));
      if (at < 0.9) return `${whole}${other}${pad(int(100))}${int(10)}${sep}5`;
      return `-${whole}${sep}${int(10)}${int(10)}`;
    }
    const [d, m] = [1 + int(next() < 0.6 ? 12 : 28), 1 + int(12)];
    if (at < 0.55) return `${pad(d)}/${pad(m)}/2026`;
    if (at < 0.75) return `${d}/${m}/2026`;
    if (at < 0.9) return `${pad(d)}.${pad(m)}.2026`;
    return `2026-${pad(m)}-${pad(d)}`;
  };
}

function run(kind: Kind, locale: Locale, seed: number) {
  const next = random(seed);
  const text = writer(kind, next);
  const fields: DataField[] = [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "a", name: "A", type: kind, nullable: true },
    { id: "b", name: "B", type: kind, nullable: true },
  ];
  let state: State = {
    rows: Array.from({ length: 4 }, (_, index) =>
      loadedRow(fields, { id: `r${index}`, a: null, b: null }),
    ),
    pasted: NO_PASTE,
  };
  /**
   * The model: each cell's original text and its undo history; per field
   * the answer it shows; per cell the value an answer gave it that has
   * since visibly ended (the field no longer shows it), which stays the
   * user's until the cell is edited.
   */
  const texts = new Map<string, string>();
  const history = new Map<string, { list: string[]; at: number }>();
  const settled = new Map<string, string>();
  const standing = new Map<number, Notation>();
  const id = (key: string, column: number) => `${key}:${column}`;
  const log: string[] = [];

  const write = (key: string, column: number, value: string) => {
    texts.set(id(key, column), value);
    settled.delete(id(key, column));
  };
  const typeAt = (row: number, column: number, value: string) => {
    const key = state.rows[row]!.key;
    state = typeCell(
      state.rows,
      fields,
      { row, column },
      value,
      locale,
      state.pasted,
    );
    write(key, column, value);
  };
  const remember = (key: string, column: number, value: string) => {
    const entry = history.get(id(key, column)) ?? { list: [""], at: 0 };
    entry.list = [...entry.list.slice(0, entry.at + 1), value];
    entry.at = entry.list.length - 1;
    history.set(id(key, column), entry);
  };
  const saved = (row: ReferenceRow, column: number) => {
    const cell = row.cells[column] ?? "";
    return kind === "number"
      ? savedNumber(referenceCellValue("number", cell, true))
      : cell;
  };

  const answer = (column: number, which: 0 | 1, flip: boolean) => {
    const field = fields[column]!;
    const question = readingQuestion(
      field,
      column,
      state.rows,
      state.pasted,
      locale,
    );
    if (!question || question.answered !== flip) return false;
    const reading = question.answers[flip ? 1 : which].reading;
    state = {
      ...state,
      ...answerReading(
        state.rows,
        column,
        field,
        reading,
        locale,
        state.pasted,
      ),
    };
    return true;
  };

  const check = () => {
    for (const column of [1, 2]) {
      const field = fields[column]!;
      const question = readingQuestion(
        field,
        column,
        state.rows,
        state.pasted,
        locale,
      );
      const shown = question?.answered
        ? notationOf(question.answers[0].reading)!
        : page(kind, locale);
      // An answer the field showed and no longer shows has ended: what it
      // gave each cell stays, visibly so.
      const answer =
        question?.answered && !question.byValues ? shown : undefined;
      const ended = standing.get(column);
      if (ended && !answer)
        for (const row of state.rows) {
          const original = texts.get(id(row.key, column)) ?? "";
          if (!original.trim() || row.unread?.includes(column)) continue;
          const value = saved(row, column);
          if (value !== null && value === means(kind, original, ended))
            settled.set(id(row.key, column), value);
        }
      if (answer) standing.set(column, answer);
      else standing.delete(column);
      for (const row of state.rows) {
        const original = texts.get(id(row.key, column)) ?? "";
        if (!original.trim() || row.unread?.includes(column)) continue;
        const value = saved(row, column);
        const [one, two] = READINGS[kind].map((n) => means(kind, original, n));
        const allowed =
          one === two || one === null || two === null
            ? [one ?? two]
            : [
                means(kind, original, shown),
                settled.get(id(row.key, column)) ?? null,
              ];
        if (value === null || !allowed.includes(value))
          throw new Error(
            `${kind}, page ${locale}, seed ${seed}: “${original}” in ${field.name} saves ${value}, unmarked; ` +
              `the field shows ${question?.answered ? shown : "no reading"}, allowed ${JSON.stringify(allowed)}\n  ` +
              log.join("\n  "),
          );
      }
    }
  };

  const counts = { answers: 0, switches: 0, removals: 0, pastes: 0 };
  for (let step = 0; step < STEPS; step++) {
    const action = next();
    const rows = state.rows.length;
    const row = Math.floor(next() * rows);
    const column = next() < 0.5 ? 1 : 2;
    if (action < 0.25) {
      const value = text();
      log.push(`type “${value}” at ${row},${column}`);
      const key = state.rows[row]!.key;
      typeAt(row, column, value);
      remember(key, column, value);
    } else if (action < 0.5) {
      const height = 1 + Math.floor(next() * 3);
      const width = column === 1 && next() < 0.4 ? 2 : 1;
      const block = Array.from({ length: height }, () =>
        Array.from({ length: width }, () => text()),
      );
      log.push(`paste ${JSON.stringify(block)} at ${row},${column}`);
      const result = pasteBlock(
        state.rows,
        fields,
        { row, column },
        block,
        locale,
        state.pasted,
      );
      state = { rows: result.rows, pasted: result.pasted };
      block.forEach((values, offset) =>
        values.forEach((value, j) => {
          const key = state.rows[row + offset]!.key;
          write(key, column + j, value);
          remember(key, column + j, value);
        }),
      );
      counts.pastes++;
    } else if (action < 0.58) {
      log.push(`clear ${row},${column}`);
      const key = state.rows[row]!.key;
      typeAt(row, column, "");
      remember(key, column, "");
    } else if (action < 0.66) {
      const key = state.rows[row]!.key;
      const entry = history.get(id(key, column));
      const back = next() < 0.6;
      if (
        !entry ||
        (back ? entry.at === 0 : entry.at === entry.list.length - 1)
      )
        continue;
      entry.at += back ? -1 : 1;
      const value = entry.list[entry.at]!;
      log.push(`${back ? "undo" : "redo"} at ${row},${column} → “${value}”`);
      typeAt(row, column, value);
    } else if (action < 0.74) {
      if (rows <= 1) continue;
      log.push(`remove row ${row}`);
      state = removeRows(state.rows, fields, [row], locale, state.pasted);
      counts.removals++;
    } else if (action < 0.78) {
      log.push("add a row");
      state = { ...state, rows: [...state.rows, newRow(fields.length)] };
    } else if (action < 0.9) {
      // The field that asks (either, if both do).
      const which = next() < 0.5 ? 0 : 1;
      const asked = [column, 3 - column].find((at) => answer(at, which, false));
      if (asked) {
        log.push(`answer ${asked} with answer ${which}`);
        counts.answers++;
      }
    } else {
      const flipped = [column, 3 - column].find((at) => answer(at, 0, true));
      if (flipped) {
        log.push(`switch ${flipped}`);
        counts.switches++;
      }
    }
    check();
  }
  return counts;
}

describe("the reference editor's reading, as a model (#1181 review)", () => {
  it.each(
    (["number", "date"] as const).flatMap((kind) =>
      (["en", "de"] as const).map((locale) => [kind, locale] as const),
    ),
  )(
    "%s fields on a page in %s: no unmarked cell holds a value its text does not mean under the shown reading",
    (kind, locale) => {
      const total = { answers: 0, switches: 0, removals: 0, pastes: 0 };
      for (let seed = 1; seed <= SEEDS; seed++)
        for (let index = 0; index < RUNS; index++) {
          const counts = run(
            kind,
            locale,
            seed * 10_000 +
              index +
              (kind === "date" ? 500 : 0) +
              (locale === "de" ? 1_000_000 : 0),
          );
          for (const key of Object.keys(total) as (keyof typeof total)[])
            total[key] += counts[key];
        }
      // The sequences reach answers, switches and removals often.
      expect(total.answers).toBeGreaterThan(60 * SEEDS);
      expect(total.switches).toBeGreaterThan(20 * SEEDS);
      expect(total.removals).toBeGreaterThan(160 * SEEDS);
    },
  );
});
