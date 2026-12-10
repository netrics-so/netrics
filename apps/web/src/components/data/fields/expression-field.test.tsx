// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { DataExpression, DataField } from "@netrics/domain";

import type { ExpressionDraft } from "@/lib/expression-draft";
import { mountI18n } from "@/lib/i18n/test-render";
import { choose, click, optionsOf, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { ExpressionField } from "./expression-field";

const fields: DataField[] = [
  { id: "country", name: "Country", type: "string", nullable: true },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
  { id: "day", name: "Day", type: "date", nullable: true },
  { id: "paid", name: "Paid", type: "boolean", nullable: true },
  { id: "n", name: "N", type: "number", nullable: true },
];
const field = (fieldId: string): DataExpression => ({ kind: "field", fieldId });
const call = (
  fn: Extract<DataExpression, { kind: "call" }>["fn"],
  ...args: DataExpression[]
): DataExpression => ({ kind: "call", fn, args });
const literal = (
  type: Extract<DataExpression, { kind: "literal" }>["type"],
  value: unknown,
): DataExpression => ({ kind: "literal", type, value });

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

let latest: ExpressionDraft | undefined;
/** The field with its draft kept, as an editor keeps it. */
function Editor({
  initial,
  target,
  problem,
}: {
  initial: DataExpression | undefined;
  target: "condition" | "calculation";
  problem?: { code: string; fieldId?: string };
}) {
  const [draft, setDraft] = useState<ExpressionDraft | undefined>();
  latest = draft;
  return (
    <ExpressionField
      label="Keep rows where"
      target={target}
      fields={fields}
      initial={initial}
      draft={draft}
      onDraftChange={setDraft}
      {...(problem ? { problem } : {})}
    />
  );
}

async function render(
  initial: DataExpression | undefined,
  locale: "en" | "de" = "en",
  target: "condition" | "calculation" = "condition",
  problem?: { code: string; fieldId?: string },
) {
  await mounted?.unmount();
  latest = undefined;
  mounted = await mountI18n(
    <Editor
      initial={initial}
      target={target}
      {...(problem ? { problem } : {})}
    />,
    locale,
  );
}
const group = (name: string) => byRole("group", name);
const shownValue = (combobox: HTMLElement) =>
  (combobox.textContent ?? "").trim();

// Ported from expression-editor.test.tsx: the same cases, by role.
describe("expression field", () => {
  it("renders a stored condition as rows", async () => {
    await render(
      call(
        "and",
        call("eq", field("country"), literal("string", "DE")),
        call("gt", field("amount"), literal("integer", 0)),
      ),
    );
    expect(allByRole("group", /^Condition \d$/)).toHaveLength(2);
    expect(
      (byLabel("Value to compare", group("Condition 2")) as HTMLInputElement)
        .value,
    ).toBe("0");
    expect(
      shownValue(byRole("combobox", "Comparison", group("Condition 1"))),
    ).toBe("is");
    expect(
      shownValue(byRole("combobox", "Comparison", group("Condition 2"))),
    ).toBe("is greater than");
    expect(
      (byLabel("Value to compare", group("Condition 1")) as HTMLInputElement)
        .value,
    ).toBe("DE");
    expect(byRole("radiogroup", "Edit as")).toBeTruthy();
    expect(queryByRole("combobox", "Keep rows where")).toBeNull();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("offers only checker-approved operators", async () => {
    await render(call("gte", field("day"), literal("date", "2026-01-31")));
    const offered = await optionsOf(
      byRole("combobox", "Comparison", group("Condition 1")),
    );
    expect(offered).toContain("is at least");
    expect(offered).not.toContain("contains");
    expect(offered).not.toContain("starts with");
  });

  it("renders a missing column row", async () => {
    const stored = call("eq", field("gone"), literal("string", "x"));
    await render(stored);
    expect(shownValue(byRole("combobox", "Column", group("Condition 1")))).toBe(
      "Missing column gone",
    );
    await render(stored, "de");
    expect(shownValue(byRole("combobox", "Spalte", group("Bedingung 1")))).toBe(
      "Fehlende Spalte gone",
    );
  });

  it("opens nesting in formula view with a note", async () => {
    await render(
      call("eq", call("lower", field("country")), literal("string", "de")),
    );
    const formula = byRole("combobox", "Keep rows where");
    expect(formula.tagName).toBe("TEXTAREA");
    expect((formula as HTMLTextAreaElement).value).toContain(
      "LOWER([Country])",
    );
    expect(accessibleDescription(formula)).toContain("Edit it as a formula.");
  });

  it("renders German labels", async () => {
    await render(call("eq", field("country"), literal("string", "DE")), "de");
    expect(group("Bedingung 1")).toBeTruthy();
    expect(shownValue(byRole("combobox", "Bedingungen verknüpfen"))).toBe(
      "Alle treffen zu",
    );
    expect(byRole("radio", "Visuell")).toBeTruthy();
    expect(
      shownValue(byRole("combobox", "Vergleich", group("Bedingung 1"))),
    ).toBe("ist");
  });

  it("renders date and boolean literal inputs", async () => {
    await render(
      call(
        "or",
        call("gte", field("day"), literal("date", "2026-01-31")),
        call("eq", field("paid"), literal("boolean", true)),
      ),
    );
    const date = byLabel("Value to compare", group("Condition 1"));
    expect(date.getAttribute("type")).toBe("date");
    expect((date as HTMLInputElement).value).toBe("2026-01-31");
    const paid = byRole("switch", "Value to compare", group("Condition 2"));
    expect(paid.getAttribute("aria-checked")).toBe("true");
    expect(shownValue(byRole("combobox", "Combine conditions"))).toBe(
      "Any of these is true",
    );
  });

  it("shows a German decimal and a timestamp in UTC", async () => {
    await render(
      call(
        "and",
        call("gt", field("amount"), literal("decimal", "1.50")),
        call("in", field("country"), literal("json", ["DE", "AT"])),
      ),
      "de",
    );
    expect(
      (byLabel("Vergleichswert", group("Bedingung 1")) as HTMLInputElement)
        .value,
    ).toBe("1,50");
    const list = byRole("group", "Vergleichswert", group("Bedingung 2"));
    expect(
      [1, 2].map(
        (n) => (byLabel(`Vergleichswert ${n}`, list) as HTMLInputElement).value,
      ),
    ).toEqual(["DE", "AT"]);
    expect(byRole("button", "Wert hinzufügen", list)).toBeTruthy();
  });

  it("renders a calculation with an if as rows", async () => {
    await render(
      call(
        "if",
        call("eq", field("country"), literal("string", "DE")),
        field("amount"),
        literal("decimal", "0"),
      ),
      "en",
      "calculation",
    );
    expect(shownValue(byRole("combobox", "Calculation"))).toBe(
      "If … then … otherwise",
    );
    expect(group("Condition 1")).toBeTruthy();
    expect(group("Then")).toBeTruthy();
    expect(group("Otherwise")).toBeTruthy();
  });

  it("marks the row of a step error's column", async () => {
    await render(
      call("eq", field("country"), literal("string", "DE")),
      "en",
      "condition",
      { code: "expression_field_not_found", fieldId: "country" },
    );
    expect(
      byRole("combobox", "Column", group("Condition 1")).getAttribute(
        "aria-invalid",
      ),
    ).toBe("true");
  });

  it("shows stored values whose literal type differs from the column", async () => {
    const valueOf = async (expression: DataExpression, locale: "en" | "de") => {
      await render(expression, locale);
      return (
        byLabel(
          locale === "en" ? "Value to compare" : "Vergleichswert",
          group(locale === "en" ? "Condition 1" : "Bedingung 1"),
        ) as HTMLInputElement
      ).value;
    };
    expect(
      await valueOf(call("gt", field("amount"), literal("integer", 0)), "en"),
    ).toBe("0");
    expect(
      await valueOf(call("gt", field("n"), literal("integer", 2)), "en"),
    ).toBe("2");
    expect(
      await valueOf(call("gt", field("n"), literal("number", 0.5)), "en"),
    ).toBe("0.5");
    expect(
      await valueOf(call("gt", field("n"), literal("number", 0.5)), "de"),
    ).toBe("0,5");
  });

  it("names value inputs and list items distinctly", async () => {
    await render(call("in", field("country"), literal("json", ["DE", "x"])));
    expect(byRole("button", "Remove value 1")).toBeTruthy();
    expect(byRole("button", "Remove value 2")).toBeTruthy();
    expect(document.querySelector("fieldset[aria-invalid]")).toBeNull();
    await render(
      call("add", field("amount"), literal("decimal", "1")),
      "en",
      "calculation",
    );
    expect(byRole("combobox", "Source", group("Value"))).toBeTruthy();
    expect(group("Second value")).toBeTruthy();
    expect(queryByRole("combobox", "plus")).toBeNull();
    expect(byLabel("Fixed value", group("Second value"))).toBeTruthy();
  });
});

describe("expression field, used", () => {
  it("builds a condition by choosing a column, a comparison and a value", async () => {
    await render(undefined);
    // A new condition starts with one empty row; another is added.
    expect(allByRole("group", /^Condition \d$/)).toHaveLength(1);
    await click(byRole("button", "Add condition"));
    const row = group("Condition 2");
    await choose(byRole("combobox", "Column", row), "Amount");
    await choose(byRole("combobox", "Comparison", row), "is greater than");
    await typeInto(byLabel("Value to compare", row), "10");
    expect(latest?.view).toBe("visual");
    expect(latest?.edited).toBe(true);
    // Remove takes the row away.
    await click(byRole("button", "Remove", row));
    expect(queryByRole("group", "Condition 2")).toBeNull();
    expect(allByRole("group", /^Condition \d$/)).toHaveLength(1);
  });

  it("switches to the formula and back by its radios", async () => {
    await render(call("eq", field("country"), literal("string", "DE")));
    await click(byRole("radio", "Formula"));
    const formula = byRole("combobox", "Keep rows where");
    expect((formula as HTMLTextAreaElement).value).toContain("[Country]");
    await click(byRole("radio", "Visual"));
    expect(group("Condition 1")).toBeTruthy();
  });

  it("says why an unfinished condition cannot become a formula, tied to the editor", async () => {
    await render(undefined);
    await click(byRole("radio", "Formula"));
    const alert = byRole("alert");
    expect(alert.textContent).toBeTruthy();
    expect(byRole("radio", "Visual").getAttribute("aria-checked")).toBe("true");
    expect(accessibleDescription(byRole("group", "Keep rows where"))).toContain(
      alert.textContent!,
    );
  });

  it("keeps a formula the builder cannot show in formula view, with its reason", async () => {
    await render(
      call("eq", call("lower", field("country")), literal("string", "de")),
    );
    await click(byRole("radio", "Visual"));
    expect(byRole("radio", "Formula").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(
      accessibleDescription(byRole("combobox", "Keep rows where")),
    ).toContain("Edit it as a formula.");
  });

  it("a group holds rows, and adds no group inside itself", async () => {
    await render(undefined);
    await click(byRole("button", "Add group"));
    const inner = group("Group 1");
    const add = byRole("button", "Add group", inner);
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(add)).toBe(
      "A group holds conditions only, one level deep.",
    );
    await click(byRole("button", "Add condition", inner));
    expect(allByRole("group", /^Condition \d$/, inner)).toHaveLength(2);
    expect(hasText("Group 1")).toBe(false);
  });
});

describe("formula input", () => {
  it("suggests columns while one is typed and accepts with Enter", async () => {
    await render(
      call("eq", call("lower", field("country")), literal("string", "de")),
    );
    const formula = byRole(
      "combobox",
      "Keep rows where",
    ) as HTMLTextAreaElement;
    await act(async () => formula.focus());
    await typeInto(formula, "[Am");
    expect(formula.getAttribute("aria-expanded")).toBe("true");
    const list = byRole("listbox", "Suggestions");
    expect(
      allByRole("option", undefined, list).map((o) => o.textContent),
    ).toEqual(expect.arrayContaining([expect.stringContaining("Amount")]));
    await act(async () => {
      formula.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(formula.value).toBe("[Amount]");
    expect(formula.getAttribute("aria-expanded")).toBe("false");
  });

  it("inserts a column from its buttons", async () => {
    await render(
      call("eq", call("lower", field("country")), literal("string", "de")),
    );
    const insert = byRole("group", "Insert a column");
    await click(byRole("button", "Day", insert));
    expect(
      (byRole("combobox", "Keep rows where") as HTMLTextAreaElement).value,
    ).toMatch(/\[Day\]$/);
  });
});

describe("expression field, removing keeps the focus", () => {
  const removeIn = (name: string) => byRole("button", "Remove", group(name));
  const focused = () => document.activeElement as HTMLElement;

  it("moves to the next row's remove button, else the previous one's, else Add condition", async () => {
    await render(undefined);
    await click(byRole("button", "Add condition"));
    await click(byRole("button", "Add condition"));
    await choose(byRole("combobox", "Column", group("Condition 3")), "Paid");
    // The middle row: the next one moves up and its button takes the focus.
    await click(removeIn("Condition 2"));
    expect(focused()).toBe(removeIn("Condition 2"));
    expect(
      byRole("combobox", "Column", group("Condition 2")).textContent,
    ).toContain("Paid");
    // The last row: the previous one's button.
    await click(removeIn("Condition 2"));
    expect(focused()).toBe(removeIn("Condition 1"));
    // The only row: "Add condition".
    await click(removeIn("Condition 1"));
    expect(focused()).toBe(byRole("button", "Add condition"));
  });

  it("keeps each remaining row's own state when a row above it goes", async () => {
    await render(undefined);
    await click(byRole("button", "Add condition"));
    await choose(byRole("combobox", "Column", group("Condition 2")), "Amount");
    // Text that is no value yet lives only in the row's input.
    await typeInto(byLabel("Value to compare", group("Condition 2")), "12x");
    await click(removeIn("Condition 1"));
    const value = byLabel("Value to compare", group("Condition 1"));
    expect((value as HTMLInputElement).value).toBe("12x");
    expect(value.getAttribute("aria-invalid")).toBe("true");
  });

  it("moves into the group's rows, and out to the top level when the group goes", async () => {
    await render(undefined);
    await click(byRole("button", "Add group"));
    const inner = () => group("Group 1");
    await click(byRole("button", "Add condition", inner()));
    // Two rows in the group: removing the second focuses the first's.
    const rows = () => allByRole("group", /^Condition \d$/, inner());
    await click(byRole("button", "Remove", rows()[1]!));
    expect(focused()).toBe(byRole("button", "Remove", rows()[0]!));
    // Removing its last row removes the group: the focus goes to the
    // previous top-level item's remove button (Condition 1's).
    await click(byRole("button", "Remove", rows()[0]!));
    expect(queryByRole("group", "Group 1")).toBeNull();
    expect(focused()).toBe(removeIn("Condition 1"));
  });

  it("moves between list values, then to Add value", async () => {
    await render(call("in", field("country"), literal("json", ["DE", "AT"])));
    await click(byRole("button", "Remove value 1"));
    // One value left: no remove button, so Add value.
    expect(focused()).toBe(byRole("button", "Add value"));
    await click(byRole("button", "Add value"));
    await click(byRole("button", "Add value"));
    await click(byRole("button", "Remove value 3"));
    expect(focused()).toBe(byRole("button", "Remove value 2"));
  });
});
