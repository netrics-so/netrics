import { expect, test, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  addSlideButton,
  canvasGroup,
  chooseImageFlyout,
  doneButton,
  editSlideButton,
  imageField,
  inspectorField,
  openStudio,
  openMore,
  openReview,
  playLayer,
  reviewNote,
  reviewSlides,
  saveButton,
  slideSheet,
  stateText,
  studioHeading,
} from "./support/studio.ts";

/**
 * The Studio on a phone (web UI redesign, stage 5, Task 20; spec "Phone,
 * below 720 px: review mode"): the same address shows review mode: the
 * note, the preview and the slides, no layout control; a slide's
 * settings and its widgets' titles change in the slide sheet and Save
 * keeps them; Play opens from More; a window lower than 540 px shows
 * review mode too.
 */

function words(locale: Locale): typeof studioEn.studio {
  return (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
}

async function createBoard(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name,
        slides: [
          {
            name: "Sales",
            widgets: [
              {
                type: "text",
                x: 0,
                y: 0,
                w: 4,
                h: 2,
                title: null,
                text: "Hello",
                options: { size: "body", align: "start" },
              },
            ],
          },
          { name: "Team", widgets: [] },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

test.describe("at 375 × 812", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("review mode shows the note and no layout control", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Phone review");
    await openReview(page, workspaceId, dashboardId, locale);
    await expect(reviewNote(page, locale)).toBeVisible();
    await expect(reviewSlides(page, locale).getByRole("listitem")).toHaveCount(
      2,
    );
    await expect(editSlideButton(page, locale, 2)).toBeVisible();
    // No canvas to arrange on, no Add slide, no Add widget.
    await expect(canvasGroup(page, locale)).toHaveCount(0);
    await expect(addSlideButton(page, locale)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: words(locale).addMenu.add }),
    ).toHaveCount(0);
    // Nothing scrolls sideways.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("change a slide's duration and a widget's title in the slide sheet, Save, the chip reads Saved", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = words(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Phone edit");
    await openReview(page, workspaceId, dashboardId, locale);
    await expect(saveButton(page, locale)).toHaveCount(0);
    await editSlideButton(page, locale, 1).click();
    const sheet = slideSheet(page, locale, 1);
    await expect(sheet).toBeVisible();
    await sheet.getByLabel(t.slideTab.duration, { exact: true }).fill("45");
    const titles = sheet.getByRole("group", {
      name: t.review.widgetTitles,
      exact: true,
    });
    await titles.getByRole("textbox").first().fill("Greeting");
    // Not saved by the sheet: the draft has it, the bar says so.
    await doneButton(sheet, locale).click();
    await expect(sheet).toBeHidden();
    await expect(stateText(page, locale, "unsaved")).toBeVisible();
    await saveButton(page, locale).click();
    await expect(stateText(page, locale, "saved")).toBeVisible();

    const saved = await page.request.get(
      `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
    );
    const body = (await saved.json()) as {
      dashboard: {
        slides: {
          durationSeconds: number | null;
          widgets: { title: string | null }[];
        }[];
      };
    };
    expect(body.dashboard.slides[0]!.durationSeconds).toBe(45);
    expect(body.dashboard.slides[0]!.widgets[0]!.title).toBe("Greeting");
  });

  test("Play opens", async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = words(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createBoard(page, workspaceId, "Phone play");
    await openReview(page, workspaceId, dashboardId, locale);
    const menu = await openMore(page, locale);
    await menu
      .getByRole("menuitem", { name: t.editor.play, exact: true })
      .click();
    await expect(playLayer(page, locale, "Phone play")).toBeVisible();
  });
});

test("at a 500 px high window review mode shows; taller again, the editor with the same draft", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createBoard(page, workspaceId, "Short window");
  await page.setViewportSize({ width: 1280, height: 500 });
  await openReview(page, workspaceId, dashboardId, locale);
  await expect(reviewNote(page, locale)).toBeVisible();
  await expect(canvasGroup(page, locale)).toHaveCount(0);
  // An edit in review mode: the slide sheet's name.
  await editSlideButton(page, locale, 1).click();
  const sheet = slideSheet(page, locale, 1);
  await sheet
    .getByRole("textbox", { name: t.slideTab.name, exact: true })
    .fill("Sales today");
  await doneButton(sheet, locale).click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  // Taller again: the editor, the same draft.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(canvasGroup(page, locale)).toBeVisible();
  await expect(reviewNote(page, locale)).toBeHidden();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await expect(inspectorField(page, t.slideTab.name)).toHaveValue(
    "Sales today",
  );
});

test("crossing 720 px keeps the focus: from a field to the heading, from the slide sheet's duration to the inspector's", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createBoard(page, workspaceId, "Focus across");
  await page.setViewportSize({ width: 1280, height: 800 });
  await openStudio(page, workspaceId, dashboardId);
  // Hydrated to the end: the page's hidden copy of review mode (the
  // phone's first paint) is gone, so the Studio follows the focus.
  await expect(reviewNote(page, locale)).toHaveCount(0);
  // A field of the inspector: review mode has none, its heading has it.
  await inspectorField(page, t.slideTab.name).focus();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(reviewNote(page, locale)).toBeVisible();
  await expect(studioHeading(page)).toBeFocused();
  // The slide sheet open, its duration focused: the inspector's.
  await editSlideButton(page, locale, 1).click();
  const sheet = slideSheet(page, locale, 1);
  await sheet.getByLabel(t.slideTab.duration, { exact: true }).focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(reviewNote(page, locale)).toBeHidden();
  await expect(inspectorField(page, t.slideTab.duration)).toBeFocused();
});

test("a layer of the editor at the switch: Choose image, which holds no typed work, closes with the editor without a question; the draft is kept both ways", async ({
  page,
}, testInfo) => {
  // A guarded layer with typed work (a goal flyout) holds the switch
  // until it is clean or closed: proven in review-layer-hold.test.tsx;
  // no such layer opens from the editor on this base yet.
  const locale = testInfo.project.name as Locale;
  const t = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createBoard(page, workspaceId, "Layer across");
  await page.setViewportSize({ width: 1280, height: 800 });
  await openStudio(page, workspaceId, dashboardId);
  await expect(reviewNote(page, locale)).toHaveCount(0);
  await inspectorField(page, t.slideTab.name).fill("Sales today");
  await imageField(page, t.slideTab.background)
    .getByRole("button", { name: t.images.change, exact: true })
    .click();
  const flyout = chooseImageFlyout(page, locale);
  await expect(flyout).toBeVisible();
  // Narrow: review mode; the empty layer went with the editor, no
  // question was asked; the draft is the same.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(reviewNote(page, locale)).toBeVisible();
  await expect(flyout).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  // Wide again: the editor with the typed name.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(reviewNote(page, locale)).toBeHidden();
  await expect(inspectorField(page, t.slideTab.name)).toHaveValue(
    "Sales today",
  );
});
