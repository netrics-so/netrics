import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { goalsDe } from "../apps/web/src/messages/goals/de.ts";
import { goalsEn } from "../apps/web/src/messages/goals/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  chooseImageFlyout,
  discardChanges,
  goalButton,
  goalFlyout,
  imageField,
  openMore,
  openStudio,
  playButton,
  playLayer,
  railSlide,
  showOnScreensButton,
  stateText,
  studioInspector,
  studioRail,
} from "./support/studio.ts";

/**
 * In the Studio, the confirmation keeps Ctrl/Cmd+S from saving behind it
 * (moved from shell-layers.spec.ts).
 */

test("Studio shortcuts do not save behind an open confirmation", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const common = (de ? commonDe : commonEn).common as typeof commonEn.common;
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Layers board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);

  // Every write the page sends while the question is open.
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });

  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  writes.length = 0;
  await discardChanges(page, locale);
  const question = page.getByRole("alertdialog", {
    name: studio.editor.discardConfirm,
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    exact: true,
  });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForTimeout(500);
  expect(writes).toEqual([]);
  await expect(question).toBeVisible();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Escape cancels; the shortcut works again (it saves now).
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
});

test("Ctrl/Cmd+B in the Studio leaves the menu minimized", async ({
  page,
}, testInfo) => {
  // The Studio forces the menu minimized and the menu shortcut off, so
  // the key means nothing there; the Studio's rebuild must keep that.
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const menu = page.getByTestId("shell");
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Menu board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  await expect(menu).toHaveAttribute("data-menu", "minimized");

  // An edit, so the Studio's own undo shows the keys were handled.
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+b");
  // Keys are handled in order: once the undo after it has taken effect,
  // Ctrl/Cmd+B has been heard too.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(stateText(page, locale, "saved")).toBeVisible();
  await expect(menu).toHaveAttribute("data-menu", "minimized");
});

// Task 8 (#848): the Studio's shortcuts are one document listener that
// rests while any layer is open.
test("Ctrl/Cmd+S, Z and the clipboard keys do nothing behind a question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const common = (de ? commonDe : commonEn).common as typeof commonEn.common;
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Keys board",
        slides: [
          {
            widgets: [
              {
                type: "text",
                x: 0,
                y: 0,
                w: 4,
                h: 2,
                title: "Notes",
                text: "Hello",
                options: { size: "body", align: "start" },
              },
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const widgets = canvasGroup(page, locale).getByRole("button");
  await expect(widgets).toHaveCount(1);

  // The widget selected and copied, one change made: every key has work.
  await widgets.first().click();
  await page.keyboard.press("ControlOrMeta+c");
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await railSlide(page, /^1\b/).click();
  await widgets.first().click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });
  const slides = studioRail(page).getByRole("button", {
    name: /^\d+ \S+ \d+: /,
  });
  await expect(slides).toHaveCount(2);

  await discardChanges(page, locale);
  const question = page.getByRole("alertdialog", {
    name: studio.editor.discardConfirm,
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    exact: true,
  });
  await expect(cancel).toBeFocused();
  for (const key of ["s", "z", "y", "c", "v", "d"])
    await page.keyboard.press(`ControlOrMeta+${key}`);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(question).toBeVisible();
  expect(writes).toEqual([]);

  // Closed: nothing happened behind it (no save, the edit kept, no widget
  // added), and the keys work again (Cmd/Ctrl+D duplicates the widget).
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  expect(writes).toEqual([]);
  await expect(slides).toHaveCount(2);
  await expect(widgets).toHaveCount(1);
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Not behind a menu either (not modal: nothing behind it is inert).
  const menu = await openMore(page, locale);
  for (const key of ["s", "z", "d", "v"])
    await page.keyboard.press(`ControlOrMeta+${key}`);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  expect(writes).toEqual([]);
  await expect(slides).toHaveCount(2);
  await expect(widgets).toHaveCount(1);
  await widgets.first().focus();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(widgets).toHaveCount(2);
});

// Task 19 (#848): Show on screens is the Build area's flyout and Play a
// modal layer of the package's stack, so the Studio's shortcuts rest
// behind both (the old native dialog let them through).
test("Ctrl/Cmd+S, Z and the clipboard keys do nothing behind Show on screens", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const flyoutText = (de ? dashboardsDe : dashboardsEn)
    .showOnScreens as typeof dashboardsEn.showOnScreens;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Screens board",
        slides: [
          {
            widgets: [
              {
                type: "text",
                x: 0,
                y: 0,
                w: 4,
                h: 2,
                title: "Notes",
                text: "Hello",
                options: { size: "body", align: "start" },
              },
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const widgets = canvasGroup(page, locale).getByRole("button");
  await expect(widgets).toHaveCount(1);

  // The widget selected and copied, one change made: every key has work.
  await widgets.first().click();
  await page.keyboard.press("ControlOrMeta+c");
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await railSlide(page, /^1\b/).click();
  await widgets.first().click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });
  const slides = studioRail(page).getByRole("button", {
    name: /^\d+ \S+ \d+: /,
  });
  await expect(slides).toHaveCount(2);
  const keys = async () => {
    for (const key of ["s", "z", "y", "c", "v", "d"])
      await page.keyboard.press(`ControlOrMeta+${key}`);
    await page.keyboard.press("ControlOrMeta+Shift+z");
  };
  const unchanged = async () => {
    expect(writes).toEqual([]);
    await expect(slides).toHaveCount(2);
    await expect(widgets).toHaveCount(1);
    await expect(stateText(page, locale, "unsaved")).toBeVisible();
  };

  // Show on screens, with the line that the draft is not shown.
  await showOnScreensButton(page, locale).click();
  const flyout = page.getByRole("dialog", {
    name: flyoutText.title,
    exact: true,
  });
  await expect(flyout).toBeFocused();
  await expect(flyout).toContainText(studio.showOnScreens.unsaved);
  await keys();
  await expect(flyout).toBeVisible();
  // Nothing ticked: Escape closes it at once.
  await page.keyboard.press("Escape");
  await expect(flyout).toHaveCount(0);
  await unchanged();

  // Play: the same keys, then Escape ends it.
  await playButton(page, locale).click();
  const layer = playLayer(page, locale, "Screens board");
  await expect(layer).toBeFocused();
  await keys();
  await expect(layer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(layer).toHaveCount(0);
  await unchanged();

  // Closed, the keys work again (Cmd/Ctrl+D duplicates the widget).
  await widgets.first().focus();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(widgets).toHaveCount(2);
});

// Task 13: the Choose image flyout is a layer too.
test("Ctrl/Cmd+S does nothing behind the Choose image flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Flyout board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/dashboards/"))
      puts.push(request.url());
  });
  // Something to save: the slide's name.
  await studioInspector(page)
    .getByRole("textbox", { name: studio.slideTab.name, exact: true })
    .fill("Hall");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await imageField(page, studio.slideTab.background)
    .getByRole("button", { name: studio.images.change, exact: true })
    .click();
  const flyout = chooseImageFlyout(page, locale);
  await expect(flyout).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  // Closed, the same key saves: one PUT, so the first sent none (a save
  // behind the flyout would have left nothing to save now).
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await saved).status()).toBe(200);
  expect(puts).toHaveLength(1);
});

// Task 17 (#848): the goal flyout, opened from a gauge's New goal, is the
// Goals page's flyout, a layer of the package's stack: Ctrl/Cmd+S rests
// behind it (the old goal dialog let it through).
test("Ctrl/Cmd+S does nothing behind the goal flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Gauge board",
        slides: [
          {
            widgets: [{ type: "gauge", x: 0, y: 0, w: 4, h: 3, goalId: null }],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/dashboards/"))
      puts.push(request.url());
  });
  // Something to save: the slide's name.
  await studioInspector(page)
    .getByRole("textbox", { name: studio.slideTab.name, exact: true })
    .fill("Hall");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await canvasGroup(page, locale).getByRole("button").click();
  await goalButton(page, locale, "newGoal").click();
  const flyout = goalFlyout(
    page,
    (de ? goalsDe : goalsEn).goals.flyout.newTitle,
  );
  await expect(flyout).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  // Closed (nothing typed: at once), the same key saves: one PUT, so the
  // first sent none.
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await saved).status()).toBe(200);
  expect(puts).toHaveLength(1);
});
