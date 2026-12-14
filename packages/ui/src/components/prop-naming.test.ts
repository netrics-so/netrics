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
  // README "Prop contracts": a column's name is its `label`; a bundle of
  // words for one part is `<part>Labels`; a clamped description is
  // `clampDescription`.
  "header",
  "stacked",
  "sortBy",
  "descriptionLines",
];

/** Props that keep a banned name on purpose. */
const ALLOWED: { file: string; prop: string }[] = [
  // A short shortcut or detail at the end of a command row, not a description.
  { file: "command.tsx", prop: "hint" },
];

const dir = import.meta.dirname;

/**
 * A banned name declared as a prop: a member on its own line (`help?:
 * string;`) or inside an inline type on one line (`{ help?: string }`,
 * `{ a: 1; help: string }`). Not a use (`props.help`, `help={x}`).
 */
const declaration = new RegExp(
  `(?:^\\s*|[{;,]\\s*)(${BANNED.join("|")})\\??\\s*:`,
  "gm",
);

export function bannedProps(source: string): string[] {
  return [...source.matchAll(declaration)].map((match) => match[1]!);
}

const isComponent = (file: string) =>
  /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file);

describe("prop naming", () => {
  it("catches a declaration on its own line and inside an inline type", () => {
    expect(bannedProps("type P = {\n  help?: string;\n};")).toEqual(["help"]);
    expect(bannedProps("({ help }: { help?: string }) => 1")).toEqual(["help"]);
    expect(bannedProps("type P = { label: string; note: string };")).toEqual([
      "note",
    ]);
    expect(bannedProps("f(a, { meta: 1 })")).toEqual(["meta"]);
    expect(bannedProps("<A help={x} />; props.help; const help = 1;")).toEqual(
      [],
    );
    expect(bannedProps("type P = { description?: string }")).toEqual([]);
  });

  it("catches the names the prop contracts replaced", () => {
    expect(bannedProps("type C = { id: string; header: string };")).toEqual([
      "header",
    ]);
    expect(
      bannedProps("type P = {\n  sortBy?: { label: string };\n};"),
    ).toEqual(["sortBy"]);
    expect(bannedProps("type P = { label: string; sortByLabels: L }")).toEqual(
      [],
    );
  });

  it("uses no older name for title, label or description", () => {
    const found: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!isComponent(file)) continue;
      const source = readFileSync(join(dir, file), "utf8");
      for (const prop of bannedProps(source)) {
        if (ALLOWED.some((a) => a.file === file && a.prop === prop)) continue;
        found.push(`${file}: ${prop}`);
      }
    }
    expect(found).toEqual([]);
  });
});
