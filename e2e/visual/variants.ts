import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The visual check matrix (ADR 0033, spec "Testing"): every size, theme and
 * language a page is checked in. The browser is the Playwright project
 * (playwright.visual.config.ts), so one variant runs once per engine.
 */
export const SIZES = [
  { name: "phone", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1280, height: 800 },
  { name: "wide", width: 1920, height: 1080 },
] as const;
export const THEMES = ["light", "dark"] as const;
export const LOCALES = ["en", "de"] as const;

export type Size = (typeof SIZES)[number];
export type Theme = (typeof THEMES)[number];
export type Locale = (typeof LOCALES)[number];

export interface Variant {
  size: Size;
  theme: Theme;
  locale: Locale;
  /** "phone-en-light": part of test titles and snapshot names. */
  id: string;
}

export function variant(size: Size, locale: Locale, theme: Theme): Variant {
  return { size, locale, theme, id: `${size.name}-${locale}-${theme}` };
}

/**
 * Calls `body` once per size, language and theme (all of them unless
 * narrowed); `body` declares the test for that variant. One test per
 * variant, so a variant opens its page once and takes all its snapshots.
 */
export function forEachVariant(
  opts: { locales?: readonly string[]; themes?: readonly string[] },
  body: (v: Variant) => void,
): void {
  const locales = LOCALES.filter(
    (l) => !opts.locales || opts.locales.includes(l),
  );
  const themes = THEMES.filter((t) => !opts.themes || opts.themes.includes(t));
  for (const size of SIZES) {
    for (const locale of locales) {
      for (const theme of themes) {
        body(variant(size, locale, theme));
      }
    }
  }
}

/** Hides what must never be in a snapshot (see snap.css). */
const SNAP_STYLE = new URL("./snap.css", import.meta.url).pathname;

/**
 * A screenshot compared with its baseline, named `<name>-<variant>` plus the
 * browser (snapshotPathTemplate): `tokens-phone-en-light-webkit.png`. A
 * page checked in one fixed variant only (v null) is named `<name>` plus
 * the browser: `tv-mode-values-chromium.png`.
 * Waits for the web fonts first; animations are stopped and the caret
 * hidden. `target` narrows it to one element, else the viewport. `mask`
 * covers elements whose content changes from run to run (a clock rendered
 * on the server, say) with a solid box.
 */
export async function snap(
  page: Page,
  name: string,
  v: Variant | null,
  target?: Locator,
  mask: Locator[] = [],
): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const options = {
    animations: "disabled" as const,
    caret: "hide" as const,
    stylePath: SNAP_STYLE,
    mask,
  };
  const file = v ? `${name}-${v.id}.png` : `${name}.png`;
  if (target) {
    await expect(target).toHaveScreenshot(file, options);
  } else {
    await expect(page).toHaveScreenshot(file, options);
  }
}

/**
 * No axe violations of WCAG 2.0 and 2.1, levels A and AA. Base UI's focus
 * guards are left out: 1 px, aria-hidden spans with tabindex 0 at the edges
 * of an open popup that hand the focus on as soon as they get it (its
 * focus trap and portal tab order). axe reports them as aria-hidden-focus
 * depending on where they sit in the viewport (the open Select at 375 and
 * 1280 px, once the layers section made the page longer).
 */
export async function expectNoA11yViolations(
  page: Page,
  /** Parts of the page under test elsewhere (CSS selectors). */
  exclude: string[] = [],
): Promise<void> {
  let builder = new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("[data-base-ui-focus-guard]");
  for (const selector of exclude) builder = builder.exclude(selector);
  const results = await builder.analyze();
  const violations = results.violations.map((violation) => ({
    rule: violation.id,
    help: violation.help,
    nodes: violation.nodes.map((node) => node.target.join(" ")),
  }));
  expect(violations, "axe violations").toEqual([]);
}

/** Nothing is wider than the viewport: no sideways scrolling. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(
    widths.content,
    `content is ${widths.content}px wide in a ${widths.viewport}px viewport`,
  ).toBeLessThanOrEqual(widths.viewport);
}

/** The viewport for a variant, before the page opens. */
export async function useSize(page: Page, v: Variant): Promise<void> {
  await page.setViewportSize({ width: v.size.width, height: v.size.height });
}
