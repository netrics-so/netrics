// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { formulaCompletions, type DataField } from "@netrics/domain";
import { mountI18n } from "@/lib/i18n/test-render";
import { byRole, queryByRole } from "@/test/roles";
import {
  FormulaInput,
  formulaKeyAction,
  opensByItself,
  type FormulaKey,
} from "./formula-input";

const fields: DataField[] = [
  { id: "revenue", name: "Revenue", type: "decimal", nullable: true },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});
async function render(value: string, locale: "en" | "de" = "en") {
  mounted = await mountI18n(
    <>
      <label htmlFor="f">Formula</label>
      <FormulaInput
        id="f"
        value={value}
        fields={fields}
        onChange={() => undefined}
      />
    </>,
    locale,
  );
}

// Ported from formula-input.test.tsx, by role.
describe("formula input", () => {
  it("renders combobox semantics", async () => {
    await render("[Rev");
    const box = byRole("combobox", "Formula");
    expect(box.getAttribute("aria-autocomplete")).toBe("list");
    expect(box.getAttribute("aria-expanded")).toBe("false");
    expect(box.getAttribute("aria-controls")).toBe("f-suggestions");
    // The list is there, hidden until it has suggestions.
    expect(document.getElementById("f-suggestions")?.getAttribute("role")).toBe(
      "listbox",
    );
  });

  it("renders the argument hint in German", async () => {
    await render("ROUND([Revenue], ", "de");
    const hint = document.getElementById("f-hint")!;
    expect(hint.textContent).toBe("ROUND(Zahl, Nachkommastellen)");
    expect(hint.querySelector("strong")?.textContent).toBe("Nachkommastellen");
    expect(
      byRole("combobox", "Formula").getAttribute("aria-describedby"),
    ).toContain("f-hint");
  });

  it("renders no hint outside a function call", async () => {
    await render("[Revenue] * 2");
    expect(document.getElementById("f-hint")).toBeNull();
    expect(document.querySelector("strong")).toBeNull();
  });

  it("offers the columns as buttons in a named group", async () => {
    await render("");
    expect(
      byRole("button", "Revenue", byRole("group", "Insert a column")),
    ).toBeTruthy();
    expect(queryByRole("listbox")).toBeNull();
  });
});

describe("formula input keys", () => {
  const key = (name: string, extra: Partial<FormulaKey> = {}): FormulaKey => ({
    key: name,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    keyCode: 0,
    ...extra,
  });

  it("opens by itself for names, not for operators", () => {
    const opens = (text: string) =>
      opensByItself(formulaCompletions(text, text.length, fields), text.length);
    expect(opens("[Rev")).toBe(true);
    expect(opens("ROU")).toBe(true);
    // Tab and Enter after an operand keep their meaning.
    expect(opens("[Revenue] ")).toBe(false);
    expect(opens("[Revenue] + ")).toBe(false);
  });

  it("accepts only on plain Enter or Tab", () => {
    expect(formulaKeyAction(key("Enter"), true)).toBe("accept");
    expect(formulaKeyAction(key("Tab"), true)).toBe("accept");
    for (const modifier of ["shiftKey", "ctrlKey", "metaKey", "altKey"])
      for (const name of ["Enter", "Tab"])
        expect(
          formulaKeyAction(key(name, { [modifier]: true }), true),
          `${modifier} ${name}`,
        ).toBeNull();
    expect(formulaKeyAction(key("Enter"), false)).toBeNull();
    expect(formulaKeyAction(key("ArrowDown"), true)).toBe("next");
    expect(formulaKeyAction(key("ArrowUp"), true)).toBe("previous");
    expect(formulaKeyAction(key("Escape"), true)).toBe("close");
    expect(formulaKeyAction(key(" ", { ctrlKey: true }), false)).toBe("open");
  });

  it("ignores keys while an input method composes", () => {
    for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(formulaKeyAction(key("Enter", extra), true)).toBeNull();
      expect(formulaKeyAction(key("ArrowDown", extra), true)).toBeNull();
      expect(
        formulaKeyAction(key(" ", { ctrlKey: true, ...extra }), false),
      ).toBeNull();
    }
  });
});
