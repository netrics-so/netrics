import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The design tokens (ADR 0033 section 5), read as text: every colour token
// exists in both themes, the system theme repeats the dark one, and text
// colours stay readable on the surfaces they are used on.
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

/** Colour tokens: each has a light and a dark value. */
const COLOR_TOKENS = [
  "--background",
  "--surface",
  "--subtle",
  "--fill",
  "--ink",
  "--ink-muted",
  "--ink-faint",
  "--on-ink",
  "--line",
  "--line-soft",
  "--line-strong",
  "--accent",
  "--on-accent",
  "--ok",
  "--ok-tint",
  "--warn",
  "--warn-tint",
  "--warn-ink",
  "--bad",
  "--bad-tint",
  "--ok-on-ink",
  "--bad-on-ink",
  "--warn-on-ink",
  "--selected",
  "--on-selected",
  "--on-selected-muted",
] as const;

/** Layer tokens that differ per theme: the scrim and the floating shadows. */
const LAYER_TOKENS = [
  "--scrim",
  "--shadow-layer",
  "--shadow-menu",
  "--shadow-pill",
] as const;

/** Tokens that are the same in both themes: defined once, in the light block, which applies in both. */
const SHARED_TOKENS = [
  "--font-sans",
  "--radius-small",
  "--radius-control",
  "--radius-card",
  "--radius-layer",
  "--radius-frame",
  "--ease",
  "--dur-fast",
  "--dur-base",
  "--dur-slow",
  "--dur-flip",
  "--z-notice",
  "--z-layer",
  "--focus-ring-width",
  "--system-selected",
  "--system-on-selected",
  "--system-outline",
  // The brand's colours (netrics-so/brand tokens.css), the same in both
  // themes: only Logo and EntryFrame's brand pane read them.
  "--brand-signal",
  "--brand-signal-deep",
  "--brand-graphite",
  "--brand-paper",
  // The Studio's canvas (spec "The tv.css exception"): its resting grid
  // lines sit on the dashboard's colours, not the admin's, so they are
  // canvas colours, the same in both themes; only the editing overlay
  // reads them.
  "--canvas-grid",
  "--canvas-grid-strong",
] as const;

/**
 * Non-text tokens that are not theme colours: they never carry text and
 * are drawn on the dashboard's own colours (the canvas), so no contrast
 * pair holds them to the admin's surfaces.
 */
const CANVAS_TOKENS = {
  "--canvas-grid": "rgb(138 145 156 / 12%)",
  "--canvas-grid-strong": "rgb(138 145 156 / 40%)",
} as const;

interface Rule {
  /** The enclosing at-rule prelude ("@media …"), or "" at the top level. */
  at: string;
  selector: string;
  declarations: Map<string, string>;
}

/** A small reader for the flat structure of tokens.css. */
function readRules(source: string): Rule[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const walk = (block: string, at: string) => {
    let depth = 0;
    let start = 0;
    let prelude = "";
    for (let i = 0; i < block.length; i++) {
      const char = block[i];
      if (char === "{") {
        if (depth === 0) {
          prelude = block.slice(start, i).trim();
          start = i + 1;
        }
        depth++;
      } else if (char === "}") {
        depth--;
        if (depth === 0) {
          const body = block.slice(start, i);
          if (prelude.startsWith("@")) walk(body, prelude);
          else rules.push({ at, selector: prelude, declarations: parse(body) });
          start = i + 1;
        }
      } else if (char === ";" && depth === 0) {
        start = i + 1;
      }
    }
  };
  walk(text, "");
  return rules;
}

function parse(body: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const part of body.split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    declarations.set(
      part.slice(0, colon).trim(),
      part
        .slice(colon + 1)
        .trim()
        .replace(/\s+/g, " "),
    );
  }
  return declarations;
}

const rules = readRules(css);

function block(at: string, selector: string): Map<string, string> {
  const matches = rules.filter(
    (rule) => rule.at === at && rule.selector === selector,
  );
  expect(matches, `${at} ${selector}`).toHaveLength(1);
  return matches[0]!.declarations;
}

const light = block("", ":root[data-theme]");
const dark = block("", ':root[data-theme="dark"]');
const systemDark = block(
  "@media (prefers-color-scheme: dark)",
  ':root[data-theme="system"]',
);

/** Resolves var() references and returns the colour as [r, g, b] in 0–255. */
function color(theme: Map<string, string>, token: string): number[] {
  let value = theme.get(token);
  for (let hops = 0; value?.startsWith("var("); hops++) {
    expect(hops, `${token} resolves`).toBeLessThan(5);
    value = theme.get(value.slice(4, -1).trim());
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value ?? "")?.[1];
  expect(hex, `${token} is a hex colour, got ${value}`).toBeDefined();
  const full =
    hex!.length === 3 ? [...hex!].map((digit) => digit + digit).join("") : hex!;
  return [0, 2, 4].map((offset) =>
    Number.parseInt(full.slice(offset, offset + 2), 16),
  );
}

/** WCAG 2 relative luminance and contrast ratio. */
function luminance([r, g, b]: number[]): number {
  const [lr, lg, lb] = [r!, g!, b!].map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr! + 0.7152 * lg! + 0.0722 * lb!;
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const themes = {
  light,
  // Dark overrides the light block on the same element; shared tokens come from it.
  dark: new Map([...light, ...dark]),
};

describe("tokens.css", () => {
  // Tailwind's theme layer and tv.css write variables on bare :root.
  // Every token rule is :root[data-theme…] (0,2,0) so it wins in any load
  // order; rules of equal specificity are ordered light, dark, system dark,
  // reduced motion so each overrides the one before.
  it("outranks bare :root rules and keeps its blocks in override order", () => {
    expect(rules.map((rule) => [rule.at, rule.selector])).toEqual([
      ["", ":root[data-theme]"],
      ["", ':root[data-theme="dark"]'],
      ["@media (prefers-color-scheme: dark)", ':root[data-theme="system"]'],
      ["@media (prefers-reduced-motion: reduce)", ":root[data-theme]"],
    ]);
  });

  it("defines every token for light and for dark", () => {
    for (const token of [...COLOR_TOKENS, ...LAYER_TOKENS]) {
      expect(light.has(token), `${token} in the light block`).toBe(true);
      expect(dark.has(token), `${token} in dark`).toBe(true);
    }
    for (const token of SHARED_TOKENS) {
      expect(light.has(token), `${token} in the light block`).toBe(true);
      expect(dark.has(token), `${token} is shared, not themed`).toBe(false);
    }
  });

  it("has the radii, motion and font defaults of the design", () => {
    expect(light.get("--radius-small")).toBe("8px");
    expect(light.get("--radius-control")).toBe("12px");
    expect(light.get("--radius-card")).toBe("16px");
    expect(light.get("--radius-layer")).toBe("22px");
    expect(light.get("--radius-frame")).toBe("24px");
    expect(light.get("--dur-fast")).toBe("150ms");
    expect(light.get("--dur-base")).toBe("250ms");
    expect(light.get("--dur-slow")).toBe("400ms");
    expect(light.get("--focus-ring-width")).toBe("2px");
    expect(light.get("--font-sans")).toMatch(/^var\(--font-manrope\)/);
  });

  // Decided with the logo (2026-12-21): no accent colour; signal orange
  // lives in the logo only.
  it("--accent equals the ink token in both themes", () => {
    for (const theme of [light, dark, systemDark]) {
      expect(theme.get("--accent")).toBe("var(--ink)");
      expect(theme.get("--on-accent")).toBe("var(--on-ink)");
    }
  });

  it("has the brand's four colours, as netrics-so/brand names them", () => {
    // Prettier writes hex in lower case; the values are the brand's.
    const brand = (token: string) => light.get(token)?.toUpperCase();
    expect(brand("--brand-signal")).toBe("#FF5A1F");
    expect(brand("--brand-signal-deep")).toBe("#C93D0A");
    expect(brand("--brand-graphite")).toBe("#161A21");
    expect(brand("--brand-paper")).toBe("#F4F2EE");
  });

  it("has the brand's flip as a motion token, gone under reduced motion", () => {
    expect(light.get("--dur-flip")).toBe("800ms");
    const reduced = block(
      "@media (prefers-reduced-motion: reduce)",
      ":root[data-theme]",
    );
    expect(reduced.get("--dur-flip")).toBe("0ms");
  });

  it("no rule in tokens.css and no class in button.tsx reads data-accent-buttons", () => {
    const button = readFileSync(
      new URL("../components/button.tsx", import.meta.url),
      "utf8",
    );
    expect(css).not.toMatch(/accent-buttons/);
    expect(button).not.toMatch(/accent-buttons/);
  });

  it("names the system's colours for forced colours: the highlighted item (every engine draws it apart from a button) and the text colour for a focus ring", () => {
    expect(light.get("--system-selected")).toBe("Highlight");
    expect(light.get("--system-on-selected")).toBe("HighlightText");
    expect(light.get("--system-outline")).toBe("CanvasText");
  });

  it("stacks layers and popups on one level, the notice bar under them", () => {
    // One level: the later-opened paints above (portal order), so a popup
    // left open under a palette or modal dims with the page.
    expect(light.has("--z-popup")).toBe(false);
    const layer = Number(light.get("--z-layer"));
    const notice = Number(light.get("--z-notice"));
    expect(notice).toBeGreaterThan(0);
    expect(layer).toBeGreaterThan(notice);
  });

  it("has a scrim and floating shadows per theme", () => {
    // Dark needs a stronger shadow and a hairline: a dark surface on a dark
    // page has no edge otherwise.
    expect(dark.get("--shadow-layer")).toContain("var(--line)");
    expect(dark.get("--shadow-menu")).toContain("var(--line)");
    expect(light.get("--scrim")).toMatch(/^rgb\(/);
    expect(dark.get("--scrim")).toMatch(/^rgb\(/);
  });

  it("has the canvas grid's two colours, today's values, equal in both themes", () => {
    for (const [token, value] of Object.entries(CANVAS_TOKENS)) {
      expect(light.get(token), token).toBe(value);
      // Equal in both themes: defined once, never overridden by the dark
      // blocks, so dark and the system's dark read the light block's value.
      expect(themes.dark.get(token), token).toBe(value);
      expect(dark.has(token), `${token} in dark`).toBe(false);
      expect(systemDark.has(token), `${token} in system dark`).toBe(false);
    }
  });

  it("system theme mirrors dark inside the media query", () => {
    expect([...systemDark]).toEqual([...dark]);
  });

  it("removes motion for prefers-reduced-motion", () => {
    const reduced = block(
      "@media (prefers-reduced-motion: reduce)",
      ":root[data-theme]",
    );
    expect(reduced.get("--dur-fast")).toBe("0ms");
    expect(reduced.get("--dur-base")).toBe("0ms");
    expect(reduced.get("--dur-slow")).toBe("0ms");
    expect(reduced.get("--dur-flip")).toBe("0ms");
  });

  describe.each(Object.entries(themes))("%s theme", (_name, theme) => {
    const pairs: [foreground: string, background: string, minimum: number][] = [
      ...["--ink", "--ink-muted"].flatMap((text) =>
        ["--background", "--surface", "--subtle", "--fill"].map(
          (surface): [string, string, number] => [text, surface, 4.5],
        ),
      ),
      // Placeholders and decorative text: the non-text minimum (WCAG
      // 1.4.11), never used for content that must be read.
      ...["--background", "--surface", "--subtle"].map(
        (surface): [string, string, number] => ["--ink-faint", surface, 3],
      ),
      ["--on-ink", "--ink", 4.5],
      ["--on-accent", "--accent", 4.5],
      // The danger button: on-ink text on the bad fill.
      ["--on-ink", "--bad", 4.5],
      ["--ok", "--ok-tint", 4.5],
      ["--warn", "--warn-tint", 4.5],
      ["--warn-ink", "--warn-tint", 4.5],
      ["--bad", "--bad-tint", 4.5],
      // The notification pill's status marks: a disc on the ink pill with
      // an on-ink glyph; both non-text, 3:1.
      ["--ok-on-ink", "--ink", 3],
      ["--bad-on-ink", "--ink", 3],
      ["--on-ink", "--ok-on-ink", 3],
      ["--on-ink", "--bad-on-ink", 3],
      // Field error messages and the invalid border (Field, Input).
      ...["--background", "--surface", "--subtle"].map(
        (surface): [string, string, number] => ["--bad", surface, 4.5],
      ),
      // Warning lines (InlineMessage "warn", Field's warning) on the
      // surfaces they sit on.
      ...["--background", "--surface", "--subtle", "--fill"].map(
        (surface): [string, string, number] => ["--warn-ink", surface, 4.5],
      ),
      // Focus border and ring, checked switch, checkbox and radio fills:
      // non-text, 3:1 against the surfaces they sit on.
      ...["--background", "--surface"].map(
        (surface): [string, string, number] => ["--accent", surface, 3],
      ),
      // An off Switch: its thumb (the surface) on its track (--ink-faint),
      // the track on the row (--background, the pairs above).
      ["--surface", "--ink-faint", 3],
      // A read-only ticked checkbox: the muted ink box on the surfaces,
      // and the tick on it (its unticked box keeps the --ink-faint border).
      ...["--background", "--surface", "--subtle"].map(
        (surface): [string, string, number] => ["--ink-muted", surface, 3],
      ),
      ["--on-ink", "--ink-muted", 3],
    ];

    // A pressed toggle (a filter tile, #1192, owner decision of fix
    // round 2): inverted, the ink as its fill. Its text and its muted
    // line read on it, its tone's dot (the on-ink shades) shows on it,
    // and the fill is far from what is beside it: a resting tile
    // (--background), a hovered one (--subtle), the page's surface.
    // A pressed tile does not change under the pointer (fix round 3), so
    // its hover fill is --selected itself and these pairs cover it too;
    // stat-tile.test.tsx checks it has no hover class.
    pairs.push(
      ["--on-selected", "--selected", 4.5],
      ["--on-selected-muted", "--selected", 4.5],
      ["--ok-on-ink", "--selected", 3],
      ["--warn-on-ink", "--selected", 3],
      ["--bad-on-ink", "--selected", 3],
      ["--selected", "--background", 7],
      ["--selected", "--subtle", 7],
      ["--selected", "--surface", 7],
    );

    it.each(pairs)("%s on %s reaches %s:1", (foreground, background, min) => {
      expect(
        contrast(color(theme, foreground), color(theme, background)),
      ).toBeGreaterThanOrEqual(min);
    });
  });
});
