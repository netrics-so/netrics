import { fileURLToPath } from "node:url";

import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

// The Tailwind theme of @netrics/ui (styles.css), compiled the way admin.css
// compiles it, for a fixed list of classes: our token utilities exist,
// Tailwind's palette and default screens do not.
// A virtual file next to admin.css, so imports resolve as they do there.
const from = fileURLToPath(new URL("./tailwind-theme.css", import.meta.url));

async function compile(classes: string[]): Promise<string> {
  const input = [
    '@import "tailwindcss" source(none);',
    '@import "@netrics/ui/styles.css";',
    `@source inline(${JSON.stringify(classes.join(" "))});`,
  ].join("\n");
  const result = await postcss([tailwind({ optimize: false })]).process(input, {
    from,
  });
  return result.css;
}

/** The declarations of one utility's rule, or undefined if not generated. */
function rule(css: string, selector: string): string | undefined {
  const escaped = selector.replace(/[.:]/g, (char) =>
    char === ":" ? "\\\\:" : "\\.",
  );
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1]?.trim();
}

describe("Tailwind theme", () => {
  it("generates utilities for the tokens", async () => {
    const css = await compile([
      "bg-surface",
      "text-ink-muted",
      "border-line-strong",
      "bg-ok-tint",
      "rounded-card",
      "font-sans",
      "duration-fast",
      "ease-standard",
    ]);
    expect(rule(css, ".bg-surface")).toBe("background-color: var(--surface);");
    expect(rule(css, ".text-ink-muted")).toBe("color: var(--ink-muted);");
    expect(rule(css, ".border-line-strong")).toBe(
      "border-color: var(--line-strong);",
    );
    expect(rule(css, ".bg-ok-tint")).toBe("background-color: var(--ok-tint);");
    expect(rule(css, ".rounded-card")).toBe(
      "border-radius: var(--radius-card);",
    );
    expect(rule(css, ".font-sans")).toBe("font-family: var(--font-sans);");
    expect(rule(css, ".duration-fast")).toContain(
      "transition-duration: var(--dur-fast);",
    );
    expect(rule(css, ".ease-standard")).toContain("var(--ease)");
  });

  it("has no default palette, radius scale or screens", async () => {
    const css = await compile([
      "bg-blue-500",
      "text-white",
      "rounded-md",
      "sm:flex",
      "md:flex",
      "lg:flex",
    ]);
    for (const selector of [
      ".bg-blue-500",
      ".text-white",
      ".rounded-md",
      ".sm\\:flex",
      ".md\\:flex",
      ".lg\\:flex",
    ])
      expect(css).not.toContain(selector);
  });

  it("has the five screens at their widths", async () => {
    const css = await compile([
      "phone:flex",
      "compact:flex",
      "narrow:flex",
      "wide:flex",
      "xwide:flex",
      "max-phone:hidden",
    ]);
    for (const [name, px] of [
      ["phone", 720],
      ["compact", 900],
      ["narrow", 1020],
      ["wide", 1280],
      ["xwide", 1440],
    ] as const) {
      expect(css).toMatch(
        new RegExp(
          `@media \\(width >= ${px}px\\)\\s*\\{\\s*\\.${name}\\\\:flex`,
        ),
      );
    }
    expect(css).toMatch(/@media \(width < 720px\)\s*\{\s*\.max-phone\\:hidden/);
  });

  it("follows the theme attribute for dark:", async () => {
    const css = await compile(["dark:bg-surface"]);
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\)[\s\S]*\[data-theme="system"\]/,
    );
  });
});
