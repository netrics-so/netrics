// @vitest-environment jsdom
/** The reference editor's cell values: notation, marks and limits. */
import { act } from "react";
import { describe, expect, it } from "vitest";
import { choose, click, settle, typeInto } from "@/test/interact";
import { byLabel, byRole, queryByRole } from "@/test/roles";
import { headerButton } from "../model/model-test-kit";
import {
  cell,
  editCell,
  kit,
  open,
  paste,
  referenceEditorHooks,
  save,
  stubApi,
  table,
  writes,
} from "./reference-test-kit";

referenceEditorHooks();

describe("ReferenceEditor values", () => {
  it("shows and reads numbers with a decimal comma in German", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    expect(cell(0, 2).textContent).toBe("0,5");
    await editCell(0, 2, "1234,75");
    expect(cell(0, 2).textContent).toBe("1234,75");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("1234.75");
  });

  it("reads cell numbers in the page's notation: a German 1.234 is marked and kept, never saved as 1.234", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("1.234");
    expect(cell(0, 2).textContent).toContain(
      "Gib eine Zahl wie 1234,5 ein, ohne Tausendertrennzeichen.",
    );
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(document.activeElement).toBe(cell(0, 2));
    await editCell(0, 2, "1234,5");
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("1234.5");
  });

  it("in English reads 1234.5 and marks 1,5", async () => {
    await open(table(1));
    await editCell(0, 2, "1234.5");
    expect(cell(0, 2).textContent).toBe("1234.5");
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await editCell(0, 2, "1,5");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
  });

  it("marks every pasted value that does not read, and says how many", async () => {
    await open(table(1), "de");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1.234\n2,5\nabc\n");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(1, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(cell(1, 2).textContent).toBe("2,5");
    expect(cell(2, 2).getAttribute("aria-invalid")).toBe("true");
    await settle(30);
    expect(kit.notices.join("\n")).toContain(
      "2 eingefügte Werte lassen sich nicht als Typ ihrer Felder lesen",
    );
  });

  it("a type change re-reads every cell: a German 1.234 typed into a pasted column stays marked and unsaved", async () => {
    const calls = stubApi();
    await open(undefined, "de");
    await typeInto(byRole("textbox", "Name der Referenztabelle"), "Mengen");
    await click(headerButton(/^Tabelle einfügen$/));
    await typeInto(byLabel(/CSV/), "Code;Menge\nA;12\nB;3");
    await click(byRole("button", "Eingefügte Tabelle verwenden"));
    expect(byRole("combobox", "Typ von Menge").textContent).toContain(
      "Ganze Zahl",
    );
    await editCell(0, 1, "1.234");
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    await choose(byRole("combobox", "Typ von Menge"), "Exakte Dezimalzahl");
    // It does not read as a decimal either: asked, and still marked.
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 1).textContent).toContain("1.234");
    expect(cell(1, 1).hasAttribute("aria-invalid")).toBe(false);
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("marks a decimal with more places than its scale, naming the places", async () => {
    const calls = stubApi();
    const scaled = table(1);
    scaled.definition.fields[2]!.scale = 2;
    await open(scaled);
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("Use at most 2 decimal places.");
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(byRole("alert").textContent).toBe(
      "Row 1, Price: Use at most 2 decimal places.",
    );
    expect(document.activeElement).toBe(cell(0, 2));
  });

  it("marks an amount's currency that is not three capitals", async () => {
    const money = table(1);
    money.definition.fields[2]!.currencyField = "label";
    money.definition.fields[2]!.unit = "currency";
    money.definition.fields[1]!.nullable = false;
    money.records[0]!.values.label = "EUR";
    await open(money);
    expect(cell(0, 1).hasAttribute("aria-invalid")).toBe(false);
    await editCell(0, 1, "eur");
    expect(cell(0, 1).textContent).toContain(
      "Enter a currency code of three capitals, such as EUR.",
    );
  });

  it("reads booleans from a spreadsheet: TRUE, false, WAHR, FALSCH, with spaces", async () => {
    const flags = table(4);
    flags.definition.fields[1]!.type = "boolean";
    for (const record of flags.records) record.values.label = true;
    await open(flags);
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "TRUE\n false \nWAHR\nFALSCH\n");
    expect([0, 1, 2, 3].map((row) => cell(row, 1).textContent)).toEqual([
      "true",
      "false",
      "true",
      "false",
    ]);
    expect(cell(0, 1).hasAttribute("aria-invalid")).toBe(false);
  });

  it("a number turned into text keeps the stored form in every language", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    expect(cell(0, 2).textContent).toBe("0,5");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    expect(cell(0, 2).textContent).toBe("0.5");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("0.5");
  });

  it("Decimal → Text → Decimal in German asks nothing, marks nothing and saves 0.5", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 1, "Geändert");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).textContent).toBe("0.5");
    await choose(byRole("combobox", "Typ von Price"), "Exakte Dezimalzahl");
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(cell(0, 2).textContent).toBe("0,5");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(50);
    const body = writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    };
    expect(body.records[0]!.values.price).toBe("0.5");
  });

  it("a German 1.234 typed and marked stays marked through Text and back", async () => {
    const calls = stubApi();
    await open(table(1), "de");
    await editCell(0, 2, "1.234");
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    await choose(byRole("combobox", "Typ von Price"), "Text");
    // Any text is text: not a problem there, and no question.
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).hasAttribute("aria-invalid")).toBe(false);
    await choose(byRole("combobox", "Typ von Price"), "Exakte Dezimalzahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 2).textContent).toContain("1.234");
    await click(headerButton(/^Referenztabelle speichern$/));
    await settle(30);
    expect(writes(calls)).toEqual([]);
  });

  it("a decimal past 18 places or 38 digits gets the places or digits message", async () => {
    await open(table(1));
    await editCell(0, 2, "0." + "1".repeat(19));
    expect(cell(0, 2).textContent).toContain("Use at most 18 decimal places.");
    await editCell(0, 2, "1".repeat(39));
    expect(cell(0, 2).textContent).toContain("Use at most 38 digits.");
  });

  it("measures a row as the server does: quotes escaped and field ids count", async () => {
    await open(table(1));
    // 33,000 bytes of text, about 66,000 as JSON (each quote escaped).
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "x" + '"'.repeat(33_000));
    expect(cell(0, 1).getAttribute("aria-invalid")).toBe("true");
    expect(cell(0, 1).textContent).toContain(
      "This row is too long to save (at most 64 KB).",
    );
  });

  it("says how many values a lower scale marks, and asks nothing", async () => {
    const values = table(2);
    values.records[0]!.values.price = "1.25";
    await open(values);
    await click(byRole("button", "Actions for Price"));
    await click(byRole("menuitem", "Edit field"));
    const flyout = byRole("dialog", "Price");
    await typeInto(byLabel("Decimal places (optional)", flyout), "1");
    await click(byRole("button", "Apply changes", flyout));
    await settle(30);
    expect(queryByRole("dialog")).toBeNull();
    expect(cell(0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(1, 2).hasAttribute("aria-invalid")).toBe(false);
    expect(kit.notices.join("\n")).toContain(
      "1 value has more decimal places than Price allows now: marked in the grid.",
    );
  });
});
