/**
 * The reference editor's reading as a model-based property (#1181
 * review and re-review): random sequences of what a user does to two
 * number (or date) fields, in any order, with ambiguous text arriving at
 * any point: type a value, paste a block of 1–3 rows over 1–2 columns,
 * clear a cell, undo and redo a cell's text (the grid's in-cell undo
 * commits as typing), add and remove rows, answer a field's question
 * either way, flip the "in use" switch, change a field's type, remove a
 * field (another takes its place), import a table over the rows, and
 * save then reload. An imported table's columns are the fields' names,
 * names seen before and new ones, in any order, so a table is pasted
 * over a table pasted (and saved) before, and a field removed after an
 * import (#1206).
 *
 * After every step the oracle checks two things, from the cells'
 * original text, what the fields show and the step itself, sharing no
 * code with the reader (`meant`, `meantDate`):
 *
 * - State: every unmarked cell holds the value its original text means
 *   under the reading its field shows (its answer or the reading its
 *   values chose, else the page's notation), or the value its text has
 *   under every reading, or the value an answer the field no longer
 *   shows gave it.
 * - Transition (R1, R6): a cell the step did not write holds the value
 *   it last had while unmarked (what the user last saw) or is marked,
 *   unless the step was the user's own act on its field's reading (an
 *   answer, the switch, a type change). A mark exempts it only while it
 *   lasts.
 *
 * - Integrity (#1206): no two fields share an id, every row has one cell
 *   per field, and an imported column that matches no saved field by
 *   name gets an id the table never had.
 *
 * Seeded and bounded; a failure prints the sequence that led to it.
 * PROPERTY_SEEDS=n runs n seeds per case (default 4).
 */
import { describe, expect, it } from "vitest";
import type { DataField, DataType, Locale, TextReading } from "@netrics/domain";
import { newDataId, referenceCellValue } from "@/lib/data-editing";
import { importPasted, NO_PASTE, type Pasted } from "./reference-import";
import {
  pasteBlock,
  removeColumn,
  removeRows,
  retypeColumn,
  typeCell,
} from "./reference-column";
import {
  meant,
  meantDate,
  random,
  savedNumber,
} from "./reference-property-kit";
import { tableIntegrity } from "./reference-logic";
import { answerReading, readingQuestion } from "./reference-question";
import { loadedRow, newRow, type ReferenceRow } from "./reference-reading";

type Kind = "number" | "date";
type Notation = "de" | "en" | "dmy" | "mdy";

const SEEDS = Number(process.env.PROPERTY_SEEDS ?? 4);
const RUNS = Number(process.env.PROPERTY_RUNS ?? 250);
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

/** Which actions a run may take (the transition check alone, or all). */
type Options = { actions: "basic" | "all"; transitions: boolean };

function run(kind: Kind, locale: Locale, seed: number, options: Options) {
  const next = random(seed);
  const text = writer(kind, next);
  let fields: DataField[] = [
    { id: "id", name: "ID", type: "string", nullable: false },
    { id: "a", name: "A", type: kind, nullable: true },
    { id: "b", name: "B", type: kind, nullable: true },
  ];
  let rows: ReferenceRow[] = Array.from({ length: 4 }, (_, index) =>
    loadedRow(fields, { id: `r${index}`, a: null, b: null }),
  );
  let pasted: Pasted = NO_PASTE;
  /** The fields as last saved, and every id the table has had. */
  let savedFields = fields;
  const had = new Set(fields.map((f) => f.id));
  /** Names of value columns seen so far, for later imports. */
  const seenNames = new Set(["A", "B"]);
  let imported = false;
  /**
   * The model, by row key and field id: each cell's original text (or
   * that it holds a stored value, after a reload), its undo history, the
   * values an answer the field showed gave its cells, and the value an
   * answer that has since ended gave a cell (the user's until edited).
   */
  const texts = new Map<string, string>();
  const stored = new Set<string>();
  const history = new Map<string, { list: string[]; at: number }>();
  const settled = new Map<string, string>();
  const standing = new Map<
    string,
    { notation: Notation; values: Map<string, string> }
  >();
  const id = (key: string, field: string) => `${key}:${field}`;
  const log: string[] = [];
  let names = 2;

  const valueFields = () => fields.slice(1);
  const columnOf = (fieldId: string) =>
    fields.findIndex((f) => f.id === fieldId);
  const write = (key: string, fieldId: string, value: string) => {
    texts.set(id(key, fieldId), value);
    stored.delete(id(key, fieldId));
    settled.delete(id(key, fieldId));
  };
  const remember = (key: string, fieldId: string, value: string) => {
    const entry = history.get(id(key, fieldId)) ?? { list: [""], at: 0 };
    entry.list = [...entry.list.slice(0, entry.at + 1), value];
    entry.at = entry.list.length - 1;
    history.set(id(key, fieldId), entry);
  };
  /** The value a cell saves, or null when it is marked or empty. */
  const saved = (row: ReferenceRow, column: number): string | null => {
    const cell = row.cells[column] ?? "";
    if (!cell || row.unread?.includes(column)) return null;
    const type = fields[column]!.type;
    if (type === "string") return `text:${cell}`;
    return kind === "number"
      ? savedNumber(referenceCellValue(type, cell, true))
      : cell;
  };

  const answer = (column: number, which: 0 | 1, flip: boolean) => {
    const field = fields[column]!;
    if (field.type !== kind) return false;
    const question = readingQuestion(field, column, rows, pasted, locale);
    if (!question || question.answered !== flip) return false;
    const reading = question.answers[flip ? 1 : which].reading;
    ({ rows, pasted } = answerReading(
      rows,
      column,
      field,
      reading,
      locale,
      pasted,
    ));
    return true;
  };

  const fail = (message: string) => {
    throw new Error(
      `${kind}, page ${locale}, seed ${seed}: ${message}\n  ${log.join("\n  ")}`,
    );
  };

  /** No two fields share an id; every row has one cell per field. */
  const checkIntegrity = () => {
    const problem = tableIntegrity(fields, rows);
    if (problem) fail(`fields and cells disagree: ${JSON.stringify(problem)}`);
    for (const f of fields) had.add(f.id);
  };

  const checkState = () => {
    for (const field of valueFields()) {
      const column = columnOf(field.id);
      if (field.type !== kind) continue;
      const question = readingQuestion(field, column, rows, pasted, locale);
      const shown = question?.answered
        ? notationOf(question.answers[0].reading)!
        : page(kind, locale);
      // An answer the field showed and no longer shows has ended: the
      // values it gave the cells it read (as they were while it stood)
      // stay, visibly so.
      const answer =
        question?.answered && !question.byValues ? shown : undefined;
      const ended = standing.get(field.id);
      if (ended && answer !== ended.notation)
        for (const [cell, value] of ended.values) settled.set(cell, value);
      const values = new Map<string, string>();
      for (const row of rows) {
        const cell = id(row.key, field.id);
        const original = texts.get(cell) ?? "";
        const value = saved(row, column);
        if (!original.trim() || value === null) continue;
        if (stored.has(cell)) continue;
        const [one, two] = READINGS[kind].map((n) => means(kind, original, n));
        const allowed =
          one === two || one === null || two === null
            ? [one ?? two]
            : [means(kind, original, shown), settled.get(cell) ?? null];
        if (!allowed.includes(value))
          fail(
            `“${original}” in ${field.name} saves ${value}, unmarked; the field shows ${question?.answered ? shown : "no reading"}, allowed ${JSON.stringify(allowed)}`,
          );
        if (answer && value === means(kind, original, answer))
          values.set(cell, value);
      }
      if (answer) standing.set(field.id, { notation: answer, values });
      else standing.delete(field.id);
    }
  };

  /**
   * R6: the value each cell last had while unmarked, what the user last
   * saw. A cell the step did not write, on a field the user did not act
   * on (answer, switch, type change), may be marked, or hold that value;
   * never another one. A mark exempts it only while it lasts.
   */
  const lastSeen = new Map<string, string>();
  const checkTransition = (written: Set<string>, acted: Set<string>) => {
    for (const row of rows)
      for (const field of valueFields()) {
        const cell = id(row.key, field.id);
        const now = saved(row, columnOf(field.id));
        const own = written.has(cell) || acted.has(field.id);
        const seen = lastSeen.get(cell);
        if (!own && now !== null && seen !== undefined && now !== seen)
          fail(
            `“${texts.get(cell) ?? ""}” in ${field.name} last seen as ${seen} is now ${now}, unmarked, without being edited or answered`,
          );
        if (now !== null) lastSeen.set(cell, now);
        else if (own) lastSeen.delete(cell);
      }
  };

  const counts: Record<string, number> = {};
  const count = (name: string) => (counts[name] = (counts[name] ?? 0) + 1);
  for (let step = 0; step < STEPS; step++) {
    const written = new Set<string>();
    const acted = new Set<string>();
    const action = next();
    const row = Math.floor(next() * rows.length);
    const column = next() < 0.5 ? 1 : 2;
    const fieldId = fields[column]!.id;
    const extra = options.actions === "all" ? next() : 1;
    const typeAt = (at: number, value: string) => {
      const key = rows[at]!.key;
      ({ rows, pasted } = typeCell(
        rows,
        fields,
        { row: at, column },
        value,
        locale,
        pasted,
      ));
      write(key, fieldId, value);
      written.add(id(key, fieldId));
    };
    if (extra < 0.04) {
      // Change a field's type: to its sibling, or to Text and back.
      const field = fields[column]!;
      const round = kind === "date" || next() < 0.5;
      const to: DataType[] = round
        ? ["string", kind]
        : [field.type === "number" ? "decimal" : "number"];
      for (const type of to) {
        const current = fields[column]!;
        ({ rows, pasted } = retypeColumn(
          rows,
          column,
          current,
          type,
          locale,
          pasted,
        ));
        fields = fields.map((f) => (f.id === current.id ? { ...f, type } : f));
      }
      log.push(`type of ${field.name} → ${to.join(" → ")}`);
      acted.add(field.id);
      count("typeChanges");
    } else if (extra < 0.08) {
      // Remove a field (as the editor does); a new, empty one takes its
      // place at the end.
      const field = fields[column]!;
      ({ fields, rows, pasted } = removeColumn(
        { fields, rows, pasted, keyFields: [] },
        column,
      ));
      let fresh = newDataId();
      while (had.has(fresh)) fresh = newDataId();
      const added: DataField = {
        id: fresh,
        name: `C${++names}`,
        type: kind,
        nullable: true,
      };
      fields = [...fields, added];
      rows = rows.map((r) => ({ ...r, cells: [...r.cells, ""] }));
      seenNames.add(added.name);
      log.push(`remove field ${field.name}, add ${added.name}`);
      count("fieldRemovals");
      if (imported) count("removalsAfterImport");
    } else if (extra < 0.15) {
      // Import a table over the rows: everything is new. Its two value
      // columns are named like a field, like a column seen before, or
      // new, in any order (a column added in front, one replaced).
      const pool = [
        ...new Set([...valueFields().map((f) => f.name), ...seenNames]),
      ];
      const pick = (): string =>
        next() < 0.3 ? `N${++names}` : pool[Math.floor(next() * pool.length)]!;
      const first = pick();
      let second = pick();
      while (second === first) second = `N${++names}`;
      seenNames.add(first).add(second);
      const lines = Array.from({ length: 1 + Math.floor(next() * 3) }, (_, i) =>
        [`r${i}`, text(), text()].join("\t"),
      );
      const header = ["ID", first, second].join("\t");
      const table = [header, ...lines].join("\n");
      const before = new Set(had);
      const result = importPasted(table, locale, {
        saved: savedFields,
        taken: had,
      });
      if (!result) continue;
      log.push(`import ${header} ${JSON.stringify(lines)}`);
      // A column named like no saved field has an id the table never had.
      for (const f of result.fields)
        if (!savedFields.some((old) => old.name === f.name) && before.has(f.id))
          fail(`imported column ${f.name} got the id ${f.id} the table had`);
      if (savedFields.some((f) => !["id", "a", "b"].includes(f.id)))
        count("importsOverImported");
      fields = result.fields;
      rows = result.rows;
      pasted = result.pasted;
      texts.clear();
      stored.clear();
      history.clear();
      settled.clear();
      standing.clear();
      lastSeen.clear();
      rows.forEach((r, i) =>
        lines[i]!.split("\t")
          .slice(1)
          .forEach((value, j) => write(r.key, fields[j + 1]!.id, value)),
      );
      count("imports");
      imported = true;
      checkIntegrity();
      checkState();
      continue;
    } else if (extra < 0.23) {
      // Save, then reload: only when nothing is marked (Save refuses).
      if (rows.some((r) => r.unread?.length)) continue;
      log.push("save and reload");
      const reloaded = rows.map((r) =>
        loadedRow(
          fields,
          Object.fromEntries(
            fields.map((f, at) => [
              f.id,
              referenceCellValue(f.type, r.cells[at] ?? "", true),
            ]),
          ),
        ),
      );
      const moved = new Map(rows.map((r, i) => [r.key, reloaded[i]!.key]));
      for (const r of rows)
        for (const f of valueFields()) {
          const now = id(moved.get(r.key)!, f.id);
          texts.set(now, texts.get(id(r.key, f.id)) ?? "");
          stored.add(now);
        }
      const previous = [...lastSeen];
      lastSeen.clear();
      for (const [cell, value] of previous) {
        const [key, f] = cell.split(":") as [string, string];
        const to = moved.get(key);
        if (to) lastSeen.set(id(to, f), value);
      }
      rows = reloaded;
      savedFields = fields;
      pasted = NO_PASTE;
      history.clear();
      settled.clear();
      standing.clear();
      count("reloads");
    } else if (action < 0.25) {
      const value = text();
      log.push(`type “${value}” at ${row},${fields[column]!.name}`);
      typeAt(row, value);
      remember(rows[row]!.key, fieldId, value);
    } else if (action < 0.5) {
      const height = 1 + Math.floor(next() * 3);
      const width = column === 1 && next() < 0.4 ? 2 : 1;
      const block = Array.from({ length: height }, () =>
        Array.from({ length: width }, () => text()),
      );
      log.push(
        `paste ${JSON.stringify(block)} at ${row},${fields[column]!.name}`,
      );
      const result = pasteBlock(
        rows,
        fields,
        { row, column },
        block,
        locale,
        pasted,
      );
      rows = result.rows;
      pasted = result.pasted;
      block.forEach((values, offset) =>
        values.forEach((value, j) => {
          const key = rows[row + offset]!.key;
          const target = fields[column + j]!.id;
          write(key, target, value);
          written.add(id(key, target));
          remember(key, target, value);
        }),
      );
      count("pastes");
    } else if (action < 0.58) {
      log.push(`clear ${row},${fields[column]!.name}`);
      typeAt(row, "");
      remember(rows[row]!.key, fieldId, "");
    } else if (action < 0.66) {
      const key = rows[row]!.key;
      const entry = history.get(id(key, fieldId));
      const back = next() < 0.6;
      if (
        !entry ||
        (back ? entry.at === 0 : entry.at === entry.list.length - 1)
      )
        continue;
      entry.at += back ? -1 : 1;
      const value = entry.list[entry.at]!;
      log.push(
        `${back ? "undo" : "redo"} at ${row},${fields[column]!.name} → “${value}”`,
      );
      typeAt(row, value);
    } else if (action < 0.74) {
      if (rows.length <= 1) continue;
      log.push(`remove row ${row}`);
      ({ rows, pasted } = removeRows(rows, fields, [row], locale, pasted));
      count("removals");
    } else if (action < 0.78) {
      log.push("add a row");
      rows = [...rows, newRow(fields.length)];
    } else if (action < 0.9) {
      const which = next() < 0.5 ? 0 : 1;
      const asked = [column, 3 - column].find((at) => answer(at, which, false));
      if (asked) {
        log.push(`answer ${fields[asked]!.name} with answer ${which}`);
        acted.add(fields[asked]!.id);
        count("answers");
      }
    } else {
      const flipped = [column, 3 - column].find((at) => answer(at, 0, true));
      if (flipped) {
        log.push(`switch ${fields[flipped]!.name}`);
        acted.add(fields[flipped]!.id);
        count("switches");
      }
    }
    checkIntegrity();
    if (options.transitions) checkTransition(written, acted);
    checkState();
  }
  return counts;
}

const CASES = (["number", "date"] as const).flatMap((kind) =>
  (["en", "de"] as const).map((locale) => [kind, locale] as const),
);
const seedOf = (kind: Kind, locale: Locale, seed: number, index: number) =>
  seed * 10_000 +
  index +
  (kind === "date" ? 500 : 0) +
  (locale === "de" ? 1_000_000 : 0);

function many(kind: Kind, locale: Locale, options: Options) {
  const total: Record<string, number> = {};
  for (let seed = 1; seed <= SEEDS; seed++)
    for (let index = 0; index < RUNS; index++)
      for (const [name, n] of Object.entries(
        run(kind, locale, seedOf(kind, locale, seed, index), options),
      ))
        total[name] = (total[name] ?? 0) + n;
  return total;
}

describe("the reference editor's reading, as a model (#1181 review)", () => {
  it.each(CASES)(
    "%s fields on a page in %s: no unmarked cell holds a value its text does not mean under the shown reading, and none changes silently",
    (kind, locale) => {
      const total = many(kind, locale, { actions: "all", transitions: true });
      // The sequences reach every kind of step often.
      expect(total.answers).toBeGreaterThan(40 * SEEDS);
      expect(total.switches).toBeGreaterThan(10 * SEEDS);
      expect(total.removals).toBeGreaterThan(100 * SEEDS);
      expect(total.typeChanges).toBeGreaterThan(30 * SEEDS);
      expect(total.fieldRemovals).toBeGreaterThan(30 * SEEDS);
      expect(total.imports).toBeGreaterThan(30 * SEEDS);
      expect(total.reloads).toBeGreaterThan(10 * SEEDS);
      // #1206: tables pasted over a table saved from a paste, and fields
      // removed after an import.
      expect(total.importsOverImported).toBeGreaterThan(5 * SEEDS);
      expect(total.removalsAfterImport).toBeGreaterThan(10 * SEEDS);
    },
    // Generous: a seed takes about a tenth of a second per case.
    5_000 + SEEDS * 1_000,
  );
});
