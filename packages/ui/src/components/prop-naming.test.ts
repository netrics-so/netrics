import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/*
 * One prop naming: `title` for a heading, `label` for a control's accessible
 * name, `description` for the line under either. These older names for the
 * same ideas must not come back in a component's props.
 */
const BANNED = [
  "help",
  "context",
  "note",
  "heading",
  "meta",
  "subtitle",
  "caption",
  "hint",
];

/** Props that keep a banned name on purpose. */
const ALLOWED: { file: string; prop: string }[] = [
  // A short shortcut or detail at the end of a command row, not a description.
  { file: "command.tsx", prop: "hint" },
];

const dir = import.meta.dirname;
const declaration = new RegExp(`^\\s*(${BANNED.join("|")})\\??\\s*:`, "gm");

describe("prop naming", () => {
  it("uses no older name for title, label or description", () => {
    const found: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".tsx") || file.endsWith(".test.tsx")) continue;
      const source = readFileSync(join(dir, file), "utf8");
      for (const match of source.matchAll(declaration)) {
        const prop = match[1];
        if (ALLOWED.some((a) => a.file === file && a.prop === prop)) continue;
        found.push(`${file}: ${prop}`);
      }
    }
    expect(found).toEqual([]);
  });
});
