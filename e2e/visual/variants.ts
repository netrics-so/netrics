import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { axeFindings } from "./axe-findings.ts";
import { whileResizeHeld } from "./capture-resize.ts";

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

/**
 * forEachVariant without the wide size, both languages and themes: the
 * matrix of a gallery section added in the Build area (plan "Global
 * Constraints": phone, tablet and laptop, 36 baselines over three
 * engines). The wide size adds nothing a laptop does not show for one
 * component.
 */
export function forEachSectionVariant(body: (v: Variant) => void): void {
  forEachVariant({}, (v) => {
    if (v.size.name !== "wide") body(v);
  });
}

/**
 * Every variant, the sizes innermost: phone-en-light, tablet-en-light,
 * laptop-en-light, wide-en-light, phone-en-dark, ... A spec that registers
 * its tests in this order gets shards (Playwright cuts the test list into
 * consecutive pieces) that each hold every size, not one shard of wide ones.
 */
export function interleavedVariants(): Variant[] {
  const all: Variant[] = [];
  for (const locale of LOCALES)
    for (const theme of THEMES)
      for (const size of SIZES) all.push(variant(size, locale, theme));
  return all;
}

/** The one variant a rebuilt page is checked in outside Chromium. */
export const PAGE_VARIANT_OTHER_ENGINES = "laptop-en-light";

/**
 * The reduced matrix of a rebuilt admin page's states (plan "Global
 * Constraints", 10 baselines per state): in Chromium every size in both
 * themes, in English; in WebKit and Firefox the laptop size, light,
 * English. Calls `body` once per variant inside its own describe, which
 * skips the variant in the engines it is not checked in, so `body` just
 * declares its test ("sync-health " + v.id) and names its
 * snapshots with `snap(page, name, v, …)`. The page's language is the
 * account's: sign up in `v.locale`.
 */
export function forEachPageVariant(body: (v: Variant) => void): void {
  for (const size of SIZES) {
    for (const theme of THEMES) {
      const v = variant(size, "en", theme);
      test.describe(v.id, () => {
        test.skip(
          ({ browserName }) =>
            browserName !== "chromium" && v.id !== PAGE_VARIANT_OTHER_ENGINES,
          `pages are checked in ${PAGE_VARIANT_OTHER_ENGINES} only outside Chromium`,
        );
        body(v);
      });
    }
  }
}

/**
 * The variants a page state's checks need (spec "Visual checks"): axe at
 * laptop size in both themes and on the light English phone, and the
 * 320 px sideways-overflow check on that phone, once per state in
 * Chromium (area-page.ts, checkAreaPage). A state snapped in German only
 * is checked in German.
 */
export const CHECK_VARIANTS = [
  "laptop-en-light",
  "laptop-en-dark",
  "phone-en-light",
] as const;

/** A variant by its id ("phone-de-light"). */
export function variantById(id: string): Variant {
  const [size, locale, theme] = id.split("-") as [string, Locale, Theme];
  const found = SIZES.find((entry) => entry.name === size);
  if (!found || !LOCALES.includes(locale) || !THEMES.includes(theme))
    throw new Error(`no variant ${id}`);
  return variant(found, locale, theme);
}

/** Set while a test runs only a state's checks, without its snapshot. */
let checksOnly = false;
/** Whether the running test checks only (no snapshot): see pageVariants. */
export function checksOnlyNow(): boolean {
  return checksOnly;
}

/**
 * A page state snapped in some variants only (`ids`, the cap): `body`
 * declares its test per variant, as for forEachPageVariant. A check
 * variant (CHECK_VARIANTS) that is not among them gets a test of its own
 * in Chromium that opens the state the same way and runs only the checks
 * (snap() takes no picture there), so axe and the 320 px check never
 * depend on which variants are snapped.
 *
 * `checks`: the check variants of a state that exists at some sizes only
 * (the Studio's editing states have no phone: below 720 px it is review
 * mode), given as ids and taken as they are; by default CHECK_VARIANTS,
 * in the snapped variants' language when that is one other than English.
 */
export function pageVariants(
  ids: readonly string[],
  body: (v: Variant) => void,
  options: { checks?: readonly string[] } = {},
): void {
  for (const id of ids) {
    const v = variantById(id);
    test.describe(v.id, () => {
      test.skip(
        ({ browserName }) =>
          browserName !== "chromium" && v.id !== PAGE_VARIANT_OTHER_ENGINES,
        `pages are checked in ${PAGE_VARIANT_OTHER_ENGINES} only outside Chromium`,
      );
      body(v);
    });
  }
  // A state snapped in one other language only is checked in it.
  const locales = new Set(ids.map((id) => variantById(id).locale));
  const locale = locales.size === 1 ? [...locales][0]! : "en";
  const checks =
    options.checks ??
    CHECK_VARIANTS.map((check) => check.replace("-en-", `-${locale}-`));
  for (const id of checks) {
    if (ids.includes(id)) continue;
    const v = variantById(id);
    test.describe(`${v.id} checks`, () => {
      test.skip(
        ({ browserName }) => browserName !== "chromium",
        "a state's checks run once, in Chromium",
      );
      test.beforeEach(() => {
        checksOnly = true;
      });
      test.afterEach(() => {
        checksOnly = false;
      });
      body(v);
    });
  }
}

/** Set while an entry state's test runs (entryVariants): its checks' language. */
let entryCheckLocale: Locale | undefined;
/** The language an entry state's checks run in, while one runs (entryVariants). */
export function entryCheckLocaleNow(): Locale | undefined {
  return entryCheckLocale;
}

/** The German variants an entry state's checks run in (entryVariants). */
export const ENTRY_CHECK_VARIANTS = [
  "phone-de-light",
  "laptop-de-light",
  "laptop-de-dark",
] as const;

/**
 * The variants of an entry page's state (sign in, create account, …,
 * stage 4): forEachPageVariant's reduced English set for the pictures,
 * plus three Chromium tests that only check (no picture), phone-de-light,
 * laptop-de-light and laptop-de-dark, because the entry pages' longest
 * strings are German: axe and the 320 px check of an entry state run in
 * German only (checkAreaPage's `checkLocale`, set here for every test
 * this declares). `body` declares the test per variant, as for
 * forEachPageVariant; the page's language is the variant's (the check
 * tests' browser asks for German, so a signed-out page is German too).
 */
export function entryVariants(body: (v: Variant) => void): void {
  const inEntryState = () => {
    test.beforeEach(() => {
      entryCheckLocale = "de";
    });
    test.afterEach(() => {
      entryCheckLocale = undefined;
    });
  };
  for (const size of SIZES) {
    for (const theme of THEMES) {
      const v = variant(size, "en", theme);
      test.describe(v.id, () => {
        test.skip(
          ({ browserName }) =>
            browserName !== "chromium" && v.id !== PAGE_VARIANT_OTHER_ENGINES,
          `pages are checked in ${PAGE_VARIANT_OTHER_ENGINES} only outside Chromium`,
        );
        inEntryState();
        body(v);
      });
    }
  }
  for (const id of ENTRY_CHECK_VARIANTS) {
    const v = variantById(id);
    test.describe(`${v.id} checks`, () => {
      test.skip(
        ({ browserName }) => browserName !== "chromium",
        "a state's checks run once, in Chromium",
      );
      inEntryState();
      // The browser asks for German: a signed-out entry page is in the
      // browser's language (an account's page in the account's).
      test.use({ locale: "de-DE" });
      test.beforeEach(() => {
        checksOnly = true;
      });
      test.afterEach(() => {
        checksOnly = false;
      });
      body(v);
    });
  }
}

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
  // A test of a state's checks only (pageVariants): no picture.
  if (checksOnly) return;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const options = {
    animations: "disabled" as const,
    caret: "hide" as const,
    mask,
  };
  const file = v ? `${name}-${v.id}.png` : `${name}.png`;
  // The screenshot's own resizes do not reach the page (capture-resize.ts).
  await whileResizeHeld(page, async () => {
    if (target) {
      await expect(target).toHaveScreenshot(file, options);
    } else {
      await expect(page).toHaveScreenshot(file, options);
    }
  });
}

/**
 * No axe violations of WCAG 2.0 and 2.1, levels A and AA, but
 * aria-hidden-focus on Base UI's focus guards (axeFindings says why).
 */
export async function expectNoA11yViolations(
  page: Page,
  /** Parts of the page under test elsewhere (CSS selectors). */
  exclude: string[] = [],
  /** Only these parts (CSS selectors); the whole page when empty. */
  include: string[] = [],
  /** Rules that do not apply to the state (say why at the call). */
  disable: string[] = [],
): Promise<void> {
  // Legacy mode: axe runs in the page itself. The default runs it in
  // parts and finishes in a new blank page of the same context; in WebKit
  // a page whose open combobox holds the focus then sometimes stopped
  // answering (the next evaluate on it never returned, the gallery's
  // 10-minute timeout in CI): 3 of 22 runs with the popup open, none of
  // 24 with it closed, none of 24 in legacy mode. This applies to every
  // suite and engine (the visual checks' one axe helper). Legacy mode
  // still checks same-origin frames and leaves out cross-origin ones
  // only; the app renders no frames, so nothing is checked less.
  let builder = new AxeBuilder({ page })
    .setLegacyMode()
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  if (disable.length > 0) builder = builder.disableRules(disable);
  for (const selector of exclude) builder = builder.exclude(selector);
  for (const selector of include) builder = builder.include(selector);
  const results = await builder.analyze();
  expect(axeFindings(results.violations), "axe violations").toEqual([]);
}

/**
 * Nothing is wider than the viewport: no sideways scrolling. The window
 * alone proves little in the shell, whose root clips (overflow hidden)
 * and whose content container scrolls on its own: so also the shell, its
 * top bar and the content container must not overflow sideways, and
 * every visible control must lie inside the viewport (except in a list
 * that scrolls sideways on purpose, such as the tabs).
 */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  // Polled from here (not by waiting for the page's animations: a test
  // on Playwright's clock never ends them): the layout settles a moment
  // after a resize or a page change (the shell's columns move with a
  // transition; Firefox measured German pages mid-way); a real overflow
  // stays.
  const problems = () =>
    page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const problems: string[] = [];
      const name = (element: Element) =>
        element.getAttribute("data-testid") ??
        element.getAttribute("data-slot") ??
        element.tagName.toLowerCase();
      const root = document.documentElement;
      if (root.scrollWidth > viewport)
        problems.push(
          `the page is ${root.scrollWidth}px wide in a ${viewport}px viewport`,
        );
      for (const selector of [
        '[data-testid="shell"]',
        '[data-testid="shell"] > header',
        '[data-testid="content"]',
      ]) {
        const element = document.querySelector(selector);
        if (element && element.scrollWidth > element.clientWidth + 1) {
          problems.push(
            `${selector} holds ${element.scrollWidth}px in ${element.clientWidth}px`,
          );
          // What sticks out, for the failure message.
          const edge = element.getBoundingClientRect().right;
          const out = [...element.querySelectorAll("*")]
            .filter((child) => child.getBoundingClientRect().right > edge + 1)
            .slice(0, 3)
            .map(
              (child) =>
                `${name(child)}.${String(child.className).slice(0, 40)} "${(child.textContent ?? "").slice(0, 30)}"`,
            );
          if (out.length > 0)
            problems.push(`  sticking out: ${out.join(" | ")}`);
        }
      }
      // A sideways scroller on purpose: its own content may lie outside.
      const scrolledAside = (element: Element) => {
        for (
          let node = element.parentElement;
          node && node !== document.body;
          node = node.parentElement
        ) {
          if (node.matches('[data-testid="content"], [data-testid="shell"]'))
            continue;
          const { overflowX } = getComputedStyle(node);
          if (overflowX === "auto" || overflowX === "scroll") return true;
        }
        return false;
      };
      for (const control of document.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [tabindex]:not([tabindex="-1"])',
      )) {
        const box = control.getBoundingClientRect();
        const style = getComputedStyle(control);
        if (
          box.width === 0 ||
          box.height === 0 ||
          style.visibility === "hidden" ||
          control.closest('[aria-hidden="true"], [inert]') ||
          scrolledAside(control)
        )
          continue;
        if (box.left < -1 || box.right > viewport + 1)
          problems.push(
            `${name(control)} reaches ${Math.round(box.left)}..${Math.round(box.right)} in a ${viewport}px viewport`,
          );
      }
      return problems;
    });
  await expect.poll(problems, { message: "sideways overflow" }).toEqual([]);
}

/**
 * Waits until a layer or popup is open and its enter transition is over:
 * Base UI marks it data-open, and data-starting-style while it enters.
 * A count, not toBeVisible: in the container's Firefox a visibility
 * check on a layer just put in its portal crashed the page (once before
 * an axe run, once on the gallery's menu); attribute waits never did.
 */
export async function expectLayerOpen(layer: Locator): Promise<void> {
  await expect(layer.and(layer.page().locator("[data-open]"))).toHaveCount(1);
  await expect(layer).not.toHaveAttribute("data-starting-style");
}

/** The viewport for a variant, before the page opens. */
export async function useSize(page: Page, v: Variant): Promise<void> {
  await page.setViewportSize({ width: v.size.width, height: v.size.height });
}
