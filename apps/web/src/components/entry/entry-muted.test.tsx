// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EntryMuted } from "./entry-muted";

/** The quiet line's look, as it was typed by hand before EntryMuted. */
const MUTED_LOOK = /text-\[13px\][^"`]*text-ink-muted/;

const SRC = join(import.meta.dirname, "..", "..");

/** Every .tsx file of the entry pages and their parts, tests left out. */
function entryFiles(): string[] {
  const roots = [join(SRC, "components", "entry"), join(SRC, "app", "(entry)")];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith(".tsx") && !path.endsWith(".test.tsx"))
        files.push(path);
    }
  };
  roots.forEach(walk);
  return files;
}

describe("EntryMuted", () => {
  it("is a paragraph by default and a div on request, with its text", () => {
    const p = renderToStaticMarkup(<EntryMuted>Not confirmed yet.</EntryMuted>);
    expect(p).toMatch(/^<p [^>]*>Not confirmed yet\.<\/p>$/);
    const div = renderToStaticMarkup(
      <EntryMuted as="div" role="status">
        Row
      </EntryMuted>,
    );
    expect(div).toMatch(/^<div [^>]*role="status"[^>]*>Row<\/div>$/);
  });

  it("className places it and keeps its look", () => {
    const html = renderToStaticMarkup(
      <EntryMuted className="mt-2">Line</EntryMuted>,
    );
    expect(html).toContain("mt-2");
    expect(html).toMatch(MUTED_LOOK);
  });

  it("is the one place an entry file writes the quiet line's look", () => {
    const files = entryFiles();
    // A glob that finds nothing would pass by seeing nothing.
    expect(files.length).toBeGreaterThan(10);
    const byHand = files
      .filter((file) => !file.endsWith("entry-muted.tsx"))
      .filter((file) => MUTED_LOOK.test(readFileSync(file, "utf8")))
      .map((file) => relative(SRC, file));
    expect(byHand).toEqual([]);
  });
});
