// @vitest-environment jsdom
/**
 * The reference editor never saves another value than the one meant: type
 * changes through Text, text read as a number, and "Paste a table" with
 * values that read in two ways (the named cases of the reviews).
 */
import { describe, expect, it } from "vitest";
import type { ReferenceTable } from "@/lib/data-api";
import { choose, click, settle, typeInto } from "@/test/interact";
import { byLabel, byRole, queryByRole } from "@/test/roles";
import { headerButton } from "../model/model-test-kit";
import {
  cell,
  editCell,
  headers,
  kit,
  marked,
  open,
  referenceEditorHooks,
  save,
  sent,
  speichern,
  stubApi,
  table,
  writes,
} from "./reference-test-kit";

referenceEditorHooks();

/** One row whose Price holds `value` as `type`. */
function priced(type: "decimal" | "number" | "integer", value: unknown) {
  const stored = table(1);
  stored.definition.fields[2]!.type = type;
  stored.records[0]!.values.price = value;
  return stored;
}
const typeOf = (name: string) => byRole("combobox", `Typ von ${name}`);
async function pasteTable(text: string, locale: "en" | "de") {
  await open(undefined, locale);
  await typeInto(
    byRole(
      "textbox",
      locale === "de" ? "Name der Referenztabelle" : "Reference table name",
    ),
    "Mengen",
  );
  await click(
    headerButton(locale === "de" ? /^Tabelle einfügen$/ : /^Paste a table$/),
  );
  await typeInto(byLabel(/CSV/), text);
  await click(
    byRole(
      "button",
      locale === "de" ? "Eingefügte Tabelle verwenden" : "Use pasted table",
    ),
  );
}

describe("ReferenceEditor: a value through Text and back", () => {
  it.each(["1.234", "1.000", "1.085", "-2.250", "0.5", "1234.5"])(
    "German: Decimal %s → Text → Decimal is the same value, unmarked, with no question",
    async (value) => {
      const calls = stubApi();
      await open(priced("decimal", value), "de");
      // Something else changed, so there is something to save.
      await editCell(0, 1, "Geändert");
      await choose(typeOf("Price"), "Text");
      expect(cell(0, 2).textContent).toBe(value);
      await choose(typeOf("Price"), "Exakte Dezimalzahl");
      expect(queryByRole("dialog")).toBeNull();
      expect(marked(0, 2)).toBe(false);
      expect(cell(0, 2).textContent).toBe(value.replace(".", ","));
      await click(speichern());
      await settle(50);
      expect(sent(calls)[0]!.price).toBe(value);
    },
  );

  it("German: a stored 1.234 turned into text next to a 2,5 typed as text reads back as 1.234 and 2.5", async () => {
    const calls = stubApi();
    const stored = table(2);
    stored.records[0]!.values.price = "1.234";
    stored.records[1]!.values.price = null;
    await open(stored, "de");
    await choose(typeOf("Price"), "Text");
    await editCell(1, 2, "2,5");
    await choose(typeOf("Price"), "Exakte Dezimalzahl");
    expect(queryByRole("dialog")).toBeNull();
    expect(marked(0, 2)).toBe(false);
    expect(marked(1, 2)).toBe(false);
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => values.price)).toEqual(["1.234", "2.5"]);
  });

  it.each(["Ganze Zahl", "Gleitkommazahl"] as const)(
    "German: Number 1.234 → Text → %s is never 1234",
    async (target) => {
      const calls = stubApi();
      await open(priced("number", 1.234), "de");
      await editCell(0, 1, "Geändert");
      await choose(typeOf("Price"), "Text");
      await choose(typeOf("Price"), target);
      if (target === "Ganze Zahl") {
        // 1.234 is no whole number: asked, marked, not saved.
        await click(byRole("button", "Typ ändern", byRole("dialog")));
        expect(marked(0, 2)).toBe(true);
        await click(speichern());
        await settle(30);
        expect(writes(calls)).toEqual([]);
        return;
      }
      expect(marked(0, 2)).toBe(false);
      await click(speichern());
      await settle(50);
      expect(sent(calls)[0]!.price).toBe(1.234);
    },
  );

  it("German: Number 1.5 → Whole number (marked) → Number is 1.5 again", async () => {
    const calls = stubApi();
    await open(priced("number", 1.5), "de");
    await editCell(0, 1, "Geändert");
    await choose(typeOf("Price"), "Ganze Zahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(marked(0, 2)).toBe(true);
    await choose(typeOf("Price"), "Gleitkommazahl");
    expect(marked(0, 2)).toBe(false);
    expect(cell(0, 2).textContent).toBe("1,5");
    await click(speichern());
    await settle(50);
    expect(sent(calls)[0]!.price).toBe(1.5);
  });

  it("German: the stored form edited as text is the user's text again: 1.235 is marked as a number", async () => {
    const calls = stubApi();
    await open(priced("decimal", "1.234"), "de");
    await choose(typeOf("Price"), "Text");
    await editCell(0, 2, "1.235");
    await choose(typeOf("Price"), "Exakte Dezimalzahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(marked(0, 2)).toBe(true);
    expect(cell(0, 2).textContent).toContain(
      "Gib eine Zahl wie 1234,5 ein, ohne Tausendertrennzeichen.",
    );
    await click(speichern());
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("German: text typed into a Text column reads as typed in the page's notation", async () => {
    const calls = stubApi();
    const stored = table(3);
    await open(stored, "de");
    await editCell(0, 1, "1234,5");
    await editCell(1, 1, "1.234");
    await editCell(2, 1, "0.5");
    await choose(typeOf("Label"), "Exakte Dezimalzahl");
    const question = byRole("dialog");
    expect(question.textContent).toContain("2 Werte lassen");
    await click(byRole("button", "Typ ändern", question));
    expect([0, 1, 2].map((row) => marked(row, 1))).toEqual([false, true, true]);
    await click(speichern());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await editCell(1, 1, "1234");
    await editCell(2, 1, "0,5");
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => values.label)).toEqual([
      "1234.5",
      "1234",
      "0.5",
    ]);
  });

  it("wahr and falsch typed into a Text column read when it becomes Boolean", async () => {
    const calls = stubApi();
    await open(table(3), "de");
    await editCell(0, 1, "wahr");
    await editCell(1, 1, "FALSCH");
    await editCell(2, 1, "true");
    await choose(typeOf("Label"), "Wahr / falsch");
    expect(queryByRole("dialog")).toBeNull();
    expect([0, 1, 2].map((row) => cell(row, 1).textContent)).toEqual([
      "true",
      "false",
      "true",
    ]);
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => values.label)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("marks a number a Number field would round, and says what to do", async () => {
    const calls = stubApi();
    await open(priced("number", 1.5));
    await editCell(0, 2, "12345678901234567890.5");
    expect(marked(0, 2)).toBe(true);
    expect(cell(0, 2).textContent).toContain(
      "A Floating-point number field keeps about 15 digits: shorten the number, or change the field to Exact decimal.",
    );
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await editCell(0, 2, "0.1");
    expect(marked(0, 2)).toBe(false);
  });
});

describe("ReferenceEditor: Paste a table with values that read in two ways", () => {
  it("German: a column of 1.234 and 5.678 is marked and asked about once; the answer reads it", async () => {
    const calls = stubApi();
    await pasteTable("Code;Menge\nA;1.234\nB;5.678\nC;12", "de");
    expect([0, 1, 2].map((row) => marked(row, 1))).toEqual([true, true, false]);
    expect(cell(0, 1).textContent).toContain("1.234");
    await click(speichern());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await click(byRole("tab", "Felder"));
    const answer = byRole("button", "Menge: „1.234“ ist 1234");
    expect(byRole("button", "Menge: „1.234“ ist 1,234")).toBeTruthy();
    expect(answer.closest("td, div")!.parentElement!.textContent).toContain(
      "2 Werte lassen sich auf zwei Arten lesen",
    );
    await click(answer);
    expect([0, 1, 2].map((row) => marked(row, 1))).toEqual([
      false,
      false,
      false,
    ]);
    expect(queryByRole("button", "Menge: „1.234“ ist 1234")).toBeNull();
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => Object.values(values)[1])).toEqual([
      1234, 5678, 12,
    ]);
  });

  it("German: the other answer reads 1.234 as a decimal, and the answer holds for the next type", async () => {
    const calls = stubApi();
    await pasteTable("Code;Menge\nA;1.234\nB;5.678", "de");
    await click(byRole("tab", "Felder"));
    await click(byRole("button", "Menge: „1.234“ ist 1,234"));
    // No whole number: marked until the type fits.
    expect(marked(0, 1)).toBe(true);
    await choose(typeOf("Menge"), "Exakte Dezimalzahl");
    expect(queryByRole("dialog")).toBeNull();
    expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
    expect(cell(0, 1).textContent).toBe("1,234");
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => Object.values(values)[1])).toEqual([
      "1.234",
      "5.678",
    ]);
  });

  it("German: a 2,5 in the column settles the reading, so nothing is marked or asked", async () => {
    const calls = stubApi();
    await pasteTable("Code;Menge\nA;1.234\nB;2,5", "de");
    expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
    await click(speichern());
    await settle(50);
    expect(sent(calls).map((values) => Object.values(values)[1])).toEqual([
      "1234",
      "2.5",
    ]);
  });

  it("German: a pasted column changed from Text to a number is never read by a guess", async () => {
    const calls = stubApi();
    await pasteTable("Code;Menge\nA;1.234\nB;x", "de");
    expect(typeOf("Menge").textContent).toContain("Text");
    await choose(typeOf("Menge"), "Exakte Dezimalzahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect([marked(0, 1), marked(1, 1)]).toEqual([true, true]);
    await click(speichern());
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("English: dates like 01/02/2026 are asked about, not read month first", async () => {
    const calls = stubApi();
    await pasteTable("Code,Day\nA,01/02/2026\nB,03/04/2026", "en");
    await click(byRole("tab", "Fields"));
    expect(byRole("combobox", "Type of Day").textContent).toContain("Text");
    await choose(byRole("combobox", "Type of Day"), "Date");
    await click(byRole("button", "Change type", byRole("dialog")));
    expect([marked(0, 1), marked(1, 1)]).toEqual([true, true]);
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await click(byRole("tab", "Fields"));
    await click(byRole("button", "Day: “01/02/2026” is 2026-02-01"));
    expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
    await click(save());
    await settle(50);
    expect(sent(calls).map((values) => Object.values(values)[1])).toEqual([
      "2026-02-01",
      "2026-04-03",
    ]);
  });
});

describe("ReferenceEditor: Paste a table over a table pasted before (#1206)", () => {
  /** A table saved from an earlier paste: positional field ids. */
  function rates(): ReferenceTable {
    const stored = table(2, 2);
    stored.definition.fields = [
      {
        id: "column_0",
        name: "Country",
        type: "string",
        nullable: false,
        classification: "internal",
      },
      {
        id: "column_1",
        name: "Rate",
        type: "string",
        nullable: true,
        classification: "internal",
      },
    ];
    stored.definition.keyFields = ["column_0"];
    stored.records = [
      { values: { column_0: "Germany", column_1: "19" } },
      { values: { column_0: "France", column_1: "20" } },
    ];
    return stored;
  }
  /** Each record the first save sent, by field name. */
  function byName(calls: ReturnType<typeof stubApi>) {
    const body = writes(calls)[0]!.body as {
      definition: { fields: { id: string; name: string }[] };
      records: { values: Record<string, unknown> }[];
    };
    return body.records.map((record) =>
      Object.fromEntries(
        body.definition.fields.map((field) => [
          field.name,
          record.values[field.id],
        ]),
      ),
    );
  }
  async function pasteOver(text: string) {
    await click(headerButton(/^Paste a table$/));
    await typeInto(byLabel(/CSV/), text);
    await click(byRole("button", "Use pasted table"));
  }

  it("a column added in front saves every value under its own field", async () => {
    const calls = stubApi();
    await open(rates());
    await pasteOver("Code;Country;Rate\nDE;Germany;19\nFR;France;20");
    await click(save());
    await settle(50);
    expect(kit.saved).toBe(1);
    expect(byName(calls)).toEqual([
      { Code: "DE", Country: "Germany", Rate: "19" },
      { Code: "FR", Country: "France", Rate: "20" },
    ]);
    const ids = (
      writes(calls)[0]!.body as { definition: { fields: { id: string }[] } }
    ).definition.fields.map((field) => field.id);
    // The saved fields keep their ids; the new one has its own.
    expect(ids.slice(1)).toEqual(["column_0", "column_1"]);
    expect(new Set(ids).size).toBe(3);
  });

  it("the new field removed after the paste takes exactly its own cells", async () => {
    const calls = stubApi();
    await open(rates());
    // A row more than saved, so there is something to save.
    await pasteOver(
      "Code;Country;Rate\nDE;Germany;19\nFR;France;20\nIT;Italy;22",
    );
    await click(byRole("tab", "Fields"));
    await click(byRole("button", "Actions for Code"));
    await click(byRole("menuitem", "Remove field"));
    await click(byRole("button", "Remove field", byRole("alertdialog")));
    expect(headers()).toEqual(["CountryText", "RateText"]);
    await click(save());
    await settle(50);
    expect(byName(calls)).toEqual([
      { Country: "Germany", Rate: "19" },
      { Country: "France", Rate: "20" },
      { Country: "Italy", Rate: "22" },
    ]);
  });

  it("a column replaced gets its own id, not the replaced field's", async () => {
    const calls = stubApi();
    await open(rates());
    await pasteOver("Country;Region\nGermany;Bavaria");
    await click(save());
    await settle(50);
    const fields = (
      writes(calls)[0]!.body as {
        definition: { fields: { id: string; name: string }[] };
      }
    ).definition.fields;
    expect(fields.find((field) => field.name === "Region")!.id).not.toBe(
      "column_1",
    );
    expect(byName(calls)).toEqual([{ Country: "Germany", Region: "Bavaria" }]);
  });
});
