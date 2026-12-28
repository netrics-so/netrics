import { expect, test, type Locator, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  allFormatsToggle,
  canvasGroup,
  canvasWidgets,
  formatTab,
  openStudio,
  railSlide,
  stateText,
  studioStage,
} from "./support/studio.ts";
import { seedValuesDashboard } from "./visual/values-dashboard.ts";

/**
 * The Studio without a pointer. Tab reaches a widget on the
 * canvas; the arrow keys move it, Shift and an arrow resize it, Delete
 * removes it and Ctrl/Cmd+Z brings it back, each said in the live
 * region; Alt+ArrowDown moves the selected slide in the rail; Ctrl/Cmd+S
 * saves.
 */

/** Presses Tab until `target` has the focus (at most `max` times). */
async function tabTo(page: Page, target: Locator, max = 120): Promise<void> {
  for (let press = 0; press < max; press++) {
    if (await target.evaluate((node) => node === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** `text` as a regular expression that matches it literally. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** What follows `{name}` in an announcement, filled in. */
function after(
  message: string,
  values: Record<string, string | number>,
): string {
  return fill(message.split("{name}")[1]!, values);
}

test("without a pointer: Tab to a widget, arrows move it, Shift+Arrow resizes, Delete removes it, Ctrl/Cmd+Z brings it back, Alt+ArrowDown moves the slide, Ctrl/Cmd+S saves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const announce = studio.document.announce;
  const { workspaceId } = await startWorkspace(page, locale);
  const slide = (name: string, widgets: unknown[] = []) => ({
    name,
    widgets,
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Keyboard board",
        slides: [
          slide("Alpha", [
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
          ]),
          slide("Beta"),
          slide("Gamma"),
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  await expect(stateText(page, locale, "saved")).toBeVisible();

  // Tab reaches the widget: column 1, row 1, 4 by 2 cells.
  const widgets = canvasWidgets(page, locale);
  await expect(widgets).toHaveCount(1);
  const widget = widgets.first();
  const at = (column: number, w: number) =>
    new RegExp(
      fill(studio.canvas.widgetLabel.split("{problem")[0]!, {
        name: ".+",
        column,
        row: 1,
        w,
        h: 2,
      }),
    );
  await expect(widget).toHaveAccessibleName(at(1, 4));
  await tabTo(page, widget);

  // The Studio's live region, by its attributes: what it says, whole.
  const live = page.locator('[aria-live="polite"][aria-atomic="true"]');
  await expect(live).toHaveCount(1);
  /** The widget's announcement: its name, then `rest`, nothing else. */
  const announced = (rest: string) => new RegExp(`^\\S.*${literal(rest)}$`);

  // ArrowRight: one column on, and the live region says which.
  const moved = announced(after(announce.moved, { column: 2, row: 1 }));
  await expect(live).not.toHaveText(moved);
  await page.keyboard.press("ArrowRight");
  await expect(live).toHaveText(moved);
  await expect(widget).toHaveAccessibleName(at(2, 4));
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Shift+ArrowRight: one column wider.
  const resized = announced(after(announce.resized, { w: 5, h: 2 }));
  await expect(live).not.toHaveText(resized);
  await page.keyboard.press("Shift+ArrowRight");
  await expect(live).toHaveText(resized);
  await expect(widget).toHaveAccessibleName(at(2, 5));

  // Delete removes it; Ctrl/Cmd+Z brings it back, moved and resized.
  await page.keyboard.press("Delete");
  await expect(widgets).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(widgets).toHaveCount(1);
  await expect(widget).toHaveAccessibleName(at(2, 5));

  // Enter selects it; Escape in the stage goes back to the slide, the
  // focus on the canvas.
  await tabTo(page, widget);
  await page.keyboard.press("Enter");
  await expect(widget).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(widget).toHaveAttribute("aria-pressed", "false");
  await expect(canvasGroup(page, locale)).toBeFocused();

  // "All formats" by the keyboard, then Shift+Tab onto the format tabs and
  // Tab back: the overview stays on (focus selects no format while it
  // shows); Enter on a tab opens that format again.
  const overview = allFormatsToggle(page, locale);
  await tabTo(page, overview);
  await page.keyboard.press("Enter");
  await expect(overview).toHaveAttribute("aria-pressed", "true");
  const tv = formatTab(page, /\b16:9\b/);
  await page.keyboard.press("Shift+Tab");
  await expect(tv).toBeFocused();
  await expect(overview).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await expect(overview).toBeFocused();
  await expect(overview).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Shift+Tab");
  await expect(tv).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overview).toHaveAttribute("aria-pressed", "false");
  await expect(tv).toHaveAttribute("aria-selected", "true");
  await expect(canvasWidgets(page, locale)).toHaveCount(1);

  // Alt+ArrowDown on the selected slide moves it down: Alpha is second.
  const first = railSlide(page, /^1 \S+ 3: /);
  await expect(first).toHaveAccessibleName(new RegExp("^1 \\S+ 3: Alpha,"));
  await tabTo(page, first);
  const slideMoved = fill(announce.slideMoved, {
    slide: fill(studio.document.quoted, { name: "Alpha" }),
    position: 2,
    count: 3,
  });
  await expect(live).not.toHaveText(slideMoved);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(live).toHaveText(slideMoved);
  await expect(railSlide(page, /^1 \S+ 3: Beta,/)).toHaveCount(1);
  await expect(railSlide(page, /^2 \S+ 3: Alpha,/)).toHaveCount(1);

  // Ctrl/Cmd+S saves: "Unsaved changes", then "Saved".
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await saved).status()).toBe(200);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  const stored = (await (
    await page.request.get(
      `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
    )
  ).json()) as {
    dashboard: {
      slides: Array<{
        name: string | null;
        widgets: Array<{ x: number; w: number }>;
      }>;
    };
  };
  expect(stored.dashboard.slides.map((entry) => entry.name)).toEqual([
    "Beta",
    "Alpha",
    "Gamma",
  ]);
  expect(stored.dashboard.slides[1]!.widgets).toMatchObject([{ x: 1, w: 5 }]);
});

/**
 * The canvas under the overlay is a picture (#1461): its line chart's and
 * table's scroll areas, keyboard-focusable in Chromium once their data
 * has loaded, took two tab stops between the stage head and the first
 * widget. Tab from "All formats" goes straight to the overlay's widgets.
 */
test("Tab from the stage head reaches the overlay with no stop inside the canvas", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  // Measure widgets in the value, line, bar and table views over fixed
  // data, a rows table, a state list and a text.
  const dashboardId = await seedValuesDashboard(
    page,
    workspaceId,
    "Canvas tab stops",
  );
  await openStudio(page, workspaceId, dashboardId);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  const widgets = canvasWidgets(page, locale);
  await expect(widgets).toHaveCount(7);
  // The data has loaded: the table's rows and the line chart are drawn.
  const stage = studioStage(page);
  await expect(stage.getByRole("cell", { name: "Atlas" })).toBeVisible();
  await expect(stage.getByRole("cell", { name: "Checkout" })).toBeVisible();

  const overview = allFormatsToggle(page, locale);
  await tabTo(page, overview);
  await expect(overview).toBeFocused();
  await page.keyboard.press("Tab");
  // The first widget of the overlay, not a part of the picture under it.
  await expect(widgets.first()).toBeFocused();
  await expect(widgets.first()).toHaveAccessibleName(/^Installs( \(|,)/);
});
