// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { DATA_PAGE, neighbours } from "./use-list-return";

/*
 * The row neighbours are read from the Data page's own list, found by the
 * page's own marker (DATA_PAGE), not by a package-internal attribute: a
 * table outside it (another layer, a hidden copy) never counts.
 */

afterEach(() => {
  document.body.replaceChildren();
});

function table(ids: string[]): string {
  return `<table><tbody>${ids
    .map((id) => `<tr><td><a href="#" data-row-id="${id}">${id}</a></td></tr>`)
    .join("")}</tbody></table>`;
}

describe("neighbours", () => {
  it("reads the rows of the Data page's own list only", () => {
    document.body.innerHTML = `
      <div ${DATA_PAGE}=""><span id="anchor"></span>${table(["a", "b", "c"])}</div>
      <div>${table(["x", "y"])}</div>`;
    const anchor = document.getElementById("anchor");
    expect(neighbours(anchor, "c")).toEqual({
      rowId: "c",
      next: null,
      previous: "b",
    });
    expect(neighbours(anchor, "x")).toEqual({
      rowId: "x",
      next: null,
      previous: null,
    });
  });
});
