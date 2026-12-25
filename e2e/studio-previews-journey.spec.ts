import { expect, test } from "@playwright/test";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  allFormatsToggle,
  backToAutoButton,
  customizeButton,
  deviceFrame,
  deviceSelect,
  formatCard,
  formatCards,
  formatTab,
  makePrimaryButton,
  noticeUndo,
  openStudio,
  stateText,
  studioNotice,
  studioStage,
} from "./support/studio.ts";

/**
 * A format's preview and its custom layout in the Studio (web UI
 * redesign, stage 5, Task 12): the device choice in the stage head, one
 * page control, Make primary blocked with its slides named, a format
 * opened from "All formats", Customize, and Back to auto without a
 * question, its notice's Undo bringing the custom layout back.
 */

/** Sixteen 3 × 2 cards: 16:9 is full, 9:16 needs two pages. */
const cards = Array.from({ length: 16 }, (_, index) => ({
  type: "text",
  x: (index % 4) * 3,
  y: Math.floor(index / 4) * 2,
  w: 3,
  h: 2,
  title: null,
  text: `Card ${index}`,
  options: { size: "body", align: "start" },
}));

test("a preview: the device, one page control, Make primary blocked, a format from All formats, Customize, Back to auto and Undo", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const names = (locale === "de" ? dashboardsDe : dashboardsEn)
    .formatNames as typeof dashboardsEn.formatNames;
  const t = studio.formats;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Preview board",
        slides: [{ name: "Sales", widgets: cards }],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  const stage = studioStage(page);

  // 9:16: the preview on the portrait TV, chosen in the head.
  await formatTab(page, /\b9:16\b/).click();
  const device = deviceSelect(page, locale);
  await expect(device).toHaveText(t.device["tv-portrait"]);
  // One device, on the stage: the portrait TV.
  await expect(stage.getByRole("figure")).toHaveCount(1);
  await expect(
    deviceFrame(page, new RegExp(`^${t.device["tv-portrait"]} · `)),
  ).toBeVisible();
  await device.click();
  await page.getByRole("option", { name: t.device.phone, exact: true }).click();
  await expect(device).toHaveText(t.device.phone);
  await expect(
    deviceFrame(page, `${t.device.phone} · 390 × 844`),
  ).toBeVisible();

  // One page control: the head's stepper, no tabs of the preview's own.
  const page1 = fill(studio.stage.page, { page: 1, pages: 2 });
  const page2 = fill(studio.stage.page, { page: 2, pages: 2 });
  await expect(stage.getByText(page1, { exact: true })).toHaveCount(1);
  await expect(stage.getByRole("tablist", { name: t.pages })).toHaveCount(0);
  await stage
    .getByRole("button", { name: studio.stage.nextPage, exact: true })
    .click();
  await expect(stage.getByText(page2, { exact: true })).toHaveCount(1);
  await expect(stage.getByText(page1, { exact: true })).toHaveCount(0);

  // Make primary is blocked: the slide continues on a second page.
  const make = makePrimaryButton(page, locale);
  await expect(make).toHaveAttribute("aria-disabled", "true");
  const blocked = fill(t.blockedOverflow, { slide: "Sales" });
  await expect(stage.getByRole("link", { name: blocked })).toBeVisible();
  await expect(
    stage.getByRole("button", { name: t.moveOverflow, exact: true }),
  ).toBeVisible();

  // All formats: a card per format; Portrait's opens 9:16 again.
  const overview = allFormatsToggle(page, locale);
  await overview.click();
  await expect(overview).toHaveAttribute("aria-pressed", "true");
  await expect(formatCards(page, locale)).toHaveCount(6);
  await formatCard(page, locale, `${names["9x16"]} 9:16`).click();
  await expect(overview).toHaveAttribute("aria-pressed", "false");
  await expect(formatTab(page, /\b9:16\b/)).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Customize: the custom format's head; the focus stays on its tab.
  await customizeButton(page, locale).click();
  const head = stage.getByText(fill(t.customHead, { ratio: "9:16" }), {
    exact: true,
  });
  await expect(head).toBeVisible();
  await expect(formatTab(page, /\b9:16\b/)).toBeFocused();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Back to auto asks nothing; the notice's Undo brings the layout back.
  await backToAutoButton(page, locale).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(head).toHaveCount(0);
  await expect(customizeButton(page, locale)).toBeVisible();
  await expect(
    studioNotice(page, fill(t.backToAutoDone, { ratio: "9:16" })),
  ).toBeVisible();
  await noticeUndo(page, locale).click();
  await expect(head).toBeVisible();
  await expect(backToAutoButton(page, locale)).toBeVisible();
});

test("a preview by the keyboard only: the head's rows, the page control, the panel, the blockers, Customize, Back to auto and the notice's Undo", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const t = studio.formats;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: { name: "Keys board", slides: [{ name: "Sales", widgets: cards }] },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const stage = studioStage(page);

  // The format tabs by their keys: ArrowRight from TV opens 9:16.
  const tv = formatTab(page, /\b16:9\b/);
  await tv.focus();
  await page.keyboard.press("ArrowRight");
  const portrait = formatTab(page, /\b9:16\b/);
  await expect(portrait).toBeFocused();
  await expect(portrait).toHaveAttribute("aria-selected", "true");

  // Tab walks the head, then the second row, then the panel and what
  // the panel holds, in reading order.
  const order = [
    allFormatsToggle(page, locale),
    deviceSelect(page, locale),
    customizeButton(page, locale),
    makePrimaryButton(page, locale),
    stage.getByRole("button", { name: studio.stage.previousPage, exact: true }),
    stage.getByRole("button", { name: studio.stage.nextPage, exact: true }),
    stage.getByRole("tabpanel"),
    stage.getByRole("link", {
      name: fill(t.blockedOverflow, { slide: "Sales" }),
    }),
    stage.getByRole("button", { name: t.moveOverflow, exact: true }),
  ];
  for (const target of order) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
  }
  // The stepper by Enter: page 2.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(order[5]!).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    stage.getByText(fill(studio.stage.page, { page: 2, pages: 2 }), {
      exact: true,
    }),
  ).toBeVisible();

  // Customize by the keyboard: the custom head, the focus on the tab.
  await customizeButton(page, locale).focus();
  await page.keyboard.press("Enter");
  const head = stage.getByText(fill(t.customHead, { ratio: "9:16" }), {
    exact: true,
  });
  await expect(head).toBeVisible();
  await expect(portrait).toBeFocused();

  // Back to auto by the keyboard: no question, the focus back on the tab.
  const back = backToAutoButton(page, locale);
  for (let press = 0; press < 20; press++) {
    if (await back.evaluate((node) => node === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(head).toHaveCount(0);
  await expect(portrait).toBeFocused();

  // The notice's Undo by the keyboard (Shift+Tab back to it).
  const undo = noticeUndo(page, locale);
  await expect(undo).toBeVisible();
  for (let press = 0; press < 60; press++) {
    if (await undo.evaluate((node) => node === document.activeElement)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(head).toBeVisible();
});
