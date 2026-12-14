// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { mountI18n } from "@/lib/i18n/test-render";
import { optionsOf } from "@/test/interact";
import { byRole } from "@/test/roles";
import type { DataSource } from "./data-api";
import { overlayDraftSources } from "./data-source-metadata";
import { ColumnSelect } from "@/components/data/fields/columns";
import { AggregateFields } from "@/components/data/fields/aggregate-fields";

const source = (id: string, prefix: string): DataSource => ({
  id,
  name: "Prepared rows",
  kind: "prepared",
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  fields: [
    {
      id: prefix + "_amount",
      name: prefix + " amount",
      type: "decimal",
      nullable: false,
    },
    {
      id: prefix + "_group",
      name: prefix + " group",
      type: "string",
      nullable: false,
    },
  ],
});

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("restored authoring input metadata", () => {
  it("replaces latest field options with historical identities in aggregate and dimension controls", async () => {
    const prepared = "prepared:preparation:output";
    const sources = overlayDraftSources(
      [source(prepared, "new")],
      [source(prepared, "old")],
    );
    const fields = sources[0]!.fields;
    mounted = await mountI18n(
      <>
        <AggregateFields
          fields={fields}
          value={{
            id: "total",
            name: "Total",
            op: "sum",
            fieldId: "old_amount",
          }}
          onChange={() => {}}
        />
        <ColumnSelect
          label="Group"
          fields={fields.filter((field) => field.type === "string")}
          value="old_group"
          onChange={() => {}}
        />
      </>,
    );
    // The Selects (fields.tsx) show the historical columns, chosen, and
    // offer no latest ones.
    const column = byRole("combobox", "Column");
    const group = byRole("combobox", "Group");
    expect(column.textContent).toContain("old amount");
    expect(group.textContent).toContain("old group");
    expect(await optionsOf(column)).toEqual(["old amount"]);
    expect(await optionsOf(group)).toEqual(["old group"]);
    expect(document.body.innerHTML).not.toContain("new_amount");
    expect(document.body.textContent).not.toContain("new amount");
    expect(fields.find((field) => field.id === "old_group")!.type).toBe(
      "string",
    );
  });
  it("adds a removed historical output to source choices while preserving other available sources", () => {
    const latest = source("prepared:preparation:replacement", "new");
    const historic = source("prepared:preparation:removed", "old");
    const sources = overlayDraftSources([latest], [historic]);
    expect(sources.map((entry) => entry.id)).toEqual([latest.id, historic.id]);
    expect(
      sources.find((entry) => entry.id === historic.id)!.fields[0]!.id,
    ).toBe("old_amount");
  });
});
