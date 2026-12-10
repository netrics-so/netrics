// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DataField } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { choose, click, optionsOf, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  byLabel,
  byRole,
  queryByRole,
} from "@/test/roles";

import { ReferenceFieldOptions } from "./reference-field-options";

const amount: DataField = {
  id: "amount",
  name: "Amount",
  type: "decimal",
  nullable: true,
};
const FIELDS: DataField[] = [
  amount,
  { id: "code", name: "Currency code", type: "string", nullable: true },
  { id: "day", name: "Day", type: "date", nullable: true },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

let latest: DataField = amount;
function Options({
  field,
  required = false,
  onCurrency = () => {},
}: {
  field: DataField;
  required?: boolean;
  onCurrency?: (id: string) => void;
}) {
  const [value, setValue] = useState(field);
  latest = value;
  return (
    <ReferenceFieldOptions
      field={value}
      fields={FIELDS}
      required={required}
      onChange={(patch) => setValue((current) => ({ ...current, ...patch }))}
      onCurrency={onCurrency}
    />
  );
}

describe("ReferenceFieldOptions", () => {
  it("chooses a currency column whose id is none as itself", async () => {
    const onCurrency = vi.fn();
    mounted = await mountI18n(
      <ReferenceFieldOptions
        field={amount}
        fields={[
          ...FIELDS,
          { id: "none", name: "None code", type: "string", nullable: true },
        ]}
        required={false}
        onChange={() => {}}
        onCurrency={onCurrency}
      />,
    );
    await choose(byRole("combobox", "Currency column"), "None code");
    expect(onCurrency).toHaveBeenLastCalledWith("none");
    await choose(
      byRole("combobox", "Currency column"),
      "Not a monetary amount",
    );
    expect(onCurrency).toHaveBeenLastCalledWith("");
  });

  it("opens from a named summary, with the unit explained", async () => {
    mounted = await mountI18n(<Options field={amount} />);
    const summary = byRole("button", "Column options");
    expect(summary.closest("details")?.open).toBe(false);
    await click(summary);
    const unit = byLabel("Unit");
    expect(accessibleDescription(unit)).toContain("Use a currency column");
    await typeInto(unit, "kg");
    expect(latest.unit).toBe("kg");
  });

  it("offers fitting currency columns for an exact number, and none", async () => {
    const onCurrency = vi.fn();
    mounted = await mountI18n(
      <Options field={amount} onCurrency={onCurrency} />,
    );
    const currency = byRole("combobox", "Currency column");
    expect(await optionsOf(currency)).toEqual([
      "Not a monetary amount",
      "Currency code",
    ]);
    await choose(currency, "Currency code");
    expect(onCurrency).toHaveBeenCalledWith("code");
    await choose(currency, "Not a monetary amount");
    expect(onCurrency).toHaveBeenLastCalledWith("");
    await typeInto(byLabel("Decimal places (optional)"), "2");
    expect(latest.scale).toBe(2);
    // A number gets its display format.
    expect(byRole("combobox", "Format")).toBeTruthy();
  });

  it("has no currency or scale for text, and keeps a required column filled", async () => {
    mounted = await mountI18n(
      <Options field={{ ...FIELDS[1]!, nullable: false }} required />,
      "de",
    );
    expect(queryByRole("combobox", "Währungsspalte")).toBeNull();
    expect(queryByRole("combobox", "Format")).toBeNull();
    const missing = byRole("checkbox", "Fehlende Werte erlauben");
    expect(missing.getAttribute("aria-checked")).toBe("false");
    expect(
      missing.hasAttribute("data-disabled") ||
        missing.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });
});
