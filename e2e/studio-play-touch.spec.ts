import { expect, test, type Locator, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  moreButton,
  openStudio,
  playButton,
  playLayer,
} from "./support/studio.ts";

/**
 * Play on a touch screen (#1456): the controls fade 3 s after the
 * opening; a tap on the faded bar only shows it, a tap on a control then
 * runs it and leaves the focus off the controls, so they fade again
 * (Android focuses a tapped button); Exit ends Play. Below 1,280 px of
 * window More holds the live line, below 1,020 px Play and Show on
 * screens too: a tap on More's Play plays.
 */

test.use({ hasTouch: true });

const NAME = "Touch board";

function words(locale: Locale) {
  return (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
}

/** A dashboard of two slides, each shown an hour (nothing advances). */
async function seed(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const slide = (name: string) => ({
    name,
    durationSeconds: 3600,
    widgets: [],
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: { name: NAME, slides: [slide("Alpha"), slide("Beta")] },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  return { workspaceId, dashboardId };
}

/** The position line's text for slide `number` of 2, not paused. */
function position(locale: Locale, number: number): string {
  const line = words(locale).play.position.split("{paused")[0]!;
  return fill(line, { number, count: 2 });
}

/** Taps the middle of `target`'s box (where a finger lands, whatever is on top). */
async function tapAt(page: Page, target: Locator) {
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test("Play by touch: a tap on the faded bar shows it, a tap on a control runs it and the bar fades again, Exit ends it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId, dashboardId } = await seed(page, locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openStudio(page, workspaceId, dashboardId);

  await playButton(page, locale).tap();
  const layer = playLayer(page, locale, NAME);
  await expect(layer).toBeVisible();
  const controls = layer.getByRole("group", { name: t.play.controls });
  const line = controls.locator('[aria-live="polite"]');
  const next = controls.getByRole("button", { name: t.play.next, exact: true });
  await expect(controls).not.toHaveAttribute("data-hidden");
  await expect(line).toHaveText(position(locale, 1));

  // 3 s after the opening the bar fades, and once faded takes no pointer.
  await expect(controls).toHaveAttribute("data-faded", "", { timeout: 10_000 });
  // A tap where Next lies only shows the bar: Next does not run.
  await tapAt(page, next);
  await expect(controls).not.toHaveAttribute("data-hidden");
  await expect(controls).not.toHaveAttribute("data-faded");
  await expect(line).toHaveText(position(locale, 1));

  // Shown, a tap on Next is Next's; the focus is not left on it.
  await next.tap();
  await expect(line).toHaveText(position(locale, 2));
  await expect(next).not.toBeFocused();
  await expect(
    controls.getByRole("button", { name: t.play.previous, exact: true }),
  ).not.toBeFocused();
  // Nothing holds the bar: it fades again.
  await expect(controls).toHaveAttribute("data-hidden", "", {
    timeout: 10_000,
  });

  // Faded, a tap shows it; then a tap on Exit ends Play.
  await expect(controls).toHaveAttribute("data-faded", "", { timeout: 10_000 });
  const exit = controls.getByRole("button", {
    name: new RegExp(`^${t.play.exit}`),
  });
  await tapAt(page, exit);
  await expect(controls).not.toHaveAttribute("data-faded");
  await expect(layer).toBeVisible();
  await exit.tap();
  await expect(layer).toHaveCount(0);
});

test("below 1,280 px More holds what the bar leaves out, and a tap on its Play plays", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId, dashboardId } = await seed(page, locale);
  const items = () => page.getByRole("menu").getByRole("menuitem");
  const item = (name: string) =>
    page.getByRole("menuitem", { name, exact: true });

  // 1,100 px: Play and Show on screens in the bar; More's first item is
  // the live line, which is not a control.
  await page.setViewportSize({ width: 1100, height: 800 });
  await openStudio(page, workspaceId, dashboardId);
  await expect(playButton(page, locale)).toBeVisible();
  await moreButton(page, locale).tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(items().first()).toHaveText(t.status.notLive);
  await expect(items().first()).toHaveAttribute("aria-disabled", "true");
  await expect(item(t.editor.play)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // 900 px: Play and Show on screens move into More.
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(playButton(page, locale)).toBeHidden();
  await moreButton(page, locale).tap();
  await expect(item(t.editor.play)).toBeVisible();
  await expect(item(t.editor.showOnTvs)).toBeVisible();
  await item(t.editor.play).tap();
  const layer = playLayer(page, locale, NAME);
  await expect(layer).toBeVisible();
  await expect(
    layer
      .getByRole("group", { name: t.play.controls })
      .locator('[aria-live="polite"]'),
  ).toHaveText(position(locale, 1));
  await page.keyboard.press("Escape");
  await expect(layer).toHaveCount(0);
});
