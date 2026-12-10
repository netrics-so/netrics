import { describe, expect, it } from "vitest";

import { listQueryParams, parseListQuery, searchRows } from "./data-list-query";

describe("a list's URL state", () => {
  it("defaults to name A–Z, page 1 and no search", () => {
    expect(parseListQuery("models", {})).toEqual({
      search: "",
      sort: { columnId: "name", direction: "asc" },
      page: 1,
    });
  });

  it("reads a sort of the list's own columns only", () => {
    expect(parseListQuery("models", { sort: "-measures" }).sort).toEqual({
      columnId: "measures",
      direction: "desc",
    });
    expect(parseListQuery("datasets", { sort: "rows" }).sort).toEqual({
      columnId: "rows",
      direction: "asc",
    });
    // Tables have no measures column: name A–Z.
    expect(parseListQuery("datasets", { sort: "-measures" }).sort).toEqual({
      columnId: "name",
      direction: "asc",
    });
  });

  it.each(["0", "-1", "abc", "1.5", "", "9999999"])(
    "reads page %j as page 1",
    (page) => {
      expect(parseListQuery("models", { page }).page).toBe(1);
    },
  );

  it("keeps a page past the end for the list to clamp", () => {
    expect(parseListQuery("models", { page: "99" }).page).toBe(99);
  });

  it("cuts a search to 200 characters", () => {
    expect(
      parseListQuery("models", { q: "x".repeat(300) }).search,
    ).toHaveLength(200);
  });

  it("leaves the defaults out of the URL", () => {
    expect(listQueryParams(parseListQuery("models", {}))).toEqual({
      q: null,
      sort: null,
      page: null,
    });
    expect(
      listQueryParams({
        search: "rev",
        sort: { columnId: "name", direction: "desc" },
        page: 3,
      }),
    ).toEqual({ q: "rev", sort: "-name", page: "3" });
  });
});

describe("searchRows", () => {
  const rows = [{ name: "Straße" }, { name: "Revenue" }, { name: "Café" }];
  it("finds by name, whatever the case, ß or composed letters", () => {
    expect(searchRows(rows, "STRASSE")).toEqual([{ name: "Straße" }]);
    expect(searchRows(rows, "café")).toEqual([{ name: "Café" }]);
    expect(searchRows(rows, "  ")).toEqual(rows);
    expect(searchRows(rows, "nothing")).toEqual([]);
  });
});
