// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { byRole } from "@/test/roles";

import { click } from "../test-studio";
import { KeptSelect } from "./kept-select";

// A list that loses the chosen entry once another is chosen (web UI
// redesign, stage 5, Task 15): the new choice stays, and so does the focus.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const chosen: string[] = [];
function Field() {
  const [value, setValue] = useState("total");
  return (
    <KeptSelect
      id="field"
      aria-label="Field"
      value={value}
      options={[
        { value: ":rows", label: "Rows" },
        ...(value === "total"
          ? [{ value: "total", label: "total (not in the table)" }]
          : []),
        { value: "amount", label: "Amount" },
      ]}
      onValueChange={(next) => {
        chosen.push(next);
        setValue(next);
      }}
    />
  );
}

describe("a list that loses the chosen entry", () => {
  it("keeps the new choice and the focus", async () => {
    mounted = await mountI18n(<Field />);
    await click(byRole("combobox", "Field"));
    await click(byRole("option", "Rows"));
    const field = byRole("combobox", "Field");
    expect(chosen).toEqual([":rows"]);
    expect(field.textContent).toContain("Rows");
    expect(document.activeElement).toBe(field);
  });
});
