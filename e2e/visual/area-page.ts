import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  entryCheckLocaleNow,
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  snap,
  useSize,
  type Locale,
  type Variant,
} from "./variants.ts";

/**
 * How a page state of a rebuilt area (Data, Build) is opened on its seed
 * and snapped: data-page.ts and build-page.ts wrap these with their seeds.
 */

/** The shell's content container: what a page state snaps by default. */
export const CONTENT = '[data-testid="content"]';

/** What every area seed gives: its workspace and the time it is relative to. */
export type AreaSeed = { workspaceId: string; clock: Date };

/**
 * Lets the content container grow to its content for a snapshot: the
 * shell's fixed height and the container's own scrolling would cut the
 * picture at the viewport.
 */
const FULL_CONTENT = `
  html, body, [data-testid="shell"], [data-testid="site-frame"] {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
  }
  ${CONTENT} {
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
  }
  /* The page scrolls under the pointer for the shot: no hover state. */
  ${CONTENT}, ${CONTENT} * {
    pointer-events: none !important;
  }
`;

/**
 * For a page taller than the viewport with a primary action: PageHeader's
 * pinned bar watches the title in the container that no longer scrolls
 * for the shot, and Firefox may pin it meanwhile. The page is shown from
 * its top, where the bar is not pinned.
 */
const UNPINNED = `
  [data-testid="page-bar"] {
    visibility: hidden !important;
  }
`;

/**
 * For a wizard (Add source): its footer is pinned to the bottom of the
 * container that no longer scrolls for the shot, where it would cover
 * the step. It is shown after the step, where it ends.
 */
const WIZARD = `
  [data-slot="wizard-footer"] {
    position: static !important;
  }
`;

/** Marks the parts axe checks of a state, by locator. */
const AXE_PART = "data-visual-axe";

/**
 * A seeded workspace (`seed`: what the state needs, in the variant's
 * language), opened at `path` (from the origin) in the variant's size and
 * theme, with the page's clock at the seed's.
 */
export async function openAreaPage<S extends AreaSeed>(
  page: Page,
  context: BrowserContext,
  v: Variant,
  seed: (page: Page, locale: Locale) => Promise<S>,
  path: (seed: S) => string,
): Promise<S> {
  await useSize(page, v);
  const seeded = await seed(page, v.locale);
  await context.addCookies([
    { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
  ]);
  // Timers keep running; only the time stands still.
  await page.clock.setFixedTime(seeded.clock);
  await page.goto(path(seeded));
  await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
  await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
  return seeded;
}

/**
 * Snaps a state as `name`, then, once per state in Chromium, axe (at
 * laptop size in both themes and on the light phone) and the 320 px
 * check (on that phone). A state declared with pageVariants gets those
 * variants as tests of their own when they are not snapped (checksOnlyNow:
 * no picture there), so the checks never depend on the snapped variants.
 *
 * By default the shell's content is snapped at its whole height (nothing
 * in it reacts to the pointer meanwhile) and axe checks the content.
 * - `window`: a page that fills the height and scrolls in its own panes
 *   (an editor's frame) is snapped as the window shows it.
 * - `unpinned`, `wizard`: see UNPINNED and WIZARD.
 * - `target`: what is snapped and checked instead of the content (the
 *   content container of the shell or of the site frame).
 * - `layer`: a flyout or modal, drawn outside the content: the viewport is
 *   snapped with it open, as the window shows it, and axe checks it with
 *   the target.
 * - `mask`: parts covered in the picture (a live dashboard surface, whose
 *   look is tv-safety's job).
 * - `axeExclude`: parts axe leaves out (CSS selectors), such as a theme's
 *   sample slide drawn in colours the state chose below AA on purpose.
 * - `viewport`: the viewport is snapped as the window shows it, not the
 *   target (an entry page, whose brand pane lies outside its `main`);
 *   axe and the 320 px check still use `target`.
 * - `checkLocale`: the state's checks run in this language only; in the
 *   others it is only snapped. entryVariants sets it ("de") for every
 *   test it declares, so its three German check-only tests check an
 *   entry state.
 */
export async function checkAreaPage(
  page: Page,
  name: string,
  v: Variant,
  options: {
    unpinned?: boolean;
    window?: boolean;
    wizard?: boolean;
    mask?: Locator[];
    layer?: Locator;
    target?: Locator;
    axeExclude?: string[];
    viewport?: boolean;
    checkLocale?: "de";
  } = {},
): Promise<void> {
  const target = options.target ?? page.getByTestId("content");
  const mask = options.mask ?? [];
  const checkLocale = options.checkLocale ?? entryCheckLocaleNow();
  if (options.layer) {
    await expect(options.layer).toBeVisible();
    await snap(page, name, v, undefined, mask);
  } else if (options.viewport) {
    await expect(target).toBeVisible();
    await snap(page, name, v, undefined, mask);
  } else {
    const full = options.window
      ? null
      : await page.addStyleTag({
          content:
            FULL_CONTENT +
            (options.unpinned ? UNPINNED : "") +
            (options.wizard ? WIZARD : ""),
        });
    await snap(page, name, v, target, mask);
    await full?.evaluate((style) => (style as Element).remove());
  }

  if (test.info().project.name !== "chromium") return;
  if (checkLocale) {
    if (v.locale !== checkLocale) return;
    await expect(page.locator("html")).toHaveAttribute("lang", checkLocale);
  }
  // The light phone in the state's language (a German-only state's is
  // phone-de-light): pageVariants gives every state these variants.
  const lightPhone = v.size.name === "phone" && v.theme === "light";
  if (v.size.name === "laptop" || lightPhone) {
    const parts = [target, ...(options.layer ? [options.layer] : [])];
    for (const part of parts)
      await part.evaluate((element, attribute) => {
        element.setAttribute(attribute, "");
      }, AXE_PART);
    // Behind an open layer the page is inert (packages/ui
    // lib/inert-outside.ts, #1399): what is inert is left out (a scrolled
    // content container there holds nothing focusable on purpose), and
    // every rule runs on the layer. The page is checked without the layer
    // in its own state.
    await expectNoA11yViolations(
      page,
      [...(options.axeExclude ?? []), ...(options.layer ? ["[inert]"] : [])],
      [`[${AXE_PART}]`],
    );
    for (const part of parts)
      await part.evaluate((element, attribute) => {
        element.removeAttribute(attribute);
      }, AXE_PART);
  }
  if (lightPhone) {
    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  }
}
