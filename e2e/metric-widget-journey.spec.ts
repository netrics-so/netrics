import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  compareSide,
  inspectorFields,
  metricField,
  openStudio,
  saveAsMeasure,
  stateText,
  widgetTypeField,
} from "./support/studio.ts";

/*
 * The metric family's and a compare widget's fields (web UI redesign,
 * stage 5, Task 14), in the Studio on the package: the Data tab of a
 * metric widget walked by keyboard alone, and a compare widget's two
 * sides with "Save as measure" up to what it would create.
 */

const DAY = 86_400_000;

const studio = (locale: Locale) =>
  (locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/**
 * A workspace with a demo source whose visitors and signups have data
 * for the last week, and a dashboard with `widget` on its one slide.
 */
async function seed(
  page: Page,
  locale: Locale,
  widget: (demo: string) => Record<string, unknown>,
): Promise<{ workspaceId: string; dashboardId: string }> {
  const { workspaceId } = await startWorkspace(page, locale);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  let demo: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'demo', 'Demo sites', false)
      returning id`;
    demo = row!.id;
    await sql`
      insert into connection_state (connection_id, workspace_id,
        backfilled_datasets, last_success_at, poll_interval_seconds,
        next_due_at)
      values (${demo}, ${workspaceId}, '{}'::jsonb, now(), 31536000,
        now() + interval '10 years')`;
    const today = Math.floor(Date.now() / DAY) * DAY;
    for (let offset = 0; offset <= 7; offset += 1)
      for (const [key, value] of [
        ["demo.visitors", 1200],
        ["demo.signups", 30],
      ] as const)
        await sql`
          insert into observations
            (workspace_id, connection_id, metric_definition_id, dimensions,
             source_timestamp, value)
          select ${workspaceId}, ${demo}, m.id,
            ${sql.json({ resource: "site-1" })},
            ${new Date(today - offset * DAY)}, ${value}
          from metric_definitions m
          where m.connector_id = 'demo' and m.key = ${key}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Traffic",
        slides: [
          {
            widgets: [{ x: 0, y: 0, w: 4, h: 3, ...widget(demo) }],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  return { workspaceId, dashboardId };
}

/** Selects the slide's one widget from the keyboard. */
async function selectWidget(page: Page, locale: Locale) {
  const widget = canvasGroup(page, locale).getByRole("button").first();
  await widget.focus();
  await page.keyboard.press("Enter");
  await expect(widgetTypeField(page, locale)).toBeVisible();
}

/**
 * The Data tab by keyboard alone: from Type, Tab reaches Source, Metric,
 * Aggregation and Period in that order; a Select opens with Enter,
 * changes with the arrows and Enter, keeps the focus and makes the draft
 * unsaved; Shift+Tab goes back.
 */
test("a metric widget's Data tab works by keyboard alone", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = studio(locale);
  const { workspaceId, dashboardId } = await seed(page, locale, (demo) => ({
    type: "metric",
    title: "Visitors",
    connectionId: demo,
    metricKey: "demo.visitors",
    aggregation: "avg",
    period: "last_7_days",
    options: {},
  }));
  await openStudio(page, workspaceId, dashboardId);
  await selectWidget(page, locale);
  const source = metricField(page, locale, "source");
  const metric = metricField(page, locale, "metric");
  const aggregation = metricField(page, locale, "aggregation");
  const period = metricField(page, locale, "period");
  await expect(source).toContainText("Demo sites");

  await widgetTypeField(page, locale).focus();
  await page.keyboard.press("Tab");
  await expect(source).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(metric).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(aggregation).toBeFocused();
  const first = await aggregation.textContent();

  // The aggregation by keys: the next one, chosen with Enter.
  await page.keyboard.press("Enter");
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(list).toBeHidden();
  await expect(aggregation).toBeFocused();
  await expect(aggregation).not.toHaveText(first ?? "");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // On to the period, and back.
  await page.keyboard.press("Tab");
  await expect(period).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(aggregation).toBeFocused();

  // The Style tab's switches answer Space.
  const style = page
    .getByTestId("studio-inspector")
    .getByRole("tab", { name: new RegExp(`^${t.inspector.style}`) });
  await style.focus();
  await page.keyboard.press("Enter");
  const sparkline = inspectorFields(page).getByRole("switch", {
    name: t.fields.metric.sparkline,
    exact: true,
  });
  const before = await sparkline.getAttribute("aria-checked");
  await sparkline.focus();
  await page.keyboard.press("Space");
  await expect(sparkline).not.toHaveAttribute("aria-checked", before ?? "");
});

/**
 * A compare widget: its sides as two sections, Show as, and "Save as
 * measure" up to its preview (what would be created), which creates
 * nothing until asked.
 */
test("a compare widget's sides, Show as, and Save as measure to its preview", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = studio(locale);
  const { workspaceId, dashboardId } = await seed(page, locale, (demo) => ({
    type: "compare",
    title: "Conversion",
    connectionId: demo,
    metricKey: "demo.signups",
    aggregation: "sum",
    period: "last_7_days",
    denominator: {
      connectionId: demo,
      metricKey: "demo.visitors",
      aggregation: "avg",
    },
    options: { format: "percent", ratioLabel: "conversion" },
  }));
  await openStudio(page, workspaceId, dashboardId);
  await selectWidget(page, locale);
  const top = compareSide(page, locale, "top");
  const bottom = compareSide(page, locale, "bottom");
  await expect(
    top.getByRole("combobox", { name: t.fields.metric.metric, exact: true }),
  ).toContainText(/signups|Registrierungen/i);
  await expect(
    bottom.getByRole("combobox", { name: t.fields.metric.metric, exact: true }),
  ).toContainText(/visitors|Besucher/i);
  // The period is the top's, for both.
  await expect(
    bottom.getByRole("combobox", { name: t.fields.metric.period }),
  ).toHaveCount(0);

  const showAs = inspectorFields(page).getByRole("radiogroup", {
    name: t.fields.compare.showAs,
    exact: true,
  });
  const ratio = showAs.getByRole("radio", {
    name: t.fields.compare.ratio,
    exact: true,
  });
  await expect(ratio).not.toBeChecked();
  await ratio.click();
  await expect(ratio).toBeChecked();
  await expect(
    inspectorFields(page).getByRole("textbox", {
      name: t.fields.compare.ratioLabel,
      exact: true,
    }),
  ).toHaveValue("conversion");

  const section = saveAsMeasure(page, locale);
  await section
    .getByRole("button", { name: t.compareMeasure.preview, exact: true })
    .click();
  await expect(
    section.getByRole("button", { name: t.compareMeasure.create, exact: true }),
  ).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(3);
  // Back returns to the name; nothing was created.
  await section
    .getByRole("button", { name: t.compareMeasure.back, exact: true })
    .click();
  await expect(
    section.getByRole("textbox", {
      name: t.compareMeasure.nameLabel,
      exact: true,
    }),
  ).toBeVisible();
});

/**
 * The filter rows by keyboard alone (Task 14, fix round 1, review I1): Add
 * filter puts the focus on the new row's dimension; changing it keeps the
 * row and the focus; a value is chosen from the list; Remove gives the
 * focus to "Add filter" when no row is left. Impressions of an ads source
 * by campaign and country.
 */
test("a metric's filter rows work by keyboard and keep the focus", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = studio(locale).fields.metric;
  const { workspaceId } = await startWorkspace(page, locale);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  let ads: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'apple-ads', 'Search ads', false)
      returning id`;
    ads = row!.id;
    await sql`
      insert into connection_state (connection_id, workspace_id,
        backfilled_datasets, last_success_at, poll_interval_seconds,
        next_due_at)
      values (${ads}, ${workspaceId}, '{}'::jsonb, now(), 31536000,
        now() + interval '10 years')`;
    const today = Math.floor(Date.now() / DAY) * DAY;
    for (const [country, value] of [
      ["DE", 900],
      ["FR", 400],
    ] as const)
      await sql`
        insert into observations
          (workspace_id, connection_id, metric_definition_id, dimensions,
           source_timestamp, value)
        select ${workspaceId}, ${ads}, m.id,
          ${sql.json({ resource: "app-1", campaign: "c-1", country })},
          ${new Date(today)}, ${value}
        from metric_definitions m
        where m.connector_id = 'apple-ads'
          and m.key = 'apple_ads.impressions'`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Ads",
        slides: [
          {
            widgets: [
              {
                type: "metric",
                x: 0,
                y: 0,
                w: 4,
                h: 3,
                title: "Impressions",
                connectionId: ads,
                metricKey: "apple_ads.impressions",
                aggregation: "sum",
                period: "last_7_days",
                options: {},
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
  await selectWidget(page, locale);
  const filters = inspectorFields(page).getByRole("group", {
    name: t.filters,
    exact: true,
  });
  const add = filters.getByRole("button", { name: t.addFilter, exact: true });
  const dimension = filters.getByRole("combobox", {
    name: formatMessage(locale, t.filterDimension, { number: 1 }),
    exact: true,
  });
  const value = filters.getByRole("combobox", {
    name: formatMessage(locale, t.filterValue, { number: 1 }),
    exact: true,
  });

  // Add: the focus is on the new row's dimension.
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(dimension).toBeFocused();
  const first = (await dimension.textContent()) ?? "";

  // Another dimension by keys: the row stays, and so does the focus.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dimension).not.toHaveText(first);
  await expect(dimension).toBeFocused();

  // Back to the first dimension (Campaign or Country), then a value.
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(dimension).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(value).toBeFocused();
  await page.keyboard.press("Enter");
  const option = page.getByRole("option").first();
  await expect(option).toBeVisible();
  const chosen = ((await option.textContent()) ?? "").trim();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(value).toContainText(chosen);
  // The list closes and gives the focus back to the value.
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(value).toBeFocused();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Remove: no row is left, the focus is on Add filter.
  await page.keyboard.press("Tab");
  const remove = filters.getByRole("button", {
    name: formatMessage(locale, t.removeFilter, { number: 1 }),
    exact: true,
  });
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dimension).toHaveCount(0);
  await expect(add).toBeFocused();
});
