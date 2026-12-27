// @vitest-environment jsdom
import { readFileSync } from "node:fs";

import { BUILTIN_THEMES } from "@netrics/domain";
import { afterEach, describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { ThemePreviewFrame } from "./theme-preview-frame";

/*
 * The theme preview's frame is chrome around a surface (#1256): the app's
 * frame draws it with the package's line token, which follows the admin's
 * light and dark theme, not the old light --border on the surface itself.
 */

afterEach(() => {
  document.body.innerHTML = "";
});

const tokensCss = readFileSync("packages/ui/src/styles/tokens.css", "utf8");

/** The value of `--name` in the token block whose selector is `selector`. */
function token(selector: string, name: string): string | undefined {
  const at = tokensCss.indexOf(`${selector} {`);
  if (at < 0) return undefined;
  const block = tokensCss.slice(at, tokensCss.indexOf("}", at));
  return new RegExp(`\\n\\s*${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim();
}

describe("ThemePreviewFrame", () => {
  it("draws the frame with the package's line token in light and dark", () => {
    document.body.innerHTML = renderI18n(
      <ThemePreviewFrame tokens={BUILTIN_THEMES.high_contrast.tokens} />,
    );
    const frame = document.querySelector<HTMLElement>(
      '[data-slot="theme-preview-frame"]',
    )!;
    const classes = frame.className.split(/\s+/);
    // A 1 px line in the package's line colour, around the whole preview.
    expect(classes).toContain("border");
    expect(classes).toContain("border-line");
    expect(classes).toContain("overflow-hidden");
    // The frame is the preview's size container, so it holds the preview.
    expect(classes).toContain("@container");
    expect(frame.querySelector(".theme-preview")).not.toBe(null);
    // The line token has a value of its own in each theme of the admin.
    const light = token(":root[data-theme]", "--line");
    const dark = token(':root[data-theme="dark"]', "--line");
    expect(light).toMatch(/^#/);
    expect(dark).toMatch(/^#/);
    expect(dark).not.toBe(light);
  });
});
