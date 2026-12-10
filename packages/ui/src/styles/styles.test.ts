import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { BREAKPOINTS } from "../lib/breakpoints";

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
});
