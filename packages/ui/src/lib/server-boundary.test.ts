import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// A Server Component may build the elements a component of this package
// receives (children, a slot, a `render` link). Next sends a client
// component that is such an element's type as a lazy reference, so on the
// client `element.type` is a lazy wrapper, never the component itself: a
// check of an element's type against a component (`child.type === X`)
// passes in a unit test and fails in the app (#1224, PageHeader's actions,
// now data). The package inspects what it is given by shape (data,
// `isValidElement`, its props) or in the DOM, never by element type.
const sources = ["components", "lib"].flatMap((folder) =>
  readdirSync(new URL(`../${folder}/`, import.meta.url))
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => ({
      name: `${folder}/${name}`,
      text: readFileSync(
        new URL(`../${folder}/${name}`, import.meta.url),
        "utf8",
      ),
    })),
);

describe("elements across the server/client boundary", () => {
  it("reads the sources", () => {
    expect(sources.length).toBeGreaterThan(50);
  });

  it("no component compares an element's type", () => {
    const offenders = sources
      .filter(({ text }) =>
        // `x.type === Component` or `Component === x.type` (an event's
        // or an input's `type === "…"` is a string, not this).
        /\.type\s*[!=]==?\s*[A-Z]|\b[A-Z]\w*\s*[!=]==?\s*\w+\.type\b/.test(
          text,
        ),
      )
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });
});
