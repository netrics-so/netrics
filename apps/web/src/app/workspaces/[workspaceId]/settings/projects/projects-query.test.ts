import { describe, expect, it } from "vitest";

import { parseProjectsQuery, projectsQueryParams } from "./projects-query";

describe("parseProjectsQuery", () => {
  it("is the active tile and no flyout without parameters", () => {
    expect(parseProjectsQuery({})).toEqual({ show: "active", project: null });
  });

  it("takes an unknown show as active", () => {
    expect(parseProjectsQuery({ show: "nope" }).show).toBe("active");
    expect(parseProjectsQuery({ show: "ARCHIVED" }).show).toBe("active");
    expect(parseProjectsQuery({ show: "archived" }).show).toBe("archived");
  });

  it("reads the first of repeated parameters", () => {
    expect(
      parseProjectsQuery({
        show: ["archived", "active"],
        project: ["new", "other"],
      }),
    ).toEqual({ show: "archived", project: "new" });
    expect(parseProjectsQuery({ show: [], project: [] })).toEqual({
      show: "active",
      project: null,
    });
  });

  it("drops an empty project", () => {
    expect(parseProjectsQuery({ project: "  " }).project).toBeNull();
    expect(parseProjectsQuery({ project: " p1 " }).project).toBe("p1");
  });
});

describe("projectsQueryParams", () => {
  it("writes show only for the archived tile", () => {
    expect(projectsQueryParams({ show: "active" })).toEqual({ show: null });
    expect(projectsQueryParams({ show: "archived" })).toEqual({
      show: "archived",
    });
  });
});
