import { expect, type Locator, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { ORIGIN } from "../support/origin.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import {
  canvasWidget,
  railSlide,
  saveButton,
  studioInspector,
  studioRail,
} from "../support/studio.ts";
import {
  replaceDashboard,
  seedStudio,
  type StudioSeed,
  type StudioSeedOptions,
} from "./studio-seed.ts";
import { settle, stopClock } from "./surface-clock.ts";
import { pageVariants, useSize, type Variant } from "./variants.ts";

/*
 * How the `studio` suite (stage 5) opens and snaps the Studio: the
 * variant sets of plan "Visual checks", the regions' selectors, the
 * surfaces axe leaves out, and openStudioState on the seed
 * (studio-seed.ts). Each task writes its states in a spec of its own,
 * `studio-<name>.visual.spec.ts`, with these.
 */

/**
 * The Studio's editing states (no phone: below 720 px the Studio is
 * review mode, Task 20's): Chromium at tablet, laptop and wide in both
 * themes in English and at laptop in German; `laptop-en-light` also in
 * WebKit and Firefox (PAGE_VARIANT_OTHER_ENGINES). Ten images a state.
 */
export const STUDIO_VARIANTS: readonly string[] = [
  "tablet-en-light",
  "tablet-en-dark",
  "laptop-en-light",
  "laptop-en-dark",
  "wide-en-light",
  "wide-en-dark",
  "laptop-de-light",
  "laptop-de-dark",
];

/** Where an editing state's checks run: axe at laptop, both themes. */
const STUDIO_CHECKS = ["laptop-en-light", "laptop-en-dark"] as const;

/**
 * Declares a Studio editing state's test per variant (STUDIO_VARIANTS and
 * `extra`, such as Task 16's `tablet-de-light`): its checks at laptop in
 * both themes, none on a phone.
 */
export function studioVariants(
  body: (v: Variant) => void,
  extra: readonly string[] = [],
): void {
  pageVariants([...STUDIO_VARIANTS, ...extra], body, {
    checks: STUDIO_CHECKS,
  });
}

/** The Studio's regions, as a state's target or mask (Task 1's test ids). */
export const STAGE = '[data-testid="studio-stage"]';
export const INSPECTOR = '[data-testid="studio-inspector"]';
export const RAIL = '[data-testid="studio-rail"]';

/**
 * What axe leaves out in every `studio` state: the dashboard surfaces
 * (the canvas, a device screen, Play's player) draw in the dashboard's
 * theme and are tv-safety's to check. The overlay is checked.
 */
export const SURFACE_AXE_EXCLUDE = [
  ".editor-canvas",
  ".device-screen",
  ".play-mode",
];

/**
 * What changes from run to run in a Studio picture: the canvas header's
 * clock, rendered on the server with the real time (masked as in
 * tv-safety).
 */
export function studioMasks(page: Page): Locator[] {
  return [page.getByRole("time")];
}

/** The Studio's words in `locale`. */
const studioCatalog = (locale: Variant["locale"]) =>
  (locale === "de" ? studioDe : studioEn).studio as (typeof studioEn)["studio"];

/** A canvas widget's name by its title: "Services (rows), column 9, …". */
const widgetName = (title: string) => new RegExp(`^${title}( \\(|,)`);

/**
 * Seeds the Studio (`seed`, in the variant's language), opens it in the
 * variant's size and theme on the paused clock of the dashboard surfaces
 * (surface-clock.ts) and lets its data load, then selects what the seed
 * says: the empty slide, the Details slide and its widget, or the rows
 * widget. With `conflict`, someone else saves the dashboard meanwhile.
 */
export async function openStudioState(
  page: Page,
  v: Variant,
  seed: StudioSeedOptions = {},
  /**
   * A state's own preparation once the seed is in and the clock stopped,
   * before the Studio opens (Task 13: library images, an answer routed):
   * so a state need not add an option to the shared seed.
   */
  beforeOpen?: (seeded: StudioSeed) => Promise<void>,
): Promise<StudioSeed> {
  await useSize(page, v);
  const seeded = await seedStudio(page, { ...seed, locale: v.locale });
  await page
    .context()
    .addCookies([{ name: THEME_COOKIE, value: v.theme, url: ORIGIN }]);
  const tick = await stopClock(page);
  await beforeOpen?.(seeded);
  await page.goto(
    `/workspaces/${seeded.workspaceId}/dashboards/${seeded.dashboardId}/studio`,
  );
  await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
  await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
  // The values dashboard's measure table, rows and state widget.
  await settle(tick, saveButton(page, v.locale), [
    page.getByText("Beacon").first(),
    page.getByText("Checkout").first(),
  ]);
  const { names } = seeded;
  const slide = (name: string) =>
    railSlide(page, new RegExp(`\\b${name}\\b`)).first();
  if (seed.problems) {
    // First, on the first slide (selected on open, nothing else selected):
    // its duration under the least (5 seconds). The slide's field comes
    // before the dashboard's default duration. The selection the other
    // options ask for follows, so every option combines with this one.
    await studioInspector(page)
      .getByRole("spinbutton", {
        name: studioCatalog(v.locale).slideTab.duration,
        exact: true,
      })
      .first()
      .fill("1");
  }
  if (seed.slides === "empty-slide") await slide(names.empty).click();
  if (seed.widget && seed.widget !== "rows") {
    await slide(names.details).click();
    const title = {
      metric: names.metric,
      compare: names.compare,
      "measure-table": names.measureTable,
      gauge: names.gauge,
    }[seed.widget];
    await canvasWidget(page, v.locale, widgetName(title)).click();
  }
  if (seed.widget === "rows")
    await canvasWidget(page, v.locale, widgetName(names.rows)).click();
  if (seed.widget || seed.slides === "empty-slide" || seed.problems)
    await tick(1_500);
  if (seed.conflict) {
    const response = await page.request.get(
      `/v1/workspaces/${seeded.workspaceId}/dashboards/${seeded.dashboardId}`,
    );
    const { dashboard } = (await response.json()) as {
      dashboard: Record<string, unknown>;
    };
    await replaceDashboard(page, seeded.workspaceId, dashboard);
  }
  await expect(studioRail(page)).toBeVisible();
  return seeded;
}
