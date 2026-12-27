// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BindableTable } from "@/lib/studio-tables";
import type { PreparationVersion } from "@/lib/use-preparation-versions";

import { renderHook } from "../../../test-hook";
import {
  useBoundTable,
  type BoundTableRef,
  type BoundTableSource,
} from "./use-bound-table";

/*
 * The table a widget binds (#947, #948): the measure's and the rows
 * widget's one resolution of its table, its pinned version and the
 * stand-in for an output a later version removed.
 */

const ORDERS = "00000000-0000-4000-8000-0000000000aa";
const PREPARATION = "00000000-0000-4000-8000-0000000000dd";
const KEPT = `prepared:${PREPARATION}:kept`;
const GONE = `prepared:${PREPARATION}:gone`;
const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});
const tables: BindableTable[] = [
  table({
    id: ORDERS,
    name: "Orders",
    kind: "source",
    fields: [{ id: "id", name: "ID", type: "string", nullable: false }],
  }),
  table({
    id: KEPT,
    name: "Teams",
    kind: "prepared",
    schemaVersion: 3,
    fields: [{ id: "team", name: "Team", type: "string", nullable: false }],
  }),
];
// Version 1 had an amount in "kept" and an output "gone" the latest lacks.
const versions: PreparationVersion[] = [
  { version: 3, createdAt: "2026-12-02T10:00:00.000Z", active: true },
  {
    version: 1,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    outputs: {
      kept: [
        { id: "team", name: "Team", type: "string", nullable: false },
        { id: "amount", name: "Amount", type: "number", nullable: false },
      ],
      gone: [{ id: "city", name: "City", type: "string", nullable: true }],
    },
  },
];

type Input = { ref: BoundTableRef | null } & BoundTableSource;
const source: BoundTableSource = { tables, workspaceId: "workspace", versions };

let hook: { unmount(): Promise<void> } | null = null;
async function mount(input: Input) {
  const view = await renderHook(
    ({ ref, ...rest }: Input) => useBoundTable(ref, rest),
    input,
  );
  hook = view;
  return view;
}
afterEach(async () => {
  await hook?.unmount();
  hook = null;
  vi.unstubAllGlobals();
});

describe("useBoundTable", () => {
  it("a pinned version stays pinned and reads that version's fields", async () => {
    const view = await mount({ ref: { ref: KEPT, version: 1 }, ...source });
    const bound = view.current();
    expect(bound.pin).toBe("ready");
    expect(bound.unresolved).toBe(false);
    expect(bound.listed?.name).toBe("Teams");
    expect(bound.preparationId).toBe(PREPARATION);
    expect(bound.output).toBe("kept");
    expect(bound.pinned?.version).toBe(1);
    // Version 1's own fields, not the latest output's.
    expect(bound.table?.fields.map((field) => field.id)).toEqual([
      "team",
      "amount",
    ]);
    expect(bound.standIn).toBeNull();
  });

  it("an unpinned table reads the table as listed", async () => {
    const view = await mount({ ref: { ref: ORDERS }, ...source });
    const bound = view.current();
    expect(bound.pin).toBe("none");
    expect(bound.preparationId).toBeUndefined();
    expect(bound.table).toBe(tables[0]);
  });

  it("a removed output gives the stand-in, with the pinned version's fields", async () => {
    const view = await mount({ ref: { ref: GONE, version: 1 }, ...source });
    const bound = view.current();
    expect(bound.listed).toBeUndefined();
    expect(bound.standIn).toMatchObject({
      id: GONE,
      name: "gone",
      kind: "prepared",
      schemaVersion: 1,
    });
    expect(bound.table?.id).toBe(GONE);
    expect(bound.table?.fields.map((field) => field.id)).toEqual(["city"]);
    expect(bound.unresolved).toBe(false);
  });

  it("is unresolved when the pinned version is gone: no fields fall back to the latest", async () => {
    // Every page read and version 2 is not there: it was never published.
    const view = await mount({ ref: { ref: KEPT, version: 2 }, ...source });
    const bound = view.current();
    expect(bound.pin).toBe("failed");
    expect(bound.unresolved).toBe(true);
    expect(bound.table).toBeUndefined();
  });

  it("reads nothing for a widget not bound to a table", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const view = await mount({
      ref: null,
      tables,
      workspaceId: "workspace",
    });
    const bound = view.current();
    expect(bound.pin).toBe("none");
    expect(bound.listed).toBeUndefined();
    expect(bound.table).toBeUndefined();
    expect(bound.unresolved).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
