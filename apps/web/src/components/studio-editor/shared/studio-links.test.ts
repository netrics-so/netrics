import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The Studio's links come from the links modules (lib/build-links.ts and
// its siblings), never spelled by hand: one place for each page's address
// and its encoding (#1455; stage 3's rule for every area).

// The Studio's folder (this file sits in its shared/ region).
const here = new URL("../", import.meta.url);
const files = (readdirSync(here, { recursive: true }) as string[])
  .filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !/\.test\.tsx?$/.test(file) &&
      !file.endsWith("test-hook.tsx") &&
      !file.includes("test-"),
  )
  .sort();

/** An address of a page spelled in a template literal or a string. */
const HAND_BUILT = /[`"']\/workspaces\/(\$\{|[a-z0-9-]+\/)/;

describe("the Studio's links", () => {
  it("reads the Studio's files (the guard sees what it guards)", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain("bar/studio-bar.tsx");
    // The pattern finds what it is for, and not an API path.
    expect(HAND_BUILT.test("href={`/workspaces/${id}/data`}")).toBe(true);
    expect(HAND_BUILT.test('"/workspaces/w1/data"')).toBe(true);
    expect(HAND_BUILT.test("`/v1/workspaces/${id}/data`")).toBe(false);
  });

  it("no file builds a page's address by hand", () => {
    const found = files.flatMap((file) =>
      readFileSync(new URL(file, here), "utf8")
        .split("\n")
        .flatMap((line, index) =>
          HAND_BUILT.test(line) && !line.trimStart().startsWith("*")
            ? [`${file}:${index + 1}: ${line.trim()}`]
            : [],
        ),
    );
    expect(found).toEqual([]);
  });
});
