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
        "admin.visual.spec.ts",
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

  it('"admin" matches admin.visual.spec.ts and the admin-<name> specs only', () => {
    const admin = SPECS.filter(
      (file) =>
        file === "admin.visual.spec.ts" ||
        /^admin-[\w-]+\.visual\.spec\.ts$/.test(file),
    );
    expect(admin).toContain("admin-account.visual.spec.ts");
    expect(run("admin")).toEqual(admin);
    // Matched by its own name: "admin" inside another name is not.
    expect(
      matchesGlob(
        "e2e/visual/sysadmin.visual.spec.ts",
        suiteSpecs("admin").testMatch,
      ),
    ).toBe(false);
  });

  it('"pages" ignores gallery, build, admin and studio', () => {
    expect(run("pages")).toEqual(
      SPECS.filter(
        (file) =>
          ![
            "gallery.visual.spec.ts",
            "build.visual.spec.ts",
            "admin.visual.spec.ts",
          ].includes(file) &&
          !file.startsWith("admin-") &&
          !file.startsWith("studio"),
      ),
    );
    expect(run("pages")).toContain("tv-safety.visual.spec.ts");
    expect(run("pages")).not.toContain("studio-states.visual.spec.ts");
  });

  it('"studio" matches studio-states.visual.spec.ts and not tv-safety', () => {
    const studio = SPECS.filter((file) =>
      /^studio(-[\w-]+)?\.visual\.spec\.ts$/.test(file),
    );
    expect(studio).toContain("studio-states.visual.spec.ts");
    expect(run("studio")).toEqual(studio);
    // tv-safety snaps the Studio canvas, but it is the wall's suite.
    expect(run("studio")).not.toContain("tv-safety.visual.spec.ts");
    // Matched by its own name: "studio" inside another name is not.
    expect(
      matchesGlob(
        "e2e/visual/gallery-studio.visual.spec.ts",
        suiteSpecs("studio").testMatch,
      ),
    ).toBe(false);
  });

  it('"gallery" matches only the gallery', () => {
    expect(run("gallery")).toEqual(["gallery.visual.spec.ts"]);
  });

  it("unset runs the studio suite's specs (only admin waits for its own stack)", () => {
    expect(run(undefined)).toContain("studio-states.visual.spec.ts");
  });

  it("unset ignores the admin suite's specs", () => {
    const others = SPECS.filter(
      (file) => file !== "admin.visual.spec.ts" && !file.startsWith("admin-"),
    );
    expect(run(undefined)).toEqual(others);
    expect(run("")).toEqual(others);
    expect(others).toContain("gallery.visual.spec.ts");
    expect(others).toContain("tv-safety.visual.spec.ts");
  });

  it("an unknown suite throws", () => {
    expect(() => suiteSpecs("nope")).toThrow(/"nope"/);
  });
});
