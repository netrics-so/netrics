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

  // A caller's element may arrive as a lazy reference (#1227): its
  // `props` and `type` are not there until it is resolved. Every element
  // a caller gave is read through lib/caller-element.ts (`callerElement`,
  // `oneCallerElement`): no `.props` of, and no `cloneElement` on, a
  // value that did not come from there, no `Children.only` (it refuses a
  // lazy reference) and no `isValidElement` outside the helper.
  const fromHelper = (text: string, name: string) =>
    new RegExp(
      `\\b${name}\\s*=\\s*(?:\\w+\\s*\\?\\s*)?(?:\\(\\s*)?(?:one)?[cC]allerElement\\b`,
    ).test(text);
  /** Values that are not a caller's element, by file. */
  const NOT_CALLER_ELEMENTS: Record<string, string[]> = {
    // The held layout's props (state), compared by identity.
    "components/split-pane.tsx": ["held"],
    // The package's own control (a Button's or IconButton's), not a
    // caller's element.
    "lib/disabled-reason-tooltip.tsx": ["children"],
  };

  it("reads a caller's element only through callerElement", () => {
    const offenders: string[] = [];
    for (const { name, text } of sources) {
      if (name === "lib/caller-element.ts") continue;
      const allowed = NOT_CALLER_ELEMENTS[name] ?? [];
      const check = (what: string, value: string) => {
        if (!allowed.includes(value) && !fromHelper(text, value))
          offenders.push(`${name}: ${what} ${value}`);
      };
      for (const [, value] of text.matchAll(/\b(\w+)\.props\b/g))
        check(".props of", value!);
      for (const [, value] of text.matchAll(/\bcloneElement\(\s*(\w+)\s*[,)]/g))
        check("cloneElement on", value!);
      if (/\bChildren\.only\(/.test(text))
        offenders.push(`${name}: Children.only`);
      if (
        /\bisValidElement\b/.test(text) &&
        // After Children.toArray, which resolves lazy references.
        name !== "components/card-grid.tsx"
      )
        offenders.push(`${name}: isValidElement`);
    }
    expect(offenders).toEqual([]);
  });

  it("the check sees a direct read and accepts one through the helper", () => {
    expect(
      fromHelper("const element = render as ReactElement;", "element"),
    ).toBe(false);
    expect(
      fromHelper('const element = oneCallerElement(render, "x");', "element"),
    ).toBe(true);
    expect(
      fromHelper(
        'const link = rowLink\n ? oneCallerElement(rowLink(row), "x")',
        "link",
      ),
    ).toBe(true);
  });
});
