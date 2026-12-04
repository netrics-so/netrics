import { describe, expect, it } from "vitest";
import type { ProjectFilterQuery } from "@netrics/contracts";
import type { DataSource } from "./data-api";
import { loadBindableTables } from "./use-bindable-tables";
import { mergeVersions, pinStatus } from "./use-preparation-versions";

const source = (
  id: string,
  kind: DataSource["kind"] = "manual",
): DataSource => ({
  id,
  name: id,
  kind,
  fields: [],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
});
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";

/** A catalogue loader that records what it was asked for. */
function loader() {
  const asked: (ProjectFilterQuery | undefined)[] = [];
  const load = async (query?: ProjectFilterQuery) => {
    asked.push(query);
    return query
      ? [source(A), source("observations:x", "observations")]
      : [source(A), source(B), source(C)];
  };
  return { asked, load };
}
const scope: ProjectFilterQuery = { project: "p" } as ProjectFilterQuery;

describe("the Studio's table catalogue (review of #1014)", () => {
  it("reads the scoped catalogue alone when it has every bound table", async () => {
    const { asked, load } = loader();
    const result = await loadBindableTables(load, scope, new Set([A]));
    expect(asked).toEqual([scope]);
    expect(result.tables.map((table) => table.id)).toEqual([A]);
  });

  it("adds only the bound tables the scope lacks, from the whole workspace", async () => {
    const { asked, load } = loader();
    const result = await loadBindableTables(load, scope, new Set([A, B]));
    expect(asked).toEqual([scope, undefined]);
    expect(result.tables.map((table) => table.id)).toEqual([A, B]);
  });

  it("reads the whole workspace once without a scope", async () => {
    const { asked, load } = loader();
    const result = await loadBindableTables(load, null, new Set([B]));
    expect(asked).toEqual([undefined]);
    expect(result.tables).toHaveLength(3);
  });
});

describe("a preparation's versions, page by page (review of #1014)", () => {
  const version = (n: number) => ({
    version: n,
    createdAt: "2026-12-01T00:00:00.000Z",
    active: false,
  });
  it("merges older pages and a pinned version, newest first, each once", () => {
    expect(
      mergeVersions(
        [version(30), version(29)],
        [version(29), version(5), version(28)],
      ).map((entry) => entry.version),
    ).toEqual([30, 29, 28, 5]);
  });
});

describe("a pinned version's status (review 2 of #1014)", () => {
  const version = (n: number) => ({
    version: n,
    createdAt: "2026-12-01T00:00:00.000Z",
    active: false,
  });
  const at = (overrides: Partial<Parameters<typeof pinStatus>[0]>) =>
    pinStatus({
      pinned: 1,
      versions: [version(2)],
      next: null,
      failed: false,
      ...overrides,
    });
  it("tells an unresolved pin apart from no pin", () => {
    expect(at({ pinned: undefined })).toBe("none");
    expect(at({ versions: null })).toBe("loading");
    // Older pages remain: the pinned version is read on its own.
    expect(at({ next: 2 })).toBe("loading");
    expect(at({ next: 2, pinFailed: 1 })).toBe("failed");
    expect(at({ failed: true })).toBe("failed");
    // Every page read, and it is not there.
    expect(at({})).toBe("failed");
    expect(at({ versions: [version(1)] })).toBe("ready");
  });
});
