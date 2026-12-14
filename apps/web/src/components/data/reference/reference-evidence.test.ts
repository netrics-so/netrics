/**
 * #1181: a column's reading rests on the text it holds. When the value
 * that settled it is edited, cleared, pasted over or its row removed, the
 * column is read again from what is left; and a single typed or pasted
 * value obeys a standing answer exactly as a block does. Every case
 * asserts the value a cell would save (its stored text), not only the
 * mark: a wrong mark is acceptable, a wrong value is not.
 */
import { describe, expect, it } from "vitest";
import type { DataField, Locale, TextReading } from "@netrics/domain";
import { NO_PASTE, type Pasted } from "./reference-import";
import { pasteBlock, removeRows, typeCell } from "./reference-column";
import { answerReading, readingQuestion } from "./reference-question";
import { loadedRow, type ReferenceRow } from "./reference-reading";

const FIELDS: DataField[] = [
  { id: "id", name: "ID", type: "string", nullable: false },
  { id: "v", name: "V", type: "number", nullable: true },
];
type State = { rows: ReferenceRow[]; pasted: Pasted };

/** `rows` empty rows, a block of `texts` pasted from the first on. */
function block(texts: string[], locale: Locale, rows = texts.length): State {
  const empty = Array.from({ length: rows }, (_, index) =>
    loadedRow(FIELDS, { id: `r${index}`, v: null }),
  );
  const { rows: next, pasted } = pasteBlock(
    empty,
    FIELDS,
    { row: 0, column: 1 },
    texts.map((text) => [text]),
    locale,
    NO_PASTE,
  );
  return { rows: next, pasted };
}
const answer = (state: State, reading: TextReading, locale: Locale) =>
  answerReading(state.rows, 1, FIELDS[1]!, reading, locale, state.pasted);
const type = (state: State, row: number, text: string, locale: Locale) =>
  typeCell(state.rows, FIELDS, { row, column: 1 }, text, locale, state.pasted);
const pasteOne = (state: State, row: number, text: string, locale: Locale) =>
  pasteBlock(
    state.rows,
    FIELDS,
    { row, column: 1 },
    [[text]],
    locale,
    state.pasted,
  );
/** What each cell saves: its stored text, or null when marked. */
const saves = (state: State) =>
  state.rows.map((row) => (row.unread?.includes(1) ? null : row.cells[1]));
const question = (state: State, locale: Locale) =>
  readingQuestion(FIELDS[1]!, 1, state.rows, state.pasted, locale);

describe("#1181 a reading does not outlive the evidence it rests on", () => {
  // English page: 20 × 1,234 and one 12,5. Only a decimal comma reads
  // 12,5, so the column settles on it and 1,234 is 1.234.
  const typo = () =>
    block([...Array.from({ length: 20 }, () => "1,234"), "12,5"], "en");

  it("settled by 12,5: 20 × 1.234, and the field says so", () => {
    const state = typo();
    expect(saves(state)).toEqual([
      ...Array.from({ length: 20 }, () => "1.234"),
      "12.5",
    ]);
    expect(question(state, "en")).toMatchObject({
      byValues: true,
      count: 20,
    });
  });

  it.each<[string, (state: State) => State, (string | null)[]]>([
    [
      "12,5 corrected to 12.5",
      (state) => type(state, 20, "12.5", "en"),
      [...Array.from({ length: 20 }, () => null), "12.5"],
    ],
    [
      "12,5 cleared",
      (state) => type(state, 20, "", "en"),
      [...Array.from({ length: 20 }, () => null), ""],
    ],
    [
      "12,5 pasted over with 12.5",
      (state) => pasteOne(state, 20, "12.5", "en"),
      [...Array.from({ length: 20 }, () => null), "12.5"],
    ],
    [
      "12,5's row removed",
      (state) => removeRows(state.rows, FIELDS, [20], "en", state.pasted),
      Array.from({ length: 20 }, () => null),
    ],
  ])(
    "%s: the column is read again, the 20 × 1,234 are marked and the field asks",
    (_name, change, expected) => {
      const state = change(typo());
      expect(saves(state)).toEqual(expected);
      // Marked, the text kept as written.
      expect(state.rows[0]!.cells[1]).toBe("1,234");
      expect(question(state, "en")).toMatchObject({
        answered: false,
        byValues: false,
        count: 20,
      });
      // The answer reads them; nothing reads them silently.
      const said = {
        ...state,
        ...answer(state, { decimalSeparator: "." }, "en"),
      };
      expect(saves(said).slice(0, 20)).toEqual(
        Array.from({ length: 20 }, () => "1234"),
      );
    },
  );

  it("one cell that is no evidence edited: the reading stands", () => {
    const state = type(typo(), 3, "7", "en");
    expect(saves(state)[3]).toBe("7");
    expect(saves(state)[0]).toBe("1.234");
    expect(question(state, "en")).toMatchObject({ byValues: true, count: 19 });
  });

  it("German mirror: 1.234 beside 12.5 is 1.234; 12.5 removed, 1.234 is asked about", () => {
    const state = block(["1.234", "5.678", "12.5"], "de");
    expect(saves(state)).toEqual(["1.234", "5.678", "12.5"]);
    const removed = removeRows(state.rows, FIELDS, [2], "de", state.pasted);
    expect(saves(removed)).toEqual([null, null]);
    expect(question(removed, "de")).toMatchObject({ answered: false });
  });

  it("an answered column whose text is all gone forgets the answer", () => {
    const start = block(["1,234", "5,678"], "en", 3);
    const said = {
      ...start,
      ...answer(start, { decimalSeparator: "," }, "en"),
    };
    expect(saves(said)).toEqual(["1.234", "5.678", ""]);
    const cleared = type(type(said, 0, "", "en"), 1, "", "en");
    expect(cleared.pasted.chosen.v).toBeUndefined();
    expect(cleared.pasted.readings.v).toBeUndefined();
    // Later text is read as typed again: an English 1,234 is marked.
    expect(saves(type(cleared, 2, "1,234", "en"))).toEqual(["", "", null]);
  });

  it("removed rows take their text with them", () => {
    const state = typo();
    const removed = removeRows(state.rows, FIELDS, [0, 20], "en", state.pasted);
    expect(removed.pasted.cells.has(state.rows[0]!.key)).toBe(false);
    expect(removed.pasted.cells.has(state.rows[20]!.key)).toBe(false);
    expect(removed.rows).toHaveLength(19);
  });
});

describe("#1181 a single value obeys a standing answer as a block does", () => {
  /** A German page: 1.234, 5.678 answered “the dot is decimal”. */
  function germanAnswered(): State {
    const start = block(["1.234", "5.678"], "de", 3);
    return { ...start, ...answer(start, { decimalSeparator: "." }, "de") };
  }
  /** An English page: 1,234, 5,678 answered “the comma is decimal”. */
  function englishAnswered(): State {
    const start = block(["1,234", "5,678"], "en", 3);
    return { ...start, ...answer(start, { decimalSeparator: "," }, "en") };
  }

  it.each<[string, (state: State) => State]>([
    ["typed 1,234", (state) => type(state, 2, "1,234", "de")],
    ["one pasted 2,000", (state) => pasteOne(state, 2, "2,000", "de")],
  ])(
    "German, the dot is decimal: %s is marked and asked about, never saved in the page's notation",
    (_name, change) => {
      const state = change(germanAnswered());
      // The answered cells keep what the answer made them.
      expect(saves(state)).toEqual(["1.234", "5.678", null]);
      expect(question(state, "de")).toMatchObject({
        answered: false,
        count: 1,
      });
    },
  );

  it("German, the dot is decimal: a typed 12 joins and the answer stands", () => {
    const state = type(germanAnswered(), 2, "12", "de");
    expect(saves(state)).toEqual(["1.234", "5.678", "12"]);
    expect(state.pasted.chosen.v).toEqual({ decimalSeparator: "." });
  });

  it("German, the dot is decimal: a typed 7.5 is read with the answer", () => {
    expect(saves(type(germanAnswered(), 2, "7.5", "de"))).toEqual([
      "1.234",
      "5.678",
      "7.5",
    ]);
  });

  it.each<[string, (state: State) => State]>([
    ["typed 1,234", (state) => type(state, 2, "1,234", "en")],
    ["one pasted 2.000", (state) => pasteOne(state, 2, "2.000", "en")],
  ])("English, the comma is decimal: %s is marked", (_name, change) => {
    expect(saves(change(englishAnswered()))).toEqual(["1.234", "5.678", null]);
  });

  it("English, the comma is decimal: a typed 2,5 is 2.5, read with the answer", () => {
    expect(saves(type(englishAnswered(), 2, "2,5", "en"))).toEqual([
      "1.234",
      "5.678",
      "2.5",
    ]);
  });

  it("a reading the values chose against the page: a typed value the two readings read differently is marked", () => {
    // German page: 12.5 says the dot is decimal (an English sheet).
    const state = block(["1.234", "5.678", "12.5"], "de", 4);
    expect(question(state, "de")).toMatchObject({ byValues: true });
    expect(saves(type(state, 3, "1,234", "de"))[3]).toBeNull();
    // One meaning only: read, and it joins the column.
    expect(saves(type(state, 3, "3.5", "de"))[3]).toBe("3.5");
    expect(saves(type(state, 3, "42", "de"))[3]).toBe("42");
  });

  it("with no reading against the page, one value is read as typed (unchanged)", () => {
    // Settled the page's way by 1,5 (German): no line, no answer.
    const state = block(["1,5", "2,25"], "de", 3);
    expect(question(state, "de")).toBeNull();
    expect(saves(type(state, 2, "1,234", "de"))[2]).toBe("1.234");
    const empty = {
      rows: [loadedRow(FIELDS, { id: "r0", v: null })],
      pasted: NO_PASTE,
    };
    expect(saves(type(empty, 0, "1,234", "de"))).toEqual(["1.234"]);
  });
});

describe("#1181 review C1: a typed value keeps its text until a visible reading settles it", () => {
  /** German page: a block 2.5 / 1,234 (the dot is decimal, by 2.5), then 5,678 typed. */
  function typedBeside(): State {
    const start = block(["2.5", "1,234"], "de", 4);
    expect(question(start, "de")).toMatchObject({ byValues: true });
    const typed = type(start, 2, "5,678", "de");
    expect(saves(typed)).toEqual(["2.5", "1234", null, ""]);
    return typed;
  }
  const switched = (state: State, reading: TextReading) => ({
    ...state,
    ...answer(state, reading, "de"),
  });

  it("the evidence row removed, then “the dot is decimal”: 5,678 is 5678, never 5.678", () => {
    const state = typedBeside();
    const removed = removeRows(state.rows, FIELDS, [0], "de", state.pasted);
    // Nothing settles it now: the question is open, and 5,678 stays marked.
    expect(saves(removed)).toEqual([null, null, ""]);
    const said = switched(removed, { decimalSeparator: "." });
    expect(saves(said)).toEqual(["1234", "5678", ""]);
  });

  it("no removal, the line switched to comma and back: each reading reads 5,678, never a silent 5.678 beside the dot", () => {
    const state = typedBeside();
    const comma = switched(state, { decimalSeparator: "," });
    expect(saves(comma)).toEqual([null, "1.234", "5.678", ""]);
    const dot = switched(comma, { decimalSeparator: "." });
    expect(saves(dot)).toEqual(["2.5", "1234", "5678", ""]);
  });

  it("the evidence cell cleared: 5,678 stays marked, the question is open", () => {
    const cleared = type(typedBeside(), 0, "", "de");
    expect(saves(cleared)).toEqual(["", null, null, ""]);
    expect(question(cleared, "de")).toMatchObject({ answered: false });
  });

  it("a later block with contradicting evidence: the typed 1,234 stays marked", () => {
    const start = block(["2.5", "7"], "de", 5);
    const typed = type(start, 2, "1,234", "de");
    expect(saves(typed)[2]).toBeNull();
    const later = pasteBlock(
      typed.rows,
      FIELDS,
      { row: 3, column: 1 },
      [["3,5"], ["4"]],
      "de",
      typed.pasted,
    );
    expect(saves(later)).toEqual([null, "7", null, "3.5", "4"]);
  });

  it("review Minor 1: a typed 12,5 (only the comma reads it) is 12.5, before and after the answer", () => {
    const start = block(["1,234", "1,234"], "en", 3);
    const typed = type(start, 2, "12,5", "en");
    expect(saves(typed)).toEqual([null, null, "12.5"]);
    const said = {
      ...typed,
      ...answer(typed, { decimalSeparator: "," }, "en"),
    };
    expect(saves(said)).toEqual(["1.234", "1.234", "12.5"]);
  });
});

describe("#1181 re-review: no value changes silently", () => {
  /**
   * A block of 1,234 / 8 (the question opens), a value typed in the
   * page's notation that the question also asks about, then the answer
   * the other notation's way: 1.234 and 5678 on an English page.
   */
  function answeredTyped(locale: Locale): State {
    const [grouped, typed, said] =
      locale === "en" ? ["1,234", "5.678", ","] : ["1.234", "5,678", "."];
    const start = block([grouped, "8"], locale, 4);
    const withTyped = type(start, 2, typed, locale);
    expect(saves(withTyped)).toEqual([null, "8", null, ""]);
    const answered = {
      ...withTyped,
      ...answer(withTyped, { decimalSeparator: said as "," | "." }, locale),
    };
    expect(saves(answered)).toEqual(["1.234", "8", "5678", ""]);
    return answered;
  }

  it.each(["en", "de"] as const)(
    "%s: a later value typed into an empty row: 5678 the answer gave stays 5678",
    (locale) => {
      const later = type(
        answeredTyped(locale),
        3,
        locale === "en" ? "5.5" : "5,5",
        locale,
      );
      expect(saves(later)).toEqual(["1.234", "8", "5678", "5.5"]);
    },
  );

  it.each(["en", "de"] as const)(
    "%s: the answer's data rows removed: 5678 stays",
    (locale) => {
      const state = answeredTyped(locale);
      const removed = removeRows(
        state.rows,
        FIELDS,
        [0, 1],
        locale,
        state.pasted,
      );
      expect(saves(removed)).toEqual(["5678", ""]);
    },
  );

  it.each(["en", "de"] as const)(
    "%s: the answer's data rows cleared: 5678 stays",
    (locale) => {
      const state = answeredTyped(locale);
      const cleared = type(type(state, 0, "", locale), 1, "", locale);
      expect(saves(cleared)).toEqual(["", "", "5678", ""]);
    },
  );

  it.each(["en", "de"] as const)(
    "%s: a block pasted over the answer's data: 5678 stays",
    (locale) => {
      const state = answeredTyped(locale);
      const over = pasteBlock(
        state.rows,
        FIELDS,
        { row: 0, column: 1 },
        [[locale === "en" ? "3.5" : "3,5"], ["9"]],
        locale,
        state.pasted,
      );
      expect(saves(over)).toEqual(["3.5", "9", "5678", ""]);
    },
  );

  it.each<[Locale, string[], string[], string[], string]>([
    [
      "en",
      ["874,702", "225,904", "221,869"],
      ["620,791", "17.470,5"],
      ["114,163", "278.5"],
      "874.702",
    ],
    [
      "de",
      ["574.999", "225.904", "221.869"],
      ["620.791", "17,470.5"],
      ["114.163", "278,5"],
      "574.999",
    ],
  ])(
    "%s: evidence replaced by contradicting evidence: the values it read are kept and marked, not flipped; the answer decides",
    (locale, first, evidence, replacement, kept) => {
      const start = block([...first, ...evidence], locale, 5);
      expect(saves(start)[0]).toBe(kept);
      expect(question(start, locale)).toMatchObject({ byValues: true });
      const replaced = pasteBlock(
        start.rows,
        FIELDS,
        { row: 3, column: 1 },
        replacement.map((text) => [text]),
        locale,
        start.pasted,
      );
      // Never the other reading's value, unmarked.
      expect(saves(replaced).slice(0, 3)).toEqual([null, null, null]);
      expect(question(replaced, locale)).toMatchObject({ answered: false });
      // Answered the way they were read: their values again.
      const said = {
        ...replaced,
        ...answer(
          replaced,
          { decimalSeparator: locale === "en" ? "," : "." },
          locale,
        ),
      };
      expect(saves(said)[0]).toBe(kept);
    },
  );
});

describe("#1181 re-review 2 (R5): a mark stays until the user acts on it", () => {
  /** Rows 0–4 of the R3 sequence, with three empty rows after them. */
  function contested(locale: Locale): State {
    const [first, evidence, replacement] =
      locale === "en"
        ? [
            ["874,702", "225,904", "221,869"],
            ["620,791", "17.470,5"],
            ["114,163", "278.5"],
          ]
        : [
            ["574.999", "225.904", "221.869"],
            ["620.791", "17,470.5"],
            ["114.163", "278,5"],
          ];
    const start = block([...first, ...evidence], locale, 8);
    const replaced = pasteBlock(
      start.rows,
      FIELDS,
      { row: 3, column: 1 },
      replacement.map((text) => [text]),
      locale,
      start.pasted,
    );
    expect(saves(replaced).slice(0, 4)).toEqual([null, null, null, null]);
    return replaced;
  }
  const marks = (state: State) => saves(state).slice(0, 3);

  it.each<[string, (state: State, locale: Locale) => State]>([
    [
      "a value typed into an empty row",
      (state, locale) => type(state, 6, "7", locale),
    ],
    ["an empty cell cleared", (state, locale) => type(state, 7, "", locale)],
    [
      "a clean block pasted into empty rows",
      (state, locale) =>
        pasteBlock(
          state.rows,
          FIELDS,
          { row: 6, column: 1 },
          [["4"], ["5"]],
          locale,
          state.pasted,
        ),
    ],
    [
      "the cell of row 3 typed over",
      (state, locale) => type(state, 3, "9", locale),
    ],
  ])("%s: the marks and the question stay (en and de)", (_name, step) => {
    for (const locale of ["en", "de"] as const) {
      const after = step(contested(locale), locale);
      expect(marks(after)).toEqual([null, null, null]);
      expect(question(after, locale)).toMatchObject({ answered: false });
      // The answer still decides: the way they were read gives them back.
      const said = {
        ...after,
        ...answer(
          after,
          { decimalSeparator: locale === "en" ? "," : "." },
          locale,
        ),
      };
      expect(saves(said)[0]).toBe(locale === "en" ? "874.702" : "574.999");
    }
  });

  it("dates on an English page: 03/04/2026 read as 3 April stays marked after an unrelated clear", () => {
    const DATES: DataField[] = [
      FIELDS[0]!,
      { id: "v", name: "V", type: "date", nullable: true },
    ];
    const rows = Array.from({ length: 6 }, (_, index) =>
      loadedRow(DATES, { id: `r${index}`, v: null }),
    );
    const paste = (state: State, row: number, texts: string[]) =>
      pasteBlock(
        state.rows,
        DATES,
        { row, column: 1 },
        texts.map((text) => [text]),
        "en",
        state.pasted,
      );
    let state: State = paste({ rows, pasted: NO_PASTE }, 0, [
      "25/12/2026",
      "01/02/2026",
      "03/04/2026",
    ]);
    expect(state.rows[2]!.cells[1]).toBe("2026-04-03");
    state = paste(state, 0, ["12/25/2026", "07/08/2026"]);
    expect(state.rows[2]!.unread).toEqual([1]);
    state = typeCell(
      state.rows,
      DATES,
      { row: 5, column: 1 },
      "",
      "en",
      state.pasted,
    );
    expect(state.rows[2]!.unread).toEqual([1]);
    expect(state.rows[2]!.cells[1]).toBe("03/04/2026");
    expect(
      readingQuestion(DATES[1]!, 1, state.rows, state.pasted, "en"),
    ).toMatchObject({ answered: false });
  });
});
