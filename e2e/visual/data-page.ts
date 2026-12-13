import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  seedDataWorkspace,
  type DataSeedOptions,
  type DataWorkspace,
} from "./data-seed.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  snap,
  useSize,
  type Variant,
} from "./variants.ts";

/**
 * How data.visual.spec.ts opens a seeded Data page and snaps its whole
 * content (moved out of the spec as they were; see the spec's header).
 */
export const CONTENT = '[data-testid="content"]';

/**
 * Lets the content container grow to its content for a snapshot: the
 * shell's fixed height and the container's own scrolling would cut the
 * picture at the viewport.
 */
const FULL_CONTENT = `
  html, body, [data-testid="shell"] {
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

/**
 * A seeded workspace (`seed`: what the state needs), opened at `path`
 * (below the workspace) in the variant's size and theme, with the page's
 * clock at the seed's.
 */
export async function openDataPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: DataWorkspace) => string,
  seed: Omit<DataSeedOptions, "locale"> = {},
): Promise<DataWorkspace> {
  await useSize(page, v);
  const workspace = await seedDataWorkspace(page, {
    ...seed,
    locale: v.locale,
  });
  await context.addCookies([
    { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
  ]);
  // Timers keep running; only the time stands still.
  await page.clock.setFixedTime(workspace.clock);
  await page.goto(`/workspaces/${workspace.workspaceId}${path(workspace)}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
  await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
  return workspace;
}

/**
 * Snaps the whole content as `name` (its full height; nothing in it
 * reacts to the pointer meanwhile), then, once per state in Chromium, axe
 * and the 320 px check.
 */
export async function checkDataPage(
  page: Page,
  name: string,
  v: Variant,
  options: { unpinned?: boolean; window?: boolean; wizard?: boolean } = {},
) {
  // `window`: a page that fills the height and scrolls in its own panes
  // (an editor's frame) is snapped as the window shows it.
  const full = options.window
    ? null
    : await page.addStyleTag({
        content:
          FULL_CONTENT +
          (options.unpinned ? UNPINNED : "") +
          (options.wizard ? WIZARD : ""),
      });
  await snap(page, name, v, page.getByTestId("content"));
  await full?.evaluate((style) => (style as Element).remove());

  if (test.info().project.name !== "chromium") return;
  if (v.size.name === "laptop" || v.id === "phone-en-light")
    await expectNoA11yViolations(page, [], [CONTENT]);
  if (v.id === "phone-en-light") {
    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  }
}
