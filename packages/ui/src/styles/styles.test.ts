import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { BREAKPOINTS } from "../lib/breakpoints";
import { TABLE_WIDTH_STEPS, tableWidthStep } from "../lib/table-widths";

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
        !/^--(font-|radius-|dur-|ease$|shadow-|z-|focus-ring-|field-ring-)/.test(
          token,
        ),
    );
    expect(colors.length).toBeGreaterThan(15);
    for (const token of colors)
      expect(styles).toContain(`--color-${token.slice(2)}: var(${token});`);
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
    expect(minified.length).toBeLessThan(18_000);
    expect(gzipSync(minified).length).toBeLessThan(3_000);
    expect(tableWidthStep(41.2)).toBe(42);
    expect(tableWidthStep(44)).toBe(44);
    expect(tableWidthStep(3)).toBe(16);
    expect(tableWidthStep(500)).toBe(120);
  });
});
