// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { PERIODS, periodLabel } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { choose, optionsOf } from "@/test/interact";
import { accessibleDescription, byRole } from "@/test/roles";

import { PeriodField } from "./period-field";

/*
 * The period a metric or a compare widget reads: one field for both, the
 * periods in their order, named in the reader's language.
 */

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("PeriodField", () => {
  it("offers every period and sets the one chosen", async () => {
    const changed = vi.fn();
    mounted = await mountI18n(
      <PeriodField value="last_7_days" onValueChange={changed} />,
    );
    const field = byRole("combobox", "Period");
    expect(field.textContent).toContain(periodLabel("last_7_days", "en"));
    expect(await optionsOf(field)).toEqual(
      PERIODS.map((period) => periodLabel(period, "en")),
    );
    await choose(field, periodLabel("today", "en"));
    expect(changed).toHaveBeenLastCalledWith("today");
  });

  it("takes a line under the label, in both languages", async () => {
    mounted = await mountI18n(
      <PeriodField
        value="today"
        onValueChange={() => {}}
        description="Shared by both sides."
      />,
      "de",
    );
    const field = byRole("combobox", "Zeitraum");
    expect(accessibleDescription(field)).toContain("Shared by both sides.");
    expect(field.textContent).toContain(periodLabel("today", "de"));
  });
});
