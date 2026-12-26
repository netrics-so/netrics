// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { DataField } from "@netrics/domain";
import { mountI18n } from "@/lib/i18n/test-render";
import { byRole, queryByRole } from "@/test/roles";
import { FormulaInput } from "./formula-input";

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
