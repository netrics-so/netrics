// @vitest-environment jsdom
/**
 * The reference editor reads a column of data by what its values say
 * (re-review 4): German scientific notation on an English page, a pasted
 * block, a loaded Text column given a type; and the field's question,
 * which Save points to and whose answer can be changed.
 */
import { act } from "react";
import { describe, expect, it } from "vitest";
import { choose, click, settle, typeInto } from "@/test/interact";
import { byLabel, byRole, queryByRole } from "@/test/roles";
import { headerButton } from "../model/model-test-kit";
import {
  cell,
  announced,
  editCell,
  marked,
  open,
  paste,
  referenceEditorHooks,
  save,
  sent,
  speichern,
  stubApi,
  table,
  writes,
} from "./reference-test-kit";

referenceEditorHooks();

/** Rows whose Price is a Number, each holding 1.5. */
function numbers(rows: number) {
  const stored = table(rows);
  stored.definition.fields[2]!.type = "number";
  for (const record of stored.records) record.values.price = 1.5;
  return stored;
}
/** Rows whose Label (a Text field) holds `texts`. */
function labelled(texts: string[]) {
  const stored = table(texts.length);
  texts.forEach((text, row) => (stored.records[row]!.values.label = text));
  return stored;
}
const prices = (calls: Parameters<typeof sent>[0]) =>
  sent(calls).map((values) => values.price);
const labels = (calls: Parameters<typeof sent>[0]) =>
  sent(calls).map((values) => values.label);

describe("ReferenceEditor: a column of data is read by what its values say", () => {
  it("English page: a pasted table's German scientific notation is 1234 and 25, never a thousand times more", async () => {
    const calls = stubApi();
    await open(undefined, "en");
    await typeInto(byRole("textbox", "Reference table name"), "Readings");
    await click(headerButton(/^Paste a table$/));
    await typeInto(byLabel(/CSV/), "Code;Value\nA;1,234E+03\nB;2,500E+01");
    await click(byRole("button", "Use pasted table"));
    expect(byRole("combobox", "Type of Value").textContent).toContain(
      "Floating-point number",
    );
    expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
    await click(save());
    await settle(50);
    expect(sent(calls).map((values) => Object.values(values)[1])).toEqual([
      1234, 25,
    ]);
  });

  it.each<[string, "de" | "en", string, unknown[]]>([
    [
      "English grouping proven by 1,234,567",
      "de",
      "1,234\n1,234,567",
      [1234, 1234567],
    ],
    ["a decimal point beside it", "de", "1,234\n2.5", [1234, 2.5]],
    [
      "German grouping proven by 1.234.567",
      "en",
      "1.234\n1.234.567",
      [1234, 1234567],
    ],
    ["a decimal comma beside it", "en", "1.234\n2,5", [1234, 2.5]],
  ])(
    "a pasted block, %s (%s page): both values read the one way the block says",
    async (_name, locale, block, expected) => {
      const calls = stubApi();
      await open(numbers(2), locale);
      act(() => cell(0, 2).focus());
      await paste(cell(0, 2), block);
      expect([marked(0, 2), marked(1, 2)]).toEqual([false, false]);
      await click(locale === "de" ? speichern() : save());
      await settle(50);
      expect(prices(calls)).toEqual(expected);
    },
  );

  it("German: a pasted block of 1,234 and 5,678 fits both readings: marked and asked, not read as 1.234", async () => {
    const calls = stubApi();
    await open(numbers(2), "de");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1,234\n5,678");
    expect([marked(0, 2), marked(1, 2)]).toEqual([true, true]);
    await click(byRole("tab", "Felder"));
    await click(byRole("button", "Price: „1,234“ ist 1234"));
    expect([marked(0, 2), marked(1, 2)]).toEqual([false, false]);
    await click(speichern());
    await settle(50);
    expect(prices(calls)).toEqual([1234, 5678]);
  });

  it("German: one pasted value alone is read as typed, in the page's notation", async () => {
    const calls = stubApi();
    await open(numbers(1), "de");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1,234");
    expect(marked(0, 2)).toBe(false);
    await click(speichern());
    await settle(50);
    expect(prices(calls)).toEqual([1.234]);
  });

  it("German: a loaded Text column of 0.5 and 1234.5 becomes a number without a mark or a question", async () => {
    const calls = stubApi();
    await open(labelled(["0.5", "1234.5", "12"]), "de");
    await choose(byRole("combobox", "Typ von Label"), "Exakte Dezimalzahl");
    expect(queryByRole("dialog")).toBeNull();
    expect([0, 1, 2].map((row) => marked(row, 1))).toEqual([
      false,
      false,
      false,
    ]);
    expect(cell(0, 1).textContent).toBe("0,5");
    await click(speichern());
    await settle(50);
    expect(labels(calls)).toEqual(["0.5", "1234.5", "12"]);
  });

  it("a loaded Text column of 1.234 and 5.678 is asked about once, in either language, and Text gives the text back", async () => {
    for (const locale of ["de", "en"] as const) {
      const calls = stubApi();
      await open(labelled(["1.234", "5.678"]), locale);
      const type = byRole(
        "combobox",
        locale === "de" ? "Typ von Label" : "Type of Label",
      );
      await choose(
        type,
        locale === "de" ? "Exakte Dezimalzahl" : "Exact decimal",
      );
      await click(
        byRole(
          "button",
          locale === "de" ? "Typ ändern" : "Change type",
          byRole("dialog"),
        ),
      );
      expect([marked(0, 1), marked(1, 1)]).toEqual([true, true]);
      await click(byRole("tab", locale === "de" ? "Felder" : "Fields"));
      await click(
        byRole(
          "button",
          locale === "de"
            ? "Label: „1.234“ ist 1,234"
            : "Label: “1.234” is 1.234",
        ),
      );
      expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
      await choose(type, "Text");
      expect(cell(0, 1).textContent).toBe("1.234");
      await choose(
        type,
        locale === "de" ? "Exakte Dezimalzahl" : "Exact decimal",
      );
      // The answer holds: no question again.
      expect(queryByRole("dialog")).toBeNull();
      expect([marked(0, 1), marked(1, 1)]).toEqual([false, false]);
      await click(locale === "de" ? speichern() : save());
      await settle(50);
      expect(labels(calls)).toEqual(["1.234", "5.678"]);
      await kitDone();
    }
  });
});

/** Between two editors of one test. */
async function kitDone() {
  const { kit } = await import("./reference-test-kit");
  await kit.mounted?.unmount();
  kit.mounted = null;
  document.body.innerHTML = "";
}

describe("ReferenceEditor: the field's question", () => {
  async function pasted() {
    await open(numbers(3), "en");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1,234\n5,678\n12");
  }

  it("is announced when it appears", async () => {
    await pasted();
    const live = announced("price");
    expect(live.textContent).toBe(
      "Price: 2 values read in two ways and stay marked until you say which is meant. What is “1,234”?",
    );
    await click(byRole("tab", "Fields"));
    await click(byRole("button", "Price: “1,234” is 1234"));
    expect(live.textContent).toBe("");
  });

  it("Save points to it: the banner names the question, the fields come forward and its first answer is focused", async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    const calls = stubApi();
    await pasted();
    await click(byRole("tab", "Rows"));
    expect(cell(0, 2).textContent).toContain(
      "This value reads in two ways. Answer the question under its field, or enter it again.",
    );
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    expect(byRole("alert").textContent).toBe(
      "Row 1, Price: This value reads in two ways. Answer the question under its field, or enter it again.",
    );
    expect(byRole("tab", "Fields").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(
      byRole("button", "Price: “1,234” is 1234"),
    );
  });

  it("the answer can be changed: the field says which reading is in use and switches to the other", async () => {
    const calls = stubApi();
    await pasted();
    await click(byRole("tab", "Fields"));
    await click(byRole("button", "Price: “1,234” is 1.234"));
    expect(cell(0, 2).textContent).toBe("1.234");
    const change = byRole("button", "Price: read “1,234” as 1234 instead");
    expect(change.textContent).toBe("Read it as 1234 instead");
    expect(change.parentElement!.parentElement!.textContent).toContain(
      "2 values are read as you said: “1,234” is 1.234.",
    );
    await click(change);
    expect([0, 1, 2].map((row) => cell(row, 2).textContent)).toEqual([
      "1234",
      "5678",
      "12",
    ]);
    expect(
      byRole("button", "Price: read “1,234” as 1.234 instead"),
    ).toBeTruthy();
    await click(save());
    await settle(50);
    expect(prices(calls)).toEqual([1234, 5678, 12]);
  });

  it("a cell typed over leaves the question; with none left the question goes", async () => {
    await pasted();
    await editCell(0, 2, "7");
    await editCell(1, 2, "8");
    expect([marked(0, 2), marked(1, 2)]).toEqual([false, false]);
    await click(byRole("tab", "Fields"));
    expect(queryByRole("button", "Price: “1,234” is 1234")).toBeNull();
    expect(queryByRole("button", "Price: “5,678” is 5678")).toBeNull();
  });
});

describe("ReferenceEditor: an answer never reads later text silently", () => {
  it("English page: after “1,234 is 1.234”, a later block of 1,234, 2,000, 3,500 is marked and asked about, not saved as 1.234, 2, 3.5", async () => {
    const calls = stubApi();
    await open(numbers(2), "en");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1,234\n5,678");
    await click(byRole("tab", "Fields"));
    await click(byRole("button", "Price: “1,234” is 1.234"));
    // The answer's focus goes to its switch, not to the page.
    expect(document.activeElement).toBe(
      byRole("button", "Price: read “1,234” as 1234 instead"),
    );
    await click(byRole("button", "Add row"));
    await editCell(2, 0, "A-3");
    act(() => cell(2, 2).focus());
    await paste(cell(2, 2), "1,234\n2,000\n3,500");
    // The first block keeps what the answer made it.
    expect([0, 1].map((row) => cell(row, 2).textContent)).toEqual([
      "1.234",
      "5.678",
    ]);
    expect([0, 1, 2, 3, 4].map((row) => marked(row, 2))).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    // Asked again, about the new values only.
    const again = byRole("button", "Price: “1,234” is 1234");
    expect(again.parentElement!.parentElement!.textContent).toContain(
      "3 values read in two ways",
    );
    await click(again);
    await editCell(3, 0, "A-4");
    await editCell(4, 0, "A-5");
    await click(save());
    await settle(50);
    expect(prices(calls)).toEqual([1.234, 5.678, 1234, 2000, 3500]);
  });

  it("German: after the answer, text typed into the field as Text is asked about when it is a number again", async () => {
    const calls = stubApi();
    await open(labelled(["1.234", "5.678", "x"]), "de");
    const type = byRole("combobox", "Typ von Label");
    await editCell(2, 1, "");
    await choose(type, "Gleitkommazahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    await click(byRole("tab", "Felder"));
    await click(byRole("button", "Label: „1.234“ ist 1,234"));
    await choose(type, "Text");
    await editCell(2, 1, "2.500");
    await choose(type, "Gleitkommazahl");
    await click(byRole("button", "Typ ändern", byRole("dialog")));
    expect([0, 1, 2].map((row) => marked(row, 1))).toEqual([
      false,
      false,
      true,
    ]);
    expect([0, 1].map((row) => cell(row, 1).textContent)).toEqual([
      "1,234",
      "5,678",
    ]);
    await click(speichern());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await editCell(2, 1, "2500");
    await click(speichern());
    await settle(50);
    expect(labels(calls)).toEqual([1.234, 5.678, 2500]);
  });
});

describe("ReferenceEditor: a reading the values chose against the page's notation is shown", () => {
  it("English page: 20 × 1,234 beside 12,5 are read with a decimal comma, the field says so, and the switch reads all 21 again", async () => {
    await open(numbers(21), "en");
    act(() => cell(0, 2).focus());
    await paste(
      cell(0, 2),
      [...Array.from({ length: 20 }, () => "1,234"), "12,5"].join("\n"),
    );
    expect(cell(0, 2).textContent).toBe("1.234");
    expect(cell(20, 2).textContent).toBe("12.5");
    const line =
      "20 values are read the way the field's other values are written: “1,234” is 1.234.";
    expect(announced("price").textContent).toBe("Price: " + line);
    await click(byRole("tab", "Fields"));
    const change = byRole("button", "Price: read “1,234” as 1234 instead");
    expect(change.parentElement!.parentElement!.textContent).toContain(line);
    await click(change);
    expect(cell(0, 2).textContent).toBe("1234");
    expect(cell(19, 2).textContent).toBe("1234");
    // 12,5 is no number with a decimal point: marked, not dropped.
    expect(marked(20, 2)).toBe(true);
    expect(cell(20, 2).textContent).toContain("12,5");
    expect(announced("price").textContent).toBe("");
  });

  it("settled the way the page writes numbers, nothing is said", async () => {
    await open(numbers(3), "en");
    act(() => cell(0, 2).focus());
    await paste(cell(0, 2), "1,234\n5,678\n12.5");
    expect(cell(0, 2).textContent).toBe("1234");
    await click(byRole("tab", "Fields"));
    expect(
      queryByRole("button", "Price: read “1,234” as 1.234 instead"),
    ).toBeNull();
  });
});

describe("ReferenceEditor: a reading does not outlive its evidence (#1181)", () => {
  /** English page: 20 × 1,234 and 12,5, read with a decimal comma. */
  async function typo() {
    const calls = stubApi();
    await open(numbers(21), "en");
    act(() => cell(0, 2).focus());
    await paste(
      cell(0, 2),
      [...Array.from({ length: 20 }, () => "1,234"), "12,5"].join("\n"),
    );
    expect(cell(0, 2).textContent).toBe("1.234");
    return calls;
  }
  const twenty = (value: unknown) => Array.from({ length: 20 }, () => value);

  it.each<[string, () => Promise<void>, unknown[]]>([
    // (The cell shows 12.5, the value read; typing that again is no edit.)
    [
      "corrected to 12.75",
      () => editCell(20, 2, "12.75"),
      [...twenty(1234), 12.75],
    ],
    ["cleared", () => editCell(20, 2, ""), [...twenty(1234), null]],
    [
      "its row removed",
      async () => {
        await click(byRole("checkbox", "Select row 21"));
        await click(byRole("button", "Remove 1 row"));
      },
      twenty(1234),
    ],
  ])(
    "12,5 %s: the 20 × 1,234 are marked, Save waits, and the answer decides",
    async (_name, change, expected) => {
      const calls = await typo();
      await change();
      expect(Array.from({ length: 20 }, (_, row) => marked(row, 2))).toEqual(
        twenty(true),
      );
      await click(save());
      await settle(30);
      expect(writes(calls)).toEqual([]);
      // The field no longer says the values chose a reading: it asks.
      await click(byRole("tab", "Fields"));
      expect(
        queryByRole("button", "Price: read “1,234” as 1234 instead"),
      ).toBeNull();
      await click(byRole("button", "Price: “1,234” is 1234"));
      await click(save());
      await settle(50);
      expect(prices(calls)).toEqual(expected);
    },
  );

  it.each<[string, () => Promise<void>, string, number]>([
    ["a typed 1,234", () => editCell(2, 2, "1,234"), "1,234", 1234],
    [
      "one pasted 2,000",
      async () => {
        act(() => cell(2, 2).focus());
        await paste(cell(2, 2), "2,000");
      },
      "2,000",
      2000,
    ],
  ])(
    "German, after “the dot is decimal”: %s is marked and asked about, never saved in the page's notation",
    async (_name, enter, value, meant) => {
      const calls = stubApi();
      await open(numbers(3), "de");
      act(() => cell(0, 2).focus());
      await paste(cell(0, 2), "1.234\n5.678");
      await click(byRole("tab", "Felder"));
      await click(byRole("button", "Price: „1.234“ ist 1,234"));
      await click(byRole("tab", "Zeilen"));
      await enter();
      expect([0, 1, 2].map((row) => marked(row, 2))).toEqual([
        false,
        false,
        true,
      ]);
      await click(speichern());
      await settle(30);
      expect(writes(calls)).toEqual([]);
      await click(byRole("button", `Price: „${value}“ ist ${meant}`));
      await click(speichern());
      await settle(50);
      expect(prices(calls)).toEqual([1.234, 5.678, meant]);
    },
  );

  it("each field announces in its own live region: another field's question does not repeat a standing line", async () => {
    const stored = numbers(21);
    stored.definition.fields[1]!.type = "number";
    for (const record of stored.records) record.values.label = 2;
    await open(stored, "en");
    act(() => cell(0, 2).focus());
    await paste(
      cell(0, 2),
      [...Array.from({ length: 20 }, () => "1,234"), "12,5"].join("\n"),
    );
    const price = announced("price");
    const line =
      "Price: 20 values are read the way the field's other values are written: “1,234” is 1.234.";
    expect(price.textContent).toBe(line);
    act(() => cell(0, 1).focus());
    await paste(cell(0, 1), "1,234\n5,678");
    expect(announced("label").textContent).toBe(
      "Label: 2 values read in two ways and stay marked until you say which is meant. What is “1,234”?",
    );
    expect(announced("price")).toBe(price);
    expect(price.textContent).toBe(line);
  });
});

describe("ReferenceEditor: a whole number too large to store", () => {
  it("says so, instead of asking for a whole number", async () => {
    const calls = stubApi();
    const stored = table(1);
    stored.definition.fields[2]!.type = "integer";
    stored.records[0]!.values.price = 5;
    await open(stored);
    await editCell(0, 2, "9007199254740993");
    expect(marked(0, 2)).toBe(true);
    expect(cell(0, 2).textContent).toContain(
      "This whole number is too large to store exactly. Change the field to Exact decimal.",
    );
    await click(save());
    await settle(30);
    expect(writes(calls)).toEqual([]);
    await editCell(0, 2, "9007199254740991");
    expect(marked(0, 2)).toBe(false);
  });
});
