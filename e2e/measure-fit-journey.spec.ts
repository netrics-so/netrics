import { expect, test, type Page } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";
import { createModel } from "./support/api.ts";
import { labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import {
  canvasGroup,
  chooseMeasureView,
  inspectorFields,
  measureGrouping,
  measureSource,
  measureViewControl,
  openInspectorTab,
  openStudio,
  widgetTypeField,
} from "./support/studio.ts";

/** A published model of installs by app and store: 20 apps in two stores. */
async function installsModel(page: Page, workspaceId: string): Promise<string> {
  const apps = Array.from({ length: 20 }, (_, n) => `App ${n + 1}`);
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Installs",
    key: "installs",
    keyFields: ["app", "store"],
    fields: [
      { id: "app", name: "App", type: "string", nullable: false },
      { id: "store", name: "Store", type: "string", nullable: false },
      { id: "installs", name: "Installs", type: "integer", nullable: false },
    ],
    rows: apps.flatMap((app, n) => [
      { app, store: "App Store", installs: 1000 - n * 10 },
      { app, store: "Google Play", installs: 900 - n * 10 },
    ]),
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      { id: "app", name: "App", datasetId, fieldId: "app" },
      { id: "store", name: "Store", datasetId, fieldId: "store" },
    ],
    measures: [
      {
        id: "installs",
        name: "Installs over the reporting period",
        kind: "aggregate",
        datasetId,
        aggregate: {
          id: "installs",
          name: "Installs",
          op: "sum",
          fieldId: "installs",
        },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Installs",
    definition,
  });
  const published = await page.request.post(
    `/v1/workspaces/${workspaceId}/data/models/${modelId}/publish`,
    { headers: { origin: ORIGIN }, data: { version: 1 } },
  );
  expect(published.status(), await published.text()).toBe(200);
  return modelId;
}

/**
 * Measure tables fit their tiles (#768): on a TV screen and a portrait
 * one, every table shows the rows that fit above its footer lines, none of
 * them cut, "Showing N of M" counts the rows on screen, and the room left
 * under the footer is less than one more row (the fit is not wasteful).
 */
test("measure tables show the rows that fit their tiles, and no fewer", async ({
  browser,
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await installsModel(page, workspaceId);
  const table = (
    x: number,
    y: number,
    w: number,
    h: number,
    labels?: Record<string, string>,
  ) => ({
    type: "measure",
    x,
    y,
    w,
    h,
    title: "Installs by app and store",
    binding: {
      modelId,
      measureIds: ["installs"],
      groupBy: ["app", "store"],
      exclusions: [],
    },
    options: {
      view: "table",
      limit: 20,
      order: { measureId: "installs", direction: "desc" },
      ...(labels ? { labels } : {}),
    },
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Installs",
        slides: [
          {
            widgets: [
              table(0, 0, 4, 4, { installs: "Installs" }),
              table(4, 0, 4, 4),
              table(8, 0, 4, 4, { installs: "Installs" }),
              table(0, 4, 12, 4, { installs: "Installs" }),
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const state = await page.context().storageState();
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1080, height: 1920 },
  ]) {
    const context = await browser.newContext({ storageState: state, viewport });
    const tv = await context.newPage();
    await tv.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
    await expect(tv.locator(".sw-measure-table").first()).toBeVisible();
    await expect(tv.locator(".sw-measure tbody tr").first()).toBeVisible();
    // Measured once the screen's fonts are in, as viewers see it.
    const tables = await tv.evaluate(async () => {
      await document.fonts.ready;
      return [...document.querySelectorAll<HTMLElement>(".sw-measure")]
        .filter((el) => el.getBoundingClientRect().height > 0)
        .map((el) => {
          const box = el.getBoundingClientRect();
          const bottom =
            box.bottom - parseFloat(getComputedStyle(el).paddingBottom);
          const scroll = el.querySelector<HTMLElement>(
            ".sw-measure-table-scroll",
          )!;
          const rows = [...el.querySelectorAll("tbody tr")].map((tr) =>
            tr.getBoundingClientRect(),
          );
          const lines = [...el.children].filter(
            (child) => child.tagName === "P",
          );
          const last = [...el.children].at(-1)!.getBoundingClientRect().bottom;
          const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
          return {
            rows: rows.length,
            clipped: rows.filter(
              (row) => row.bottom > scroll.getBoundingClientRect().bottom + 0.5,
            ).length,
            cut: lines.filter(
              (line) => line.getBoundingClientRect().bottom > bottom + 0.5,
            ).length,
            line:
              lines
                .map((line) => line.textContent ?? "")
                .find((text) => /(of|von) 40\b/.test(text)) ?? "",
            leftover: bottom - last,
            rowHeight: Math.min(...rows.map((row) => row.height)),
            gap,
          };
        });
    });
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      const where = `${viewport.width}×${viewport.height} ${JSON.stringify(table)}`;
      expect(table.rows, where).toBeGreaterThan(0);
      expect(table.clipped, where).toBe(0);
      expect(table.cut, where).toBe(0);
      expect(table.line, where).toMatch(
        new RegExp(`\\b${table.rows} (of|von) 40\\b`),
      );
      // Not wasteful: one more row would not have fit. The fit keeps one
      // pixel of rounding room per line of a row and of the heads (a
      // 1080-line screen has one pixel per unit): the explicit tolerance.
      expect(table.leftover, where).toBeLessThan(
        table.rowHeight + table.rows + 2,
      );
    }
    await context.close();
  }
});

/**
 * Column heads keep their words whole (#780): in a third of a 16:9 screen
 * at font scale 1.3, "Downloads" is wider than an even share of the table.
 * Its column takes the room the word needs, the fit counts the rows with
 * those widths (none cut), and the screen's font is never swapped in over
 * a wider fallback.
 */
test("a column head does not break inside a word at font scale 1.3", async ({
  browser,
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await installsModel(page, workspaceId);
  const theme = await page.request.post(
    `/v1/workspaces/${workspaceId}/themes`,
    {
      headers: { origin: ORIGIN },
      data: { name: "Large", base: "netrics_dark" },
    },
  );
  expect(theme.status(), await theme.text()).toBe(200);
  const made = (
    (await theme.json()) as {
      theme: { id: string; version: number; tokens: Record<string, unknown> };
    }
  ).theme;
  const scaled = await page.request.put(
    `/v1/workspaces/${workspaceId}/themes/${made.id}`,
    {
      headers: { origin: ORIGIN },
      data: {
        version: made.version,
        name: "Large",
        tokens: { ...made.tokens, fontScale: 1.3 },
      },
    },
  );
  expect(scaled.status(), await scaled.text()).toBe(200);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Downloads",
        settings: { themeId: made.id },
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 4,
                h: 8,
                title: "Downloads by app and store",
                binding: {
                  modelId,
                  measureIds: ["installs"],
                  groupBy: ["app", "store"],
                  exclusions: [],
                },
                options: {
                  view: "table",
                  limit: 20,
                  labels: { installs: "Downloads" },
                },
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
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 1920, height: 1080 },
  });
  const tv = await context.newPage();
  await tv.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
  await expect(tv.locator(".sw-measure tbody tr").first()).toBeVisible();
  const table = await tv.evaluate(async () => {
    await document.fonts.ready;
    const widget = document.querySelector<HTMLElement>(".sw-measure")!;
    const heads = [...widget.querySelectorAll("th")].map((th) => {
      const range = document.createRange();
      range.selectNodeContents(th);
      return {
        text: th.textContent ?? "",
        // One box per line the head's text is drawn on.
        lines: new Set(
          [...range.getClientRects()].map((rect) => Math.round(rect.top)),
        ).size,
        width: th.getBoundingClientRect().width,
        fits: th.scrollWidth <= th.clientWidth,
      };
    });
    const scroll = widget.querySelector<HTMLElement>(
      ".sw-measure-table-scroll",
    )!;
    const bottom =
      widget.getBoundingClientRect().bottom -
      parseFloat(getComputedStyle(widget).paddingBottom);
    return {
      heads,
      scale: getComputedStyle(widget).getPropertyValue("--measure-scale"),
      clipped: [...widget.querySelectorAll("tbody tr")].filter(
        (row) =>
          row.getBoundingClientRect().bottom >
          scroll.getBoundingClientRect().bottom + 0.5,
      ).length,
      cut: [...widget.children].filter(
        (child) =>
          child.tagName === "P" &&
          child.getBoundingClientRect().bottom > bottom + 0.5,
      ).length,
      // The screen's faces hide text while they load (font-display).
      displays: [...document.fonts]
        .filter((face) => /plex/i.test(face.family))
        .map((face) => face.display),
    };
  });
  const where = JSON.stringify(table);
  expect(table.scale.trim(), where).toBe("1.3");
  expect(table.heads.map((head) => head.text)).toEqual([
    "App",
    "Store",
    "Downloads",
  ]);
  // Every head is one word: one line each, and the widest got more room.
  for (const head of table.heads) {
    expect(head.lines, where).toBe(1);
    expect(head.fits, where).toBe(true);
  }
  expect(table.heads[2]!.width, where).toBeGreaterThan(
    table.heads[0]!.width + 1,
  );
  expect(table.heads[0]!.width, where).toBeCloseTo(table.heads[1]!.width, 0);
  expect(table.clipped, where).toBe(0);
  expect(table.cut, where).toBe(0);
  expect(table.displays.length, where).toBeGreaterThan(0);
  expect(new Set(table.displays), where).toEqual(new Set(["block"]));
  await context.close();
});

/**
 * A value view's grouping in Studio (#788): the total with a line per
 * group (#784) shows what it is split by, and a switch to another view
 * and back keeps it.
 */
test("a value view shows its grouping in Studio and keeps it across views", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale).dashboard;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await installsModel(page, workspaceId);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Installs",
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 4,
                h: 4,
                title: "Installs",
                binding: {
                  modelId,
                  measureIds: ["installs"],
                  groupBy: ["store"],
                  exclusions: [],
                },
                options: { view: "value", limit: 2 },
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
  const canvas = page.locator(".sw-measure").first();
  await expect(canvas.locator(".sw-measure-split li")).toHaveCount(2);
  await canvasGroup(page, locale).getByRole("button").first().click();
  const split = measureGrouping(page, t.splitBy);
  const group = measureGrouping(page, t.groupBy);
  const limit = inspectorFields(page).getByRole("spinbutton", {
    name: t.limit,
    exact: true,
  });
  await expect(split.getByRole("checkbox", { name: "Store" })).toBeChecked();
  await expect(split.getByRole("checkbox", { name: "App" })).not.toBeChecked();
  await expect(split.getByText(t.splitByHelp)).toBeVisible();
  await expect(limit).toHaveValue("2");
  await openInspectorTab(page, locale, "style");
  await expect(
    measureViewControl(page, locale).getByRole("radio", {
      name: (locale === "de" ? studioDe : studioEn).studio.fields.measure.views
        .value,
      exact: true,
    }),
  ).toBeChecked();

  // To a table and to a chart (Style tab): the same grouping (Data tab).
  await chooseMeasureView(page, locale, "table");
  await expect(canvas.locator("tbody tr")).toHaveCount(2);
  await openInspectorTab(page, locale, "data");
  await expect(group.getByRole("checkbox", { name: "Store" })).toBeChecked();
  await chooseMeasureView(page, locale, "bar");
  await openInspectorTab(page, locale, "data");
  await expect(group.getByRole("radio", { name: "Store" })).toBeChecked();
  // And back: the total with its two lines again.
  await chooseMeasureView(page, locale, "value");
  await expect(canvas.locator(".sw-measure-split li")).toHaveCount(2);
  await expect(canvas.locator(".sw-measure-total")).toBeVisible();
  await openInspectorTab(page, locale, "data");
  await expect(split.getByRole("checkbox", { name: "Store" })).toBeChecked();
  await expect(limit).toHaveValue("2");

  // The split is a choice: none is a single value, without rows to limit.
  await split.getByRole("checkbox", { name: "Store" }).uncheck();
  await expect(canvas.locator(".sw-measure-split")).toHaveCount(0);
  await expect(canvas.locator(".sw-measure-value")).toBeVisible();
  await expect(limit).toHaveCount(0);
  await split.getByRole("checkbox", { name: "Store" }).check();
  await expect(canvas.locator(".sw-measure-split li")).toHaveCount(2);
});

/**
 * The Data tab by keyboard alone (web UI redesign, stage 5, Task 15): from
 * Type, Tab reaches the Source; the Source switches the widget from its
 * model to a table and back with arrows and Enter, and the focus stays on
 * it each time (the Source stays in place while the fields below change);
 * a Select (the value's Field) changes by keys and keeps the focus.
 */
test("the measure Data tab works by keyboard alone", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale).dashboard;
  const fieldsT = (locale === "de" ? studioDe : studioEn).studio.fields.measure;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await installsModel(page, workspaceId);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Installs",
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 4,
                h: 4,
                title: "Installs",
                binding: {
                  modelId,
                  measureIds: ["installs"],
                  groupBy: [],
                  exclusions: [],
                },
                options: { view: "value", limit: 20 },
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
  const widget = canvasGroup(page, locale).getByRole("button").first();
  await widget.focus();
  await page.keyboard.press("Enter");
  const type = widgetTypeField(page, locale);
  await expect(type).toBeVisible();
  const source = measureSource(page, locale);
  const field = inspectorFields(page).getByRole("combobox", {
    name: t.table.field,
    exact: true,
  });
  const measures = inspectorFields(page).getByRole("combobox", {
    name: fieldsT.measures,
    exact: true,
  });
  await type.focus();
  await page.keyboard.press("Tab");
  await expect(source).toBeFocused();
  await expect(measures).toBeVisible();

  /** Opens the Source and moves the highlight onto `option` by arrows. */
  const chooseByKeys = async (option: RegExp) => {
    await page.keyboard.press("Enter");
    const search = page.getByRole("combobox", {
      name: fieldsT.sourceSearch,
      exact: true,
    });
    await expect(search).toBeFocused();
    const wanted = page.getByRole("option", { name: option });
    const id = await wanted.getAttribute("id");
    for (let step = 0; step < 6; step++) {
      if ((await search.getAttribute("aria-activedescendant")) === id) break;
      await page.keyboard.press("ArrowDown");
    }
    await expect(search).toHaveAttribute("aria-activedescendant", id!);
    await page.keyboard.press("Enter");
  };

  // Model → table: the table's fields show, the focus stays on Source.
  await chooseByKeys(new RegExp(fieldsT.manual));
  await expect(field).toBeVisible();
  await expect(source).toBeFocused();

  // Tab to the value's Field: its link first, then the Select.
  await page.keyboard.press("Tab");
  await expect(
    inspectorFields(page).getByRole("link", { name: t.table.editData }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field).toBeFocused();
  await expect(field).toHaveText("Installs");
  // Forced from here on: every animation frame comes late, as on a busy
  // machine, where the list once took the focus after Home was pressed
  // and the key was lost.
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      frame((time) => setTimeout(() => callback(time), 200));
  });
  await page.keyboard.press("Enter");
  const rows = page.getByRole("option", { name: t.table.rows, exact: true });
  await expect(rows).toBeVisible();
  // The list takes keys once the focus is in it (a press before that is
  // lost on a busy machine).
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.closest('[role="listbox"]') != null,
      ),
    )
    .toBe(true);
  await page.keyboard.press("Home");
  await expect(rows).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await expect(field).toHaveText(t.table.rows);
  await expect(field).toBeFocused();

  // Back to the model: the Source is two steps back, and keeps the focus.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(source).toBeFocused();
  await chooseByKeys(/^Installs$/);
  await expect(measures).toBeVisible();
  await expect(source).toBeFocused();
});
