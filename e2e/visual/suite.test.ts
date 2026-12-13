import { readdirSync } from "node:fs";
import { matchesGlob } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { suiteSpecs } from "./suite.ts";

const dir = fileURLToPath(new URL(".", import.meta.url));

/** The visual specs of this folder. */
const SPECS = readdirSync(dir)
  .filter((file) => file.endsWith(".visual.spec.ts"))
  .sort();

/**
 * The specs a suite runs: matched by testMatch, not by any testIgnore.
 * Matched below the repository (Playwright matches full paths; a checkout
 * under a dot folder would not match `**` here).
 */
function run(suite: string | undefined): string[] {
  const { testMatch, testIgnore } = suiteSpecs(suite);
  return SPECS.filter((file) => {
    const path = `e2e/visual/${file}`;
    return (
      matchesGlob(path, testMatch) &&
      !testIgnore.some((pattern) => matchesGlob(path, pattern))
    );
  });
}

describe("suiteSpecs", () => {
  it("knows the specs it splits", () => {
    expect(SPECS).toEqual(
      expect.arrayContaining([
        "build.visual.spec.ts",
        "data.visual.spec.ts",
        "gallery.visual.spec.ts",
        "tv-safety.visual.spec.ts",
      ]),
    );
  });

  it('"build" matches only build.visual.spec.ts', () => {
    expect(run("build")).toEqual(["build.visual.spec.ts"]);
  });

  it('"pages" ignores gallery and build', () => {
    expect(run("pages")).toEqual(
      SPECS.filter(
        (file) =>
          file !== "gallery.visual.spec.ts" && file !== "build.visual.spec.ts",
      ),
    );
    expect(run("pages")).toContain("tv-safety.visual.spec.ts");
  });

  it('"gallery" matches only the gallery', () => {
    expect(run("gallery")).toEqual(["gallery.visual.spec.ts"]);
  });

  it("unset matches every spec", () => {
    expect(run(undefined)).toEqual(SPECS);
    expect(run("")).toEqual(SPECS);
  });

  it("an unknown suite throws", () => {
    expect(() => suiteSpecs("nope")).toThrow(/"nope"/);
  });
});
