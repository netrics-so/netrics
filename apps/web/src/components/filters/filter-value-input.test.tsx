// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardDataFilter } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { byRole } from "@/test/roles";
import { settle } from "@/test/interact";

import { FilterValueInput } from "./filter-value-input";

/*
 * A shared filter's value field (web UI redesign, stage 5, Task 18, fix
 * round 1): its values are read once the person reaches the field, not
 * when it is shown (the Filters tab shows two per filter, the phone sheet
 * one per filter).
 */

const W = "00000000-0000-4000-8000-000000000001";
const region: DashboardDataFilter = {
  id: "region",
  name: "Region",
  type: "string",
  mode: "values",
  mappings: [
    { modelId: "00000000-0000-4000-8000-0000000000aa", dimensionId: "region" },
  ],
  defaultValue: null,
};

let reads: string[] = [];
/** The labels the values read answers with (none: a table's values). */
let labels: string[] | undefined;
let mounted: { unmount(): Promise<void> } | null = null;
beforeEach(() => {
  reads = [];
  labels = undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      reads.push(new URL(String(input), "http://localhost").pathname);
      return Response.json(
        labels
          ? { values: ["EU"], labels, total: 1, offset: 0 }
          : { values: ["EU", "US"], total: 2, offset: 0 },
      );
    }),
  );
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("FilterValueInput", () => {
  it("mounting reads no values; reaching the field reads them once", async () => {
    mounted = await mountI18n(
      <FilterValueInput
        workspaceId={W}
        filter={region}
        label="Default selection"
        value={null}
        onChange={() => {}}
      />,
    );
    await settle(300);
    expect(reads).toEqual([]);
    await act(async () => byRole("combobox", "Default selection").focus());
    await settle(300);
    expect(reads).toEqual([
      "/v1/workspaces/" +
        W +
        "/dashboards/models/" +
        "00000000-0000-4000-8000-0000000000aa/dimensions/region/values",
    ]);
  });

  it("a chosen table value reads as it is, without a read", async () => {
    mounted = await mountI18n(
      <FilterValueInput
        workspaceId={W}
        filter={{
          ...region,
          mappings: [{ table: "manual:regions", fieldId: "region" }],
        }}
        label="Default selection"
        value={{ kind: "values", values: ["EU"] }}
        onChange={() => {}}
      />,
    );
    await settle(300);
    expect(reads).toEqual([]);
    expect(byRole("combobox", "Default selection").textContent).toContain("EU");
  });

  it("a chosen model value is named by its label before the field is opened", async () => {
    labels = ["Europe"];
    mounted = await mountI18n(
      <FilterValueInput
        workspaceId={W}
        filter={region}
        label="Default selection"
        value={{ kind: "values", values: ["EU"] }}
        onChange={() => {}}
      />,
    );
    await settle(500);
    expect(reads.length).toBeGreaterThan(0);
    const field = byRole("combobox", "Default selection");
    expect(field.textContent).toContain("Europe");
    expect(field.textContent).not.toContain("EU,");
  });
});
