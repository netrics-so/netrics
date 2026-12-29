import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { BREAKPOINTS, REVIEW_HEIGHT } from "../lib/breakpoints";
import {
  NARROW_WIDTH_STEPS,
  TABLE_WIDTH_STEPS,
  tableWidthStep,
} from "../lib/table-widths";

// The Tailwind theme (styles.css), read as text: it exposes our tokens and
// breakpoints instead of Tailwind's defaults.
const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

const themedTokens = [
  ...new Set(
    [...tokens.matchAll(/^\s*(--[a-z-]+)\s*:/gm)].map((match) => match[1]!),
  ),
];

describe("styles.css", () => {
  it("imports the tokens", () => {
    expect(styles).toMatch(/@import\s+"\.\/tokens\.css"/);
  });

  it("drops Tailwind's default colours, radii and breakpoints", () => {
    expect(styles).toContain("--color-*: initial;");
    expect(styles).toContain("--radius-*: initial;");
    expect(styles).toContain("--shadow-*: initial;");
    expect(styles).toContain("--breakpoint-*: initial;");
  });

  it("maps every colour token to a colour utility", () => {
    const colors = themedTokens.filter(
      (token) =>
        !/^--(font-|radius-|dur-|ease$|shadow-|z-|focus-ring-|field-ring-|brand-|canvas-)/.test(
          token,
        ),
    );
    expect(colors.length).toBeGreaterThan(15);
    for (const token of colors)
      expect(styles).toContain(`--color-${token.slice(2)}: var(${token});`);
  });

  // The canvas grid's colours are the editing overlay's, not the admin's
  // (tokens.css): no Tailwind colour, so no chrome paints with them.
  it("gives the canvas tokens no colour utility", () => {
    expect(styles).not.toMatch(/--color-canvas-/);
  });

  // The slide's fade (the dashboard page's slide viewer): on the slow
  // duration token, so reduced motion (which sets it to 0) removes it.
  it("fades in on the slow duration, so nothing moves under reduced motion", () => {
    expect(styles).toContain(
      "--animate-fade-in: fade-in var(--dur-slow) var(--ease);",
    );
    expect(styles).toMatch(
      /@keyframes fade-in \{\s*from \{\s*opacity: 0;\s*\}\s*\}/,
    );
  });

  it("maps the radii and the font", () => {
    for (const radius of ["small", "control", "card", "layer", "frame"])
      expect(styles).toContain(`--radius-${radius}: var(--radius-${radius});`);
    expect(styles).toContain("--font-sans: var(--font-sans);");
  });

  it("maps every shadow token", () => {
    for (const shadow of ["layer", "menu", "pill", "raised"])
      expect(styles).toContain(`--shadow-${shadow}: var(--shadow-${shadow});`);
  });

  it("has exactly the breakpoints of BREAKPOINTS", () => {
    const declared = Object.fromEntries(
      [...styles.matchAll(/--breakpoint-([a-z]+):\s*(\d+)px;/g)].map(
        (match) => [match[1], Number(match[2])],
      ),
    );
    expect(declared).toEqual(BREAKPOINTS);
  });

  it("has the review variant: the negation of EDITING_QUERY's window", () => {
    expect(styles).toMatch(
      new RegExp(
        String.raw`@custom-variant review \{\s*@media not all and \(min-width: theme\(--breakpoint-phone\)\) and \(min-height: ${REVIEW_HEIGHT}px\) \{\s*@slot;`,
      ),
    );
  });

  it("flips the DataTable layout switches with one rule per width step, in a block within its size budget", () => {
    const start = styles.indexOf("/*\n * DataTable layouts");
    expect(start).toBeGreaterThan(-1);
    const block = styles.slice(start);
    const steps = (prefix: string) =>
      [
        ...block.matchAll(
          new RegExp(
            `@container ${prefix}-(\\d+) \\(width < (\\d+)rem\\) \\{\\s*\\[data-dt\\] \\{([^}]*)\\}`,
            "g",
          ),
        ),
      ].map((match) => {
        expect(match[1]).toBe(match[2]);
        return [Number(match[1]), match[3]!.replace(/\s+/g, "")] as const;
      });
    const stack = steps("dt-s");
    const drop = steps("dt-d");
    expect(stack.map(([step]) => step)).toEqual(TABLE_WIDTH_STEPS);
    expect(drop.map(([step]) => step)).toEqual(TABLE_WIDTH_STEPS);
    // Each rule turns one switch on (a table past dt-s is past dt-d too:
    // layoutWidths never puts dt-d below dt-s).
    for (const [, body] of stack) expect(body).toBe("--dt-stack:;");
    for (const [, body] of drop) expect(body).toBe("--dt-drop:;");
    // No one-letter custom properties (M-i of the second re-review).
    expect(block).not.toMatch(/--dt-[a-z]{1,2}\b/);
    expect(block).toContain("@media (width < theme(--breakpoint-phone))");
    // No per-utility variants: a fixed set of rules (N-1 of the review).
    expect(styles).not.toMatch(/@custom-variant table-/);
    // Budget: the whole block, minified, and gzipped.
    const minified = block
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ")
      .replace(/\s*([{};:,>])\s*/g, "$1");
    // 19.5 KB since #1160: the stacked row's name sizing (its first
    // line), the status's own least width, and the narrow switch (the
    // chip under the name). 21 KB since #1180: the narrow switch has a
    // rule per step of a table's own narrow width (25 steps, 1.2 KB).
    // 22 KB since #1307: the row-action column's place (0.6 KB). 22.5 KB
    // since #1220: the narrow table's Status header gives way and its
    // sort moves to the "Sort by" control (0.1 KB).
    expect(minified.length).toBeLessThan(22_500);
    expect(gzipSync(minified).length).toBeLessThan(3_000);
    expect(tableWidthStep(41.2)).toBe(42);
    expect(tableWidthStep(44)).toBe(44);
    expect(tableWidthStep(3)).toBe(16);
    expect(tableWidthStep(500)).toBe(120);
  });

  /** The declarations of the rule for `selector` (its first one). */
  const rule = (selector: string) => {
    const start = styles.indexOf(`${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return styles
      .slice(start + selector.length + 2, styles.indexOf("}", start))
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  it("narrow (a frame under the table's own narrow width, #1180), a stacked row's chip goes under the name while the header row stays one row, and the name's column keeps its least width (#1160)", () => {
    // No fixed width any more: one rule per step of the table's narrow
    // width (dt-n-<rem>, from layoutWidths).
    expect(styles).not.toMatch(/@container \(width < 21rem\)/);
    const steps = [
      ...styles.matchAll(
        /@container dt-n-(\d+) \(width < (\d+)rem\) \{\s*\[data-dt\] \{([^}]*)\}/g,
      ),
    ].map((match) => {
      expect(match[1]).toBe(match[2]);
      expect(match[3]!.replace(/\s+/g, "")).toBe("--dt-narrow:;");
      return Number(match[1]);
    });
    expect(steps).toEqual(NARROW_WIDTH_STEPS);
    // Rows only: the header row stays one compact row, the Status
    // header (and its sort button) at its end.
    expect(styles).not.toContain(
      '[data-dt] > table > * > tr > [data-place="status"] {',
    );
    const body = rule('[data-dt] > table > tbody > tr > [data-place="status"]');
    expect(body).toContain(
      "--dt-narrow-column: var(--dt-stack) var(--dt-narrow) 1;",
    );
    expect(body).toContain(
      "--dt-narrow-row: var(--dt-stack) var(--dt-narrow) 2;",
    );
    expect(body).toContain(
      "--dt-narrow-justify: var(--dt-stack) var(--dt-narrow) start;",
    );
    // The name's lines skip that row; the column keeps the name's least
    // width (min-content) when stacked.
    for (const [child, row] of [
      [2, 3],
      [3, 4],
      [4, 5],
    ])
      expect(rule(`[data-dt] [data-lines] > :nth-child(${child})`)).toBe(
        `--dt-narrow-row: var(--dt-stack) var(--dt-narrow) ${row};`,
      );
    expect(rule("[data-dt] [data-lines] > *")).toBe(
      "grid-row-start: var(--dt-narrow-row, auto);",
    );
    const lines = rule('[data-dt] [data-place="primary"][data-lines]');
    expect(lines).toContain(
      "--dt-stack-lines: var(--dt-stack) minmax(min-content, 1fr); grid-template-columns: var(--dt-stack-lines, minmax(0, 1fr));",
    );
    expect(lines).toContain(
      "--dt-narrow-row: var(--dt-stack) var(--dt-narrow) 1 / span 5;",
    );
  });

  it("keeps a time in a table cell on one line (#1140)", () => {
    expect(rule('[data-slot="data-table"] td time')).toBe(
      "white-space: nowrap;",
    );
  });

  it("stacked, the name never loses to the status chip: the name keeps its first line and takes the rest, the chip keeps its longest word and wraps first (#1160)", () => {
    const row = rule("[data-dt] > table > * > tr");
    // The name at least its first line (capped), then the rest (1fr);
    // the status at least its longest word, then up to the whole chip;
    // 0.75 rem; the menu.
    expect(row).toContain(
      "--dt-stack-columns: var(--dt-stack) minmax(min-content, 1fr) 0.75rem minmax(auto, max-content) 0.75rem auto;",
    );
    // The status track's least width is the status cell's longest word
    // (its own min-width), not the lines that span the row.
    expect(rule('[data-dt] [data-place="status"]')).toContain(
      "--dt-force-min-width: var(--dt-stack) min-content;",
    );
    expect(rule('[data-dt] [data-place="status"]')).toContain(
      "--dt-stack-column: var(--dt-stack) 3;",
    );
    expect(rule('[data-dt] [data-place="menu"]')).toContain(
      "--dt-stack-column: var(--dt-stack) 5;",
    );
    // Stacked, cut texts wrap: the name (Truncate) and a chip at a word
    // (StatusChip) read --truncate-wrap; in columns both stay on one line.
    expect(row).toContain(
      "--dt-stack-wrap: var(--dt-stack) normal; --truncate-wrap: var(--dt-stack-wrap, nowrap);",
    );
    // Stacked, a name's least width is its first line (capped, to leave
    // a chip's longest word room) and its second line's longest word
    // (DataTableName); in columns, all of it.
    expect(row).toContain(
      "--dt-stack-line: var(--dt-stack) inline-size; --truncate-contain: var(--dt-stack-line, none); --dt-stack-cap: var(--dt-stack) calc(100cqi - 14.75rem); --dt-name-cap: var(--dt-stack-cap, none);",
    );
    // A name with badges (DataTableName): a line in columns (the name
    // cut, the badges whole); stacked, the name as text that wraps at
    // its words and the badges after it, on the next line when they do
    // not fit, so the name never breaks to make room for them.
    expect(row).toContain(
      "--dt-stack-name-line: var(--dt-stack) block; --dt-name-line: var(--dt-stack-name-line, flex); --dt-stack-name-text: var(--dt-stack) inline; --dt-name-text: var(--dt-stack-name-text, block); --dt-stack-name-gap: var(--dt-stack) 0px; --dt-name-gap: var(--dt-stack-name-gap, 0.5rem);",
    );
  });
});
