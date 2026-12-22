import { describe, expect, it } from "vitest";

import { projectContents, projectName } from "./projects";

describe("projectName", () => {
  it("refuses a name of spaces", () => {
    expect(projectName("")).toEqual({ error: "empty" });
    expect(projectName("   ")).toEqual({ error: "empty" });
    expect(projectName("\t \n")).toEqual({ error: "empty" });
  });

  it("takes 100 characters and refuses 101", () => {
    expect(projectName("a".repeat(100))).toEqual({ name: "a".repeat(100) });
    expect(projectName("a".repeat(101))).toEqual({ error: "too-long" });
  });

  it("trims surrounding space, also before counting", () => {
    expect(projectName("  Mobile apps  ")).toEqual({ name: "Mobile apps" });
    expect(projectName(`  ${"a".repeat(100)}  `)).toEqual({
      name: "a".repeat(100),
    });
    expect(projectName("Mobile  apps")).toEqual({ name: "Mobile  apps" });
  });
});

describe("projectContents", () => {
  const A = "a";
  const B = "b";

  it("counts each project's dashboards and sources", () => {
    const contents = projectContents(
      [A, B],
      [{ projectId: A }, { projectId: A }, { projectId: B }],
      [{ projectId: B }, { projectId: B }],
    );
    expect(contents.get(A)).toEqual({ dashboards: 2, sources: 0 });
    expect(contents.get(B)).toEqual({ dashboards: 1, sources: 2 });
  });

  it("ignores items without a project and of other projects", () => {
    const contents = projectContents(
      [A],
      [{ projectId: null }, { projectId: "other" }, { projectId: A }],
      [{ projectId: null }],
    );
    expect(contents.get(A)).toEqual({ dashboards: 1, sources: 0 });
    expect([...contents.keys()]).toEqual([A]);
  });

  it("is null for every project when either list could not be read", () => {
    for (const [dashboards, connections] of [
      [null, [{ projectId: A }]],
      [[{ projectId: A }], null],
      [null, null],
    ] as const) {
      const contents = projectContents([A, B], dashboards, connections);
      expect(contents.get(A)).toBeNull();
      expect(contents.get(B)).toBeNull();
    }
  });
});
