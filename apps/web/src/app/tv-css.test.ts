import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// TV mode, kiosks and the Studio canvas keep their own look (tv.css): the
// admin body's `antialiased` (admin.css) is undone for them, in every
// browser, so dashboard text renders as it did before the redesign.
const tv = readFileSync(new URL("./tv.css", import.meta.url), "utf8");

describe("tv.css", () => {
  it("resets both font smoothing properties that `antialiased` sets", () => {
    expect(tv).toContain("-webkit-font-smoothing: initial;");
    // Firefox on macOS reads only this one.
    expect(tv).toContain("-moz-osx-font-smoothing: initial;");
  });
});
