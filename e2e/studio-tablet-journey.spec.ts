import {
  expect,
  test,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  canvasWidgets,
  inspectorRegion,
  openStudio,
  railSlide,
  sheetHandle,
  stateText,
  studioBar,
  studioRail,
  widgetTitleField,
} from "./support/studio.ts";

/**
 * The Studio on a tablet (web UI redesign, stage 5, Task 20; spec
 * "Tablet, 720 to 1,019 px"): at 768 × 1,024 the inspector is a bottom
 * sheet that follows the selection, with the canvas whole above it; its
 * detents by key and Escape; turning the tablet to 1,024 × 768 (the
 * docked inspector) and back keeps the selection, a typed Title, the
 * dirty state and the focus (Review Focus 1); and by touch the rail
 * moves a slide by its grip strip and scrolls under a finger.
 */

const PORTRAIT = { width: 768, height: 1024 };
const LANDSCAPE = { width: 1024, height: 768 };

function words(locale: Locale): typeof studioEn.studio {
  return (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
}

const text = (name: string, x = 0) => ({
  type: "text",
  x,
  y: 0,
  w: 4,
  h: 2,
  title: null,
  text: name,
  options: { size: "body", align: "start" },
});

/** A dashboard of `slides` slides, the first with two text widgets. */
async function createBoard(
  page: Page,
  workspaceId: string,
  name: string,
  slides = 2,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name,
        slides: Array.from({ length: slides }, (_, index) => ({
          name: `Slide ${String.fromCharCode(65 + index)}`,
          widgets: index === 0 ? [text("Hello"), text("World", 6)] : [],
        })),
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/** Where the sheet's top edge is, in the window. */
async function sheetTop(sheet: Locator): Promise<number> {
  const box = await sheet.boundingBox();
  if (!box) throw new Error("The sheet is not shown.");
  return box.y;
}

/** The sheet's top once its height has stopped moving (its transition). */
async function settledTop(sheet: Locator): Promise<number> {
  let last = Number.NaN;
  await expect
    .poll(
      async () => {
        const now = await sheetTop(sheet);
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [100] },
    )
    .toBe(true);
  return last;
}

test.describe("at 768 × 1,024", () => {
  test.use({ viewport: PORTRAIT });

  test("selecting a widget opens the sheet to half with the canvas whole above it", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Tablet sheet");
    await openStudio(page, workspaceId, dashboardId);
    const sheet = inspectorRegion(page, locale);
    const handle = sheetHandle(page, locale);
    // It opens peeking.
    await expect(handle).toHaveAttribute("aria-expanded", "false");

    await canvasWidgets(page, locale).first().click();
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    // At half: the sheet's top at the frame's middle, give or take.
    const viewport = page.viewportSize()!;
    const top = await settledTop(sheet);
    expect(top).toBeGreaterThan(viewport.height * 0.4);
    expect(top).toBeLessThan(viewport.height * 0.7);
    // The canvas is whole above it, at the stage's full width (spec's
    // worked example: 580 × 326 px; Task 20 gave it the height of the
    // lines around it).
    const canvas = canvasGroup(page, locale);
    await expect
      .poll(async () => {
        const box = (await canvas.boundingBox())!;
        return box.y >= 0 && box.y + box.height <= top && box.width >= 576;
      })
      .toBe(true);
  });

  test("on a canvas lower than 280 px the empty slide's state is one line, on a taller one the whole state", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = words(locale).stage;
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Tablet empty");
    await openStudio(page, workspaceId, dashboardId);
    await railSlide(page, /^2\b/).click();
    const handle = sheetHandle(page, locale);
    await handle.press("Enter");
    await settledTop(inspectorRegion(page, locale));
    const add = page
      .getByTestId("studio-stage")
      .getByRole("button", { name: t.addWidget, exact: true });
    const sentence = page.getByText(t.emptyText, { exact: true });
    // 768 × 1,024 at half: a canvas of 326 px, the whole state.
    await expect(add).toBeVisible();
    await expect(sentence).toBeVisible();
    // 768 × 700 at half: the canvas below 280 px, title and button only.
    await page.setViewportSize({ width: 768, height: 700 });
    await settledTop(inspectorRegion(page, locale));
    await expect(sentence).toBeHidden();
    await expect(add).toBeVisible();
  });

  test("Escape in the sheet moves it to peek and does not deselect", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Tablet escape");
    await openStudio(page, workspaceId, dashboardId);
    const widget = canvasWidgets(page, locale).first();
    await widget.click();
    const handle = sheetHandle(page, locale);
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    const title = widgetTitleField(page, locale);
    await title.focus();
    await page.keyboard.press("Escape");
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await expect(handle).toBeFocused();
    // Still the widget's inspector, the widget still selected.
    await expect(widget).toHaveAttribute("aria-pressed", "true");
  });

  test("the sheet's detents by key", async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Tablet keys");
    await openStudio(page, workspaceId, dashboardId);
    const sheet = inspectorRegion(page, locale);
    const handle = sheetHandle(page, locale);
    await handle.focus();
    const peek = await settledTop(sheet);
    // Enter: peek → half; Space: half → full; Enter: full → half; Space:
    // half → peek (going down from full).
    await page.keyboard.press("Enter");
    const half = await settledTop(sheet);
    expect(half).toBeLessThan(peek - 200);
    await page.keyboard.press(" ");
    const full = await settledTop(sheet);
    expect(full).toBeLessThan(half - 200);
    await page.keyboard.press("Enter");
    expect(await settledTop(sheet)).toBe(half);
    await page.keyboard.press(" ");
    expect(await settledTop(sheet)).toBe(peek);
    await expect(handle).toHaveAttribute("aria-expanded", "false");
  });
});

test('turning the tablet to 1,024 × 768 and back keeps the selection, the typed Title and "Unsaved changes"', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createBoard(page, workspaceId, "Tablet turn");
  // Landscape first: the inspector hidden there, so it must come back
  // when the focus is in it after the turn.
  await page.setViewportSize(LANDSCAPE);
  await openStudio(page, workspaceId, dashboardId);
  await studioBar(page)
    .getByRole("button", { name: t.bar.hideInspector, exact: true })
    .click();
  await expect(inspectorRegion(page, locale)).toBeHidden();

  // Portrait: the sheet (it has no hidden state); select, type a Title.
  await page.setViewportSize(PORTRAIT);
  const widget = canvasWidgets(page, locale).first();
  await widget.click();
  await expect(sheetHandle(page, locale)).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  const title = widgetTitleField(page, locale);
  await title.click();
  await page.keyboard.type("Revenue today");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Landscape: the inspector docked again, shown since it holds the focus.
  await page.setViewportSize(LANDSCAPE);
  await expect(sheetHandle(page, locale)).toBeHidden();
  await expect(inspectorRegion(page, locale)).toBeVisible();
  await expect(title).toHaveValue("Revenue today");
  await expect(title).toBeFocused();
  await expect(widget).toHaveAttribute("aria-pressed", "true");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  // Typing goes on where it was.
  await page.keyboard.type("!");

  // Portrait again.
  await page.setViewportSize(PORTRAIT);
  await expect(sheetHandle(page, locale)).toBeVisible();
  await expect(title).toHaveValue("Revenue today!");
  await expect(title).toBeFocused();
  await expect(widget).toHaveAttribute("aria-pressed", "true");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
});

/** A touch drag from `from` to `to` (CSS px), in steps, by CDP. */
async function touchDrag(
  cdp: CDPSession,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 12,
): Promise<void> {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  for (let step = 1; step <= steps; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        },
      ],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

test.describe("by touch", () => {
  test.use({ viewport: PORTRAIT, hasTouch: true });

  test("the rail moves a slide by its grip strip and scrolls under a finger; each row's menu shows", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = words(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(
      page,
      workspaceId,
      "Tablet touch",
      12,
    );
    await openStudio(page, workspaceId, dashboardId);
    expect(
      await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    ).toBe(true);
    const rail = studioRail(page);
    const first = railSlide(page, /^1\b.*Slide A/);
    await expect(first).toBeVisible();
    // On a coarse pointer each compact row's menu is in sight.
    await expect(
      rail.getByRole("button", {
        name: t.rail.menu.replace("{title}", "Slide A"),
        exact: true,
      }),
    ).toBeVisible();

    const cdp = await page.context().newCDPSession(page);
    // The grip strip above the first thumbnail moves it down two rows.
    const firstItem = rail.getByRole("listitem").first();
    const strip = (await firstItem.boundingBox())!;
    const target = (await rail.getByRole("listitem").nth(2).boundingBox())!;
    // At the strip's start, by its grip (its end holds the row's menu).
    await touchDrag(
      cdp,
      { x: strip.x + 16, y: strip.y + 12 },
      { x: strip.x + 16, y: target.y + target.height - 4 },
    );
    await expect(railSlide(page, /^3\b.*Slide A/)).toBeVisible();
    await expect(railSlide(page, /^1\b.*Slide B/)).toBeVisible();
    await expect(stateText(page, locale, "unsaved")).toBeVisible();

    // A finger on a row's thumbnail scrolls the rail, never drags.
    const scroller = page.getByRole("navigation", {
      name: t.rail.title,
      exact: true,
    });
    const scrollTop = () => scroller.evaluate((element) => element.scrollTop);
    expect(await scrollTop()).toBe(0);
    const row = (await railSlide(page, /^4\b/).boundingBox())!;
    const centre = { x: row.x + row.width / 2, y: row.y + row.height / 2 };
    await touchDrag(cdp, centre, { x: centre.x, y: centre.y - 240 });
    await expect.poll(scrollTop).toBeGreaterThan(100);
    // The order is the one the strip made: the finger moved nothing.
    await expect(railSlide(page, /^3\b.*Slide A/)).toBeAttached();
    await expect(railSlide(page, /^4\b.*Slide D/)).toBeAttached();
  });
});
