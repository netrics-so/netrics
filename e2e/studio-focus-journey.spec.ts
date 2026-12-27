import { expect, test, type Page } from "@playwright/test";

import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  canvasWidget,
  canvasWidgets,
  formatTab,
  inspectorToggle,
  noticeUndo,
  openInspectorTab,
  openStudio,
  railSlide,
  saveButton,
  stateText,
  studioInspector,
  studioNotice,
  widgetMenuButton,
  widgetTitleField,
} from "./support/studio.ts";

/**
 * Focus and notices after the Studio's removals and saves (the final
 * review of stage 5, web UI redesign): Delete on the canvas says so with
 * Undo as the inspector's Delete does; Delete widget from the inspector's
 * menu leaves the focus on the canvas (#1460); a refused Alt+ArrowUp does
 * not take the focus later; Cmd/Ctrl+S from a field keeps it there; a
 * problem's link shows a collapsed inspector; the Phone tab's name
 * (#1459).
 */

function words(locale: Locale): typeof studioEn.studio {
  return (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
}

const text = (name: string, x: number) => ({
  type: "text",
  x,
  y: 0,
  w: 4,
  h: 2,
  title: name,
  text: "Hello",
  options: { size: "body", align: "start" },
});

/** A dashboard with two text cards on "Alpha" and an empty "Beta". */
async function openBoard(page: Page, locale: Locale): Promise<string> {
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Focus board",
        slides: [
          { name: "Alpha", widgets: [text("North", 0), text("South", 6)] },
          { name: "Beta", widgets: [] },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  return dashboardId;
}

test("Delete on the canvas says so with Undo; Delete widget from the inspector's menu leaves the focus on the canvas", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = words(locale);
  await openBoard(page, locale);
  const widgets = canvasWidgets(page, locale);
  await expect(widgets).toHaveCount(2);

  // The canvas's Delete key: the same notice with Undo as the inspector's.
  const north = canvasWidget(page, locale, /^North\b/);
  await north.click();
  await expect(north).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(widgets).toHaveCount(1);
  await expect(
    studioNotice(page, studio.inspector.widgetDeleted),
  ).toBeVisible();
  await noticeUndo(page, locale).click();
  await expect(widgets).toHaveCount(2);

  // Delete widget from the head's menu: the focus on the canvas (#1460).
  await canvasWidget(page, locale, /^South\b/).click();
  await widgetMenuButton(page, locale).click();
  await page
    .getByRole("menuitem", { name: studio.inspector.deleteWidget, exact: true })
    .click();
  await expect(widgets).toHaveCount(1);
  await expect(canvasGroup(page, locale)).toBeFocused();
});

test("a refused Alt+ArrowUp on the first slide does not take the focus from the Title typed in later", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await openBoard(page, locale);
  const first = railSlide(page, /^1 \S+ 2: Alpha,/);
  await first.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(railSlide(page, /^1 \S+ 2: Alpha,/)).toHaveCount(1);

  await canvasWidget(page, locale, /^North\b/).click();
  const title = widgetTitleField(page, locale);
  await title.click();
  await title.press("End");
  await page.keyboard.type(" side");
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("North side");
});

test("Cmd/Ctrl+S from the Title: saved, and the Title keeps the focus", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const dashboardId = await openBoard(page, locale);
  await canvasWidget(page, locale, /^North\b/).click();
  const title = widgetTitleField(page, locale);
  await title.click();
  await title.press("End");
  await page.keyboard.type(" side");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await saved).status()).toBe(200);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  await expect(title).toBeFocused();
  // Typing goes on in the field.
  await page.keyboard.type("!");
  await expect(title).toHaveValue("North side!");
});

/**
 * A board with a rows widget on a reference table, for a save the server
 * refuses for its personal fields: the question opens while the editor is
 * still inert, so nothing would give the focus back but the save's own
 * focus step (#1457's Studio half).
 */
async function openRowsBoard(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Players",
    key: "players",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [
      { id: "a", team: "red" },
      { id: "b", team: "blue" },
    ],
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Players board",
        slides: [
          {
            widgets: [
              {
                type: "rows",
                x: 0,
                y: 0,
                w: 6,
                h: 4,
                title: "Players",
                binding: {
                  source: { table: { ref: datasetId } },
                  columns: [{ id: "id" }, { id: "team" }],
                  sort: { columnId: "id", direction: "asc" },
                  limit: 10,
                  exclusions: [],
                },
              },
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const { dashboard } = (await created.json()) as {
    dashboard: {
      id: string;
      slides: Array<{ widgets: Array<{ id: string }> }>;
    };
  };
  await openStudio(page, workspaceId, dashboard.id);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  return {
    dashboardId: dashboard.id,
    widgetId: dashboard.slides[0]!.widgets[0]!.id,
  };
}

test("type in the Title, press Cmd/Ctrl+S, type on: the text continues in the Title", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = words(locale);
  const rows = ((locale === "de" ? dataDe : dataEn).data as typeof dataEn.data)
    .dashboard.rows;
  const { dashboardId, widgetId } = await openRowsBoard(page, locale);
  await canvasWidget(page, locale, /^Players\b/).click();
  const title = widgetTitleField(page, locale);
  await title.click();
  await title.press("End");
  await page.keyboard.type(" list");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  // The server refuses this save once: the widget shows a field it says
  // is personal. The Studio asks, and the question is answered.
  const put = `**/v1/workspaces/*/dashboards/${dashboardId}`;
  await page.route(
    put,
    async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: "rows_personal_field_unconfirmed",
          widgetId,
          personalColumns: ["team"],
          personalFieldIds: ["team"],
        }),
      });
    },
    { times: 1 },
  );
  await page.keyboard.press("ControlOrMeta+s");
  const question = page.getByRole("dialog", { name: rows.personalTitle });
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: rows.personalConfirm, exact: true })
    .click();
  await expect(question).toBeHidden();
  await expect(studioNotice(page, studio.session.confirmedSave)).toBeVisible();
  // The focus is back in the Title, then typing goes on there.
  await expect(title).toBeFocused();
  await page.keyboard.type(" two");
  await expect(title).toHaveValue("Players list two");
});

test("a held field's link from the banner shows the collapsed inspector and focuses the field", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = words(locale);
  await openBoard(page, locale);
  await canvasWidget(page, locale, /^North\b/).click();
  await openInspectorTab(page, locale, "layout");
  const column = studioInspector(page).getByRole("spinbutton", {
    name: new RegExp(`^${studio.inspector.column}`),
  });
  await column.fill("");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await inspectorToggle(page, locale).click();
  await expect(column).toBeHidden();
  await saveButton(page, locale).click();
  const link = page
    .getByRole("alert")
    .getByRole("link", {
      name: fill(studio.session.unfinished, { label: studio.inspector.column }),
    })
    .first();
  await link.click();
  await expect(column).toBeVisible();
  await expect(column).toBeFocused();
});

test("the format tabs' names: Phone's reads without a stray space", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = words(locale);
  await openBoard(page, locale);
  // "Phone, Scroll view": the format's name and its layout, one comma.
  const phone = locale === "de" ? "Smartphone" : "Phone";
  const name = `${phone}, ${studio.stage.layout.scroll}`;
  await expect(formatTab(page, new RegExp(`^${name}$`))).toHaveCount(1);
  await expect(formatTab(page, /^TV 16:9, /)).toHaveCount(1);
});
