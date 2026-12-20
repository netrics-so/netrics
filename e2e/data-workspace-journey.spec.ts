import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu } from "./fixtures/journey.ts";
import { createModel } from "./support/api.ts";
import { clientRendered } from "./support/client-rendered.ts";
import {
  dataTab,
  dataTable,
  newButton,
  previewTable,
  rowAction,
  rowLink,
  addModelTable,
  backToData,
  applyItem,
  itemFlyout,
  newModelItem,
} from "./support/data-page.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, projectLabels, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

/*
 * Data & measures as one page with URL state (stage 2, Task 24, fix
 * round 1): browser Back from a dirty editor asks; a table opens a
 * read-only preview; deep links land on their own list; switching lists
 * and opening items asks the server nothing; the focus comes back to the
 * row an item was opened from.
 */

type Labels = ReturnType<typeof labels>;

/** A model counting Sales EU's rows (its own copy unless `table`). */
async function seedModel(
  page: Page,
  workspaceId: string,
  name: string,
  table?: string,
) {
  const datasetId =
    table ??
    (await seedReferenceTable(page, workspaceId, {
      ...salesEu,
      key: `${salesEu.key}_${name.toLowerCase().replace(/\W+/g, "_")}`,
      name: `${salesEu.name} ${name}`,
    }));
  return createModel(page, workspaceId, {
    name,
    definition: {
      version: 1,
      datasets: [datasetId],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "orders",
          name: "Orders",
          kind: "aggregate",
          datasetId,
          aggregate: { id: "orders", name: "Orders", op: "count" },
        },
      ],
    },
  });
}

const modelName = (page: Page, t: Labels) =>
  page.getByRole("textbox", { name: t.modelName, exact: true });

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

/**
 * Asks to delete the model `name` (`ask` opens the question) and confirms.
 * While other data is being saved the server holds a model delete off
 * (409 version_conflict after 1 s, MODEL_DELETE_LOCK, #671) and the page
 * says to try again: other journeys save models at the same time, in
 * their own workspaces. Then it tries again, as the notice asks.
 */
async function confirmDelete(
  page: Page,
  t: Labels,
  name: string,
  ask: () => Promise<unknown>,
) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await ask();
    const answer = page.waitForResponse(
      (response) =>
        response.request().method() === "DELETE" &&
        new URL(response.url()).pathname.includes("/data/models/"),
    );
    await page
      .getByRole("alertdialog", {
        name: fill(t.delete.modelTitle, { name }),
      })
      .getByRole("button", { name: t.delete.confirm, exact: true })
      .click();
    const response = await answer;
    // Deleted (204), or held off (409); anything else is a failure.
    expect([204, 409], "the delete's answer").toContain(response.status());
    if (response.status() === 204) return;
    const body = (await response.json()) as { error?: string };
    expect(body.error, "a refused delete is only a busy one").toBe(
      "version_conflict",
    );
    // Told (the notification pill and its live region), the question gone.
    await expect(
      page.getByRole("alert").filter({ hasText: t.delete.busy }),
    ).toHaveCount(1);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  }
  throw new Error(`deleting ${name} was held off three times`);
}

test("browser Back from a dirty editor asks first: Stay keeps the draft, Leave closes it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, `${base}?section=models`);

  // Clean: Back closes without a question.
  await rowLink(page, t, "models", "Revenue").click();
  await expect(modelName(page, t)).toHaveValue("Revenue");
  await page.goBack();
  await expect(page).toHaveURL(`${base}?section=models`);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(dataTable(page, t, "models")).toBeVisible();

  // Dirty: Back asks; Stay keeps the draft and the URL.
  await rowLink(page, t, "models", "Revenue").click();
  await modelName(page, t).fill("Revenue changed");
  await page.goBack();
  const leave = page.getByRole("alertdialog", { name: t.unsaved });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common(locale).stay }).click();
  await expect(leave).toHaveCount(0);
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  await expect(modelName(page, t)).toHaveValue("Revenue changed");

  // Still guarded: Back asks again; Leave closes onto the list.
  await page.goBack();
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common(locale).leave }).click();
  await expect(page).toHaveURL(`${base}?section=models`);
  await expect(dataTable(page, t, "models")).toBeVisible();

  // Forward does not bring the dropped draft back: the saved model.
  await page.goForward();
  await expect(modelName(page, t)).toHaveValue("Revenue");
});

test("a table opens a read-only preview; preparing it is explicit", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const tableId = await seedReferenceTable(page, workspaceId, salesEu);
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, base);

  await previewTable(page, t, salesEu.name);
  await expect(page).toHaveURL(`${base}?table=${encodeURIComponent(tableId)}`);
  const sample = page.getByRole("table", { name: t.sample });
  await expect(sample.getByRole("row")).toHaveCount(salesEu.rows.length + 1);
  // Looking starts no draft.
  await expect(
    page.getByRole("textbox", { name: t.preparationName }),
  ).toHaveCount(0);

  // New preparation from it, then Back to the preview and Back to the list.
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
  await expect(
    page.getByRole("textbox", { name: t.preparationName }),
  ).toBeVisible();
  // Changed, it asks at Back; Leave returns to the preview.
  await page
    .getByRole("textbox", { name: t.preparationName })
    .fill("From the preview");
  await page.goBack();
  const leave = page.getByRole("alertdialog", { name: t.unsaved });
  await leave.getByRole("button", { name: common(locale).leave }).click();
  await expect(sample).toBeVisible();
  await page.getByRole("button", { name: t.list.preview.back }).click();
  await expect(page).toHaveURL(base);
  // The focus is back on the table's row.
  await expect(rowLink(page, t, "datasets", salesEu.name)).toBeFocused();

  // The row menu has the same three ways.
  await rowAction(page, t, "datasets", salesEu.name, t.list.menu.prepare);
  await expect(
    page.getByRole("textbox", { name: t.preparationName }),
  ).toBeVisible();

  // An unknown table: not found in the page, the way back replaces it.
  await page.goto(base);
  await page.goto(`${base}?table=nothing`);
  const states = projectLabels(locale).workspace.routeStates;
  await expect(
    page.getByRole("heading", { level: 2, name: states.notFoundTitle }),
  ).toBeVisible();
  await page.getByRole("link", { name: states.back }).click();
  await expect(page).toHaveURL(base);
  await page.goBack();
  // No dead entry: Back leaves the not-found URL behind.
  await expect(page).not.toHaveURL(/table=nothing/);
});

test("a new preparation or model is not unsaved until something changes: Back asks only then (#1240)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, base);
  const question = page.getByRole("alertdialog", { name: t.unsaved });
  const name = page.getByRole("textbox", { name: t.preparationName });
  const sample = page.getByRole("table", { name: t.sample });

  // Opened from the table's Prepare, its source already set: untouched,
  // Back leaves without a question.
  await previewTable(page, t, salesEu.name);
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
  await expect(name).toBeVisible();
  await expect(
    page.getByRole("list", { name: t.steps }).getByRole("listitem"),
  ).toHaveCount(1);
  await page.goBack();
  await expect(sample).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect(question).toHaveCount(0);

  // One change, and Back asks.
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
  await name.fill("Sales EU, prepared");
  await page.goBack();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: common(locale).stay }).click();
  await expect(name).toHaveValue("Sales EU, prepared");
  // Back to what it was opened with: nothing to lose again.
  await name.fill(t.defaultPreparation);
  await page.goBack();
  // Back lands on the editor's own entry first (the guard's extra entry
  // above it is dead now), and the guard steps on to the preview by
  // itself, one more Back. The editor shows a Sample table too, so
  // `sample` alone passes before that step; the next click would race it
  // (#1290). Wait until the editor is gone, as after the untouched Back
  // above.
  await expect(name).toHaveCount(0);
  await expect(sample).toBeVisible();
  await expect(question).toHaveCount(0);

  // A new model, the same rule.
  await page.getByRole("button", { name: t.list.preview.back }).click();
  await newButton(page, t).click();
  await page.getByRole("menuitem", { name: t.list.newItems.model }).click();
  await expect(modelName(page, t)).toBeVisible();
  await page.goBack();
  await expect(modelName(page, t)).toHaveCount(0);
  await expect(question).toHaveCount(0);
  await newButton(page, t).click();
  await page.getByRole("menuitem", { name: t.list.newItems.model }).click();
  await modelName(page, t).fill("Revenue");
  await page.goBack();
  await expect(question).toBeVisible();
});

test("a wide table scrolls inside its preview, never the page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const columns = Array.from({ length: 14 }, (_, index) => index + 1);
  await seedReferenceTable(page, workspaceId, {
    name: "Wide sample",
    key: "wide_sample",
    fields: [
      { id: "id", name: "Id", type: "string" as const, nullable: false },
      ...columns.map((column) => ({
        id: `c${column}`,
        name: `Column ${column}`,
        type: "string" as const,
        nullable: false,
      })),
    ],
    rows: Array.from({ length: 30 }, (_, row) => ({
      id: `row-${row}`,
      ...Object.fromEntries(
        columns.map((column) => [`c${column}`, `a fairly long value ${row}`]),
      ),
    })),
  });
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 375, height: 700 },
  ]) {
    await page.setViewportSize(viewport);
    await gotoReady(page, `/workspaces/${workspaceId}/data`);
    await previewTable(page, t, "Wide sample");
    const sample = page.getByRole("table", { name: t.sample });
    await expect(sample.getByRole("row")).toHaveCount(31);
    await expectNoHorizontalOverflow(page);
  }
});

test("links from elsewhere open on the item's own list and close onto it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  // As compare-measure.ts and the update review (update/progress-view.tsx) link: no section.
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  await gotoReady(page, `${base}?model=${modelId}`);
  // The editor is the page; its way back names the Models list.
  await expect(backToData(page, t)).toHaveAttribute("href", /section=models$/);
  await backToData(page, t).click();
  await expect(page).toHaveURL(`${base}?section=models`);
  await expect(rowLink(page, t, "models", "Revenue")).toBeFocused();
  // Closing replaced the entry: Back goes to the page before.
  await page.goBack();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/dashboards`);
});

test("switching lists and opening items asks the server nothing", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, base);
  // A slow network: a request for the page again would show.
  const rsc: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const headers = route.request().headers();
    if (
      headers["rsc"] &&
      !headers["next-router-prefetch"] &&
      url.pathname.endsWith("/data")
    ) {
      rsc.push(route.request().url());
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue();
  });
  const quick = { timeout: 700 };
  await dataTab(page, t, "models").click();
  await expect(dataTable(page, t, "models")).toBeVisible(quick);
  await rowLink(page, t, "models", "Revenue").click();
  await expect(modelName(page, t)).toHaveValue("Revenue", quick);
  await page.goBack();
  await expect(dataTable(page, t, "models")).toBeVisible(quick);
  await dataTab(page, t, "datasets").click();
  await previewTable(page, t, `${salesEu.name} Revenue`);
  await page.goBack();
  await expect(dataTable(page, t, "datasets")).toBeVisible(quick);
  await page.waitForTimeout(300);
  expect(rsc).toEqual([]);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("after a delete the focus moves on down the list, never to the page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const table = await seedReferenceTable(page, workspaceId, salesEu);
  for (const name of ["Alpha", "Beta", "Gamma"])
    await seedModel(page, workspaceId, name, table);
  await gotoReady(page, `/workspaces/${workspaceId}/data?section=models`);
  const remove = async (name: string) => {
    await confirmDelete(page, t, name, () =>
      rowAction(page, t, "models", name, t.list.menu.delete),
    );
    await expect(rowLink(page, t, "models", name)).toHaveCount(0);
  };
  // The middle one: the next row.
  await remove("Beta");
  await expect(rowLink(page, t, "models", "Gamma")).toBeFocused();
  // The last one: the previous row.
  await remove("Gamma");
  await expect(rowLink(page, t, "models", "Alpha")).toBeFocused();
  // The only one: the page's New action.
  await remove("Alpha");
  await expect(newButton(page, t)).toBeFocused();

  // From an open editor: back on the list, on the row after it.
  for (const name of ["Delta", "Epsilon"])
    await seedModel(page, workspaceId, name, table);
  await page.reload();
  // A click before the list is hydrated is the browser's own: a new
  // document, with no row it was opened from (support/client-rendered.ts).
  await clientRendered(dataTable(page, t, "models"));
  await rowLink(page, t, "models", "Delta").click();
  // Delete is in the editor's "…" menu.
  await confirmDelete(page, t, "Delta", async () => {
    const more = page
      .locator('[data-slot="page-header"]')
      .getByRole("button", { name: t.modelEditor.more, exact: true });
    await hydrated(more);
    await more.click();
    await page
      .getByRole("menuitem", { name: t.delete.action, exact: true })
      .click();
  });
  await expect(page).toHaveURL(/\?section=models$/);
  await expect(rowLink(page, t, "models", "Epsilon")).toBeFocused();
  // No entry of the deleted item's editor is left behind Back... except
  // the list it was opened from, which is this one.
  await page.goBack();
  await expect(page).not.toHaveURL(/model=/);
});

test("a new model's first save gives it its URL: a reload opens it again", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await gotoReady(page, `/workspaces/${workspaceId}/data?section=models`);
  await newButton(page, t).click();
  await page.getByRole("menuitem", { name: t.list.newItems.model }).click();
  await expect(page).toHaveURL(/\?model=new$/);
  await modelName(page, t).fill("Fresh model");
  await addModelTable(page, t, salesEu.name);
  await newModelItem(page, t, "measure");
  await itemFlyout(page)
    .getByRole("textbox", { name: t.measureName })
    .fill("Orders");
  await applyItem(page, t.addMeasure);
  await page.getByRole("button", { name: t.save, exact: true }).click();
  await expect(page).toHaveURL(
    /\?model=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  );
  // Saved: no question on reload, and it opens again.
  await page.reload();
  await expect(modelName(page, t)).toHaveValue("Fresh model");
});

test("an id of another workspace shows not found and nothing of it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const states = projectLabels(locale).workspace.routeStates;
  const first = await startWorkspace(page, locale);
  const modelId = await seedModel(page, first.workspaceId, "Secret revenue");
  // Another account and workspace on the same page.
  const second = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${second.workspaceId}/data?model=${modelId}`);
  await expect(
    page.getByRole("heading", { level: 2, name: states.notFoundTitle }),
  ).toBeVisible();
  await expect(page.getByText("Secret revenue")).toHaveCount(0);
});

test("a 70-character name is cut, with the whole name as its title; in stacked rows it wraps, read whole without hovering", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const long =
    locale === "de"
      ? "Quartalsumsätze und Rückerstattungen aller europäischen Onlineshops 2026"
      : "Quarterly revenue and refunds across every European storefront in 2026";
  await seedModel(page, workspaceId, long);
  await page.setViewportSize({ width: 1024, height: 800 });
  await gotoReady(page, `/workspaces/${workspaceId}/data?section=models`);
  const table = dataTable(page, t, "models");
  const name = table
    .locator('[data-slot="data-table-name"]')
    .getByText(long, { exact: true });
  // Point once the rows stop moving: support/client-rendered.ts (#1132).
  await clientRendered(table);
  await expect(table).toHaveCSS("display", "grid");
  await name.hover();
  await expect(name).toHaveAttribute("title", long);
  expect(
    await name.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);

  // Stacked rows (#1160): a touch screen cannot hover, so the name wraps
  // onto more lines instead of being cut.
  await page.setViewportSize({ width: 768, height: 800 });
  await expect(table).toHaveCSS("display", "block");
  await expect
    .poll(() =>
      name.evaluate((element) => ({
        cut: element.scrollWidth > element.clientWidth,
        wraps:
          element.getBoundingClientRect().height >
          1.5 * parseFloat(getComputedStyle(element).lineHeight),
      })),
    )
    .toEqual({ cut: false, wraps: true });
});

test("axe and 320 px for the lists and an open editor", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // An open editor is the page: its h1 is the item's name.
  for (const [path, title] of [
    ["?section=preparations", t.title],
    ["?section=models", t.title],
    [`?model=${modelId}`, "Revenue"],
    ["?reference=new", t.referenceEditor.untitled],
  ] as const) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page, base + path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expectNoA11yViolations(page, [], ['[data-testid="content"]']);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
  }
});

test("the reference editor fills the window: no page scroll, its actions reachable", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // The editor is the page (EditorFrame): its panes scroll, the window
  // and the content container never do.
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 375, height: 600 },
  ]) {
    await page.setViewportSize(viewport);
    await gotoReady(page, `/workspaces/${workspaceId}/data?reference=new`);
    await expect(
      page.getByRole("heading", { level: 1, name: t.referenceEditor.untitled }),
    ).toBeVisible();
    const scrollers = await page.evaluate(() => {
      const root = document.scrollingElement!;
      const found: string[] = [];
      if (root.scrollHeight > root.clientHeight + 1) found.push("window");
      if (root.scrollWidth > root.clientWidth + 1) found.push("window-x");
      return found;
    });
    expect(scrollers).toEqual([]);
    for (const action of [
      // The reachable copy of the primary action (the bar's is inert).
      page.getByRole("button", { name: t.saveReference, exact: true }),
      page.getByRole("link", { name: t.back, exact: true }),
    ]) {
      await expect(action).toBeInViewport();
      // Not covered by anything (a bar, a pinned header): it gets the hit.
      expect(
        await action.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          );
          return !!hit && (hit === element || element.contains(hit));
        }),
      ).toBe(true);
    }
  }
});

/** The app router's refresh, as a save or a project switch runs it. */
async function routerRefresh(page: Page) {
  await page.evaluate(() =>
    (
      window as unknown as { next: { router: { refresh: () => void } } }
    ).next.router.refresh(),
  );
}

test("Back pressed twice while the question is open: one question, the draft safe", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, `${base}?section=models`);
  await rowLink(page, t, "models", "Revenue").click();
  await modelName(page, t).fill("Revenue changed");
  await page.evaluate(() => window.history.back());
  const leave = page.getByRole("alertdialog", { name: t.unsaved });
  await expect(leave).toBeVisible();
  // Twice more while it asks (as a user presses it): each only steps off
  // the sentinel the guard put back, onto the page's own URL.
  for (let press = 0; press < 2; press++) {
    // The browser's Back; it lands on the same URL, so no navigation
    // to wait for.
    await page.goBack({ timeout: 1000 }).catch(() => null);
    await page.waitForTimeout(300);
  }
  await expect(leave).toHaveCount(1);
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  await leave.getByRole("button", { name: common(locale).stay }).click();
  await expect(modelName(page, t)).toHaveValue("Revenue changed");
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  // Leave goes exactly one step: onto the list it was opened from.
  await page.evaluate(() => {
    window.history.back();
  });
  await expect(leave).toBeVisible();
  await page.evaluate(() => window.history.back());
  await page.waitForTimeout(300);
  await leave.getByRole("button", { name: common(locale).leave }).click();
  await expect(page).toHaveURL(`${base}?section=models`);
  await expect(dataTable(page, t, "models")).toBeVisible();
});

test("a refresh while an editor is dirty keeps its own Back working", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, `${base}?section=models`);
  await rowLink(page, t, "models", "Revenue").click();
  await modelName(page, t).fill("Revenue changed");
  await routerRefresh(page);
  await page.waitForTimeout(800);
  await expect(modelName(page, t)).toHaveValue("Revenue changed");
  await backToData(page, t).click();
  await page
    .getByRole("alertdialog", { name: t.unsaved })
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(page).toHaveURL(`${base}?section=models`);
  await expect(dataTable(page, t, "models")).toBeVisible();
});

test("tabs are history entries: Back and Forward reach them, the focus follows", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  await gotoReady(page, base);
  // The page, not its loading skeleton (whose tabs are plain links).
  await expect(
    rowLink(page, t, "datasets", `${salesEu.name} Revenue`),
  ).toBeVisible();
  await dataTab(page, t, "models").click();
  await expect(dataTab(page, t, "models")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await dataTab(page, t, "preparations").click();
  await expect(page).toHaveURL(`${base}?section=preparations`);
  await expect(dataTab(page, t, "preparations")).toHaveAttribute(
    "aria-current",
    "page",
  );
  const current = async (section: "datasets" | "preparations" | "models") => {
    await expect(dataTab(page, t, section)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(dataTab(page, t, section)).toBeFocused();
  };
  await page.goBack();
  await expect(page).toHaveURL(`${base}?section=models`);
  await current("models");
  await expect(rowLink(page, t, "models", "Revenue")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(base);
  await current("datasets");
  await expect(dataTable(page, t, "datasets")).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(`${base}?section=models`);
  await current("models");
});

test("a preview reached again by Back after a deep link closes onto the tables", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const tableId = await seedReferenceTable(page, workspaceId, salesEu);
  const base = `/workspaces/${workspaceId}/data`;
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  await gotoReady(page, `${base}?table=${encodeURIComponent(tableId)}`);
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
  await page
    .getByRole("textbox", { name: t.preparationName })
    .fill("From the preview");
  await page.goBack();
  await page
    .getByRole("alertdialog", { name: t.unsaved })
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(page.getByRole("table", { name: t.sample })).toBeVisible();
  await page.getByRole("button", { name: t.list.preview.back }).click();
  await expect(page).toHaveURL(base);
  await expect(dataTable(page, t, "datasets")).toBeVisible();
});

test("a row's menu stays open while the list refreshes", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedModel(page, workspaceId, "Revenue");
  await gotoReady(page, `/workspaces/${workspaceId}/data?section=models`);
  await dataTable(page, t, "models")
    .getByRole("button", { name: fill(t.list.menuLabel, { name: "Revenue" }) })
    .click();
  const open = page.getByRole("menuitem", { name: t.list.menu.open });
  await expect(open).toBeVisible();
  // New lists from the server (a refresh): new row objects, same rows.
  const refreshed = page.waitForResponse(
    (response) =>
      response.request().headers()["rsc"] !== undefined &&
      new URL(response.url()).pathname.endsWith("/data"),
  );
  await routerRefresh(page);
  await refreshed;
  await page.waitForTimeout(500);
  await expect(open).toBeVisible();
  await open.click();
  await expect(modelName(page, t)).toHaveValue("Revenue");
});

test("Back pressed again and again while asking, from a deep link: the draft and the URL stay; Leave lands where it came from", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const dashboards = `/workspaces/${workspaceId}/dashboards`;
  const editor = `/workspaces/${workspaceId}/data?model=${modelId}`;
  await gotoReady(page, dashboards);
  // Into the editor inside the app (another route below it), as a link
  // from elsewhere does.
  await page.evaluate(
    (href) =>
      (
        window as unknown as {
          next: { router: { push: (href: string) => void } };
        }
      ).next.router.push(href),
    editor,
  );
  await expect(modelName(page, t)).toHaveValue("Revenue");
  await modelName(page, t).fill("Revenue changed");
  const leave = page.getByRole("alertdialog", { name: t.unsaved });
  for (const presses of [2, 3]) {
    for (let press = 0; press < presses; press++) {
      await page.goBack({ timeout: 1500 }).catch(() => null);
      await page.waitForTimeout(250);
    }
    await expect(leave).toHaveCount(1);
    await expect(page).toHaveURL(editor);
    await leave.getByRole("button", { name: common(locale).stay }).click();
    await expect(leave).toHaveCount(0);
    await expect(modelName(page, t)).toHaveValue("Revenue changed");
    await expect(page).toHaveURL(editor);
  }
  // Leave: back on Dashboards, once (Back from there leaves Dashboards).
  await page.goBack({ timeout: 1500 }).catch(() => null);
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common(locale).leave }).click();
  await expect(page).toHaveURL(dashboards);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("Leave with nothing below a deep-linked editor closes it onto its list", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  const base = `/workspaces/${workspaceId}/data`;
  // A fresh tab of the same session: the editor is its first page.
  const tab = await page.context().newPage();
  await gotoReady(tab, `${base}?model=${modelId}`);
  expect(
    await tab.evaluate(
      () =>
        (
          window as unknown as {
            navigation: { currentEntry: { index: number } };
          }
        ).navigation.currentEntry.index,
    ),
  ).toBe(0);
  await modelName(tab, t).fill("Revenue changed");
  await tab.goBack({ timeout: 1500 }).catch(() => null);
  const leave = tab.getByRole("alertdialog", { name: t.unsaved });
  await leave.getByRole("button", { name: common(locale).leave }).click();
  // The list in its place: one entry, the draft gone, nothing asks.
  await expect(tab).toHaveURL(`${base}?section=models`);
  await expect(dataTable(tab, t, "models")).toBeVisible();
  expect(
    await tab.evaluate(
      () =>
        (
          window as unknown as {
            navigation: { currentEntry: { index: number } };
          }
        ).navigation.currentEntry.index,
    ),
  ).toBe(0);
  await expect(tab.getByRole("alertdialog")).toHaveCount(0);
  await tab.close();
});
