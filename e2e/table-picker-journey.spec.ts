import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { screenDe } from "../apps/web/src/messages/screen/de.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

const catalogs = (locale: Locale) => {
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn)
    .studio as (typeof studioEn)["studio"];
  return {
    data: labels(locale).dashboard,
    addType: studio.addMenu.addType,
    title: studio.widgetPanel.title,
    done: ((de ? commonDe : commonEn).common as (typeof commonEn)["common"])
      .done,
    save: ((de ? commonDe : commonEn).common as (typeof commonEn)["common"])
      .save,
    kiosk: ((de ? screenDe : screenEn).screen as (typeof screenEn)["screen"])
      .kiosk,
    approval: (
      (de ? workspaceDe : workspaceEn)
        .deviceApproval as (typeof workspaceEn)["deviceApproval"]
    ).connect,
  };
};

/** "Add {type, select, … measure {measure} …}" for the measure type. */
const addMeasureLabel = (message: string) =>
  message
    .replace(
      /\{type, select,.*\}\}/,
      (select) => /measure \{([^}]*)\}/.exec(select)![1]!,
    )
    .trim();

async function send(page: Page, method: string, path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

/**
 * The Studio's table picker end to end (#947, ADR 0032): with no published
 * model, a measure widget binds a manual table directly (the sum of its
 * number column), a chart groups the same table by its date column per
 * month, and a third widget pins version 1 of a preparation that a later
 * version narrows. Each shows its values in the Studio's preview, after
 * saving on the dashboard, and on a paired screen.
 *
 * Pairing is limited per IP (PAIRING_RATE_LIMIT, shared by every journey):
 * this journey removes its pairing row once the screen is paired.
 */
test("widgets bind tables directly in the Studio", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = catalogs(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Orders",
    key: "orders",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "number", nullable: false },
      { id: "ordered_on", name: "Ordered on", type: "date", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [
      { id: "o1", amount: 10.5, ordered_on: "2026-10-03", team: "red" },
      { id: "o2", amount: 20, ordered_on: "2026-11-02", team: "blue" },
      { id: "o3", amount: 30, ordered_on: "2026-11-05", team: "green" },
      { id: "o4", amount: 40, ordered_on: "2026-11-15", team: "red" },
    ],
  });
  // Another table a shared filter maps, that no widget reads.
  const targetsId = await seedReferenceTable(page, workspaceId, {
    name: "Targets",
    key: "targets",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [{ id: "t1", team: "red" }],
  });
  // A preparation whose version 1 outputs an amount, and whose version 2
  // keeps the red team alone with that amount as a total instead.
  const graph = (only?: string) => ({
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId },
      ...(only
        ? [
            {
              id: "only",
              type: "filter",
              input: "source",
              expression: {
                kind: "call",
                fn: "eq",
                args: [
                  { kind: "field", fieldId: "team" },
                  { kind: "literal", type: "string", value: only },
                ],
              },
            },
            {
              id: "totals",
              type: "calculate",
              input: "only",
              fieldId: "total",
              name: "Total",
              expression: { kind: "field", fieldId: "amount" },
            },
          ]
        : []),
      {
        id: "kept",
        type: "select",
        input: only ? "totals" : "source",
        fields: ["id", "team", only ? "total" : "amount"],
      },
    ],
    outputs: ["kept"],
  });
  const created = (await send(page, "POST", `${ws}/data/preparations`, {
    name: "Teams",
    graph: graph(),
  })) as { preparation: { id: string; version: number } };
  const preparationId = created.preparation.id;
  await send(page, "POST", `${ws}/data/preparations/${preparationId}/publish`, {
    version: created.preparation.version,
  });
  const edited = (await send(
    page,
    "PUT",
    `${ws}/data/preparations/${preparationId}`,
    {
      name: "Teams",
      version: created.preparation.version,
      graph: graph("red"),
    },
  )) as { preparation: { version: number } };
  await send(page, "POST", `${ws}/data/preparations/${preparationId}/publish`, {
    version: edited.preparation.version,
  });
  const preparedRef = `prepared:${preparationId}:kept`;
  const dashboard = (await send(page, "POST", `${ws}/dashboards`, {
    name: "Orders board",
    settings: {
      dataFilters: [
        {
          id: "team",
          name: "Team",
          type: "string",
          mode: "values",
          mappings: [
            { table: datasetId, fieldId: "team" },
            { table: targetsId, fieldId: "team" },
          ],
          defaultValue: null,
        },
      ],
    },
    slides: [{ widgets: [] }],
  })) as { dashboard: { id: string } };
  const dashboardId = dashboard.dashboard.id;

  // ── Studio: a value of a manual table ─────────────────────────────────
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  const add = page.getByRole("button", {
    name: addMeasureLabel(fill(t.addType, {})),
  });
  const fields = page.locator(".measure-fields");
  const source = fields.getByRole("combobox", {
    name: t.data.table.source,
    exact: true,
  });
  const title = page.getByRole("textbox", { name: t.title, exact: true });
  await add.click();
  // No published model: the widget reads the table, the sum of its number.
  await expect(source).toHaveValue(`table:${datasetId}`);
  await expect(
    fields.getByRole("combobox", { name: t.data.table.field, exact: true }),
  ).toHaveValue("amount");
  await expect(
    fields.getByRole("combobox", {
      name: t.data.table.aggregation,
      exact: true,
    }),
  ).toHaveValue("sum");
  // A text field offers no sum.
  await fields
    .getByRole("combobox", { name: t.data.table.field, exact: true })
    .selectOption("team");
  await expect(
    fields
      .getByRole("combobox", { name: t.data.table.aggregation, exact: true })
      .locator("option"),
  ).toHaveText([
    t.data.table.ops.min,
    t.data.table.ops.max,
    t.data.table.ops.count,
    t.data.table.ops.distinct_count,
  ]);
  await fields
    .getByRole("combobox", { name: t.data.table.field, exact: true })
    .selectOption("amount");
  await fields
    .getByRole("combobox", { name: t.data.table.aggregation, exact: true })
    .selectOption("sum");
  await title.fill("Order total");
  const total = page.locator("article.sw-measure").filter({
    has: page.getByRole("heading", { name: "Order total", exact: true }),
  });
  await expect(total.locator(".sw-measure-value")).toHaveText(/100[.,]5/);

  // ── A bar chart per month of the date column ──────────────────────────
  await add.click();
  await title.fill("Per month");
  await fields
    .getByRole("combobox", { name: t.data.view, exact: true })
    .selectOption("bar");
  await fields.getByRole("radio", { name: "Ordered on", exact: true }).check();
  await fields
    .getByRole("combobox", {
      name: fill(t.data.grain.label, { name: "Ordered on" }),
      exact: true,
    })
    .selectOption("month");
  const perMonth = page.locator("article.sw-measure").filter({
    has: page.getByRole("heading", { name: "Per month", exact: true }),
  });
  await expect(perMonth.locator(".sw-measure-bar")).toHaveCount(2);
  await expect(perMonth.locator(".sw-measure-bar").nth(0)).toContainText(
    /10[.,]5/,
  );
  await expect(perMonth.locator(".sw-measure-bar").nth(1)).toContainText("90");

  // ── A preparation's output, pinned to version 1 ───────────────────────
  await add.click();
  await title.fill("Teams then");
  await source.selectOption(`table:${preparedRef}`);
  // The shared filter maps no field of this table yet (no model proposes
  // one): the widget asks for its field, and the editor maps its team.
  const teamFilter = fields.getByRole("combobox", {
    name: "Team",
    exact: true,
  });
  await expect(teamFilter).toHaveValue("");
  await expect(teamFilter).toHaveAttribute("aria-invalid", "true");
  await teamFilter.selectOption("team");
  const version = fields.getByRole("combobox", {
    name: t.data.table.version,
    exact: true,
  });
  await expect(version).toHaveValue("");
  await expect(version.locator("option")).toHaveCount(3);
  await fields
    .getByRole("combobox", { name: t.data.view, exact: true })
    .selectOption("table");
  // A table starts grouped by the first field; count per team instead.
  const groups = fields.locator(".group-by-choice");
  await groups.getByRole("checkbox", { name: "Team", exact: true }).check();
  await groups.getByRole("checkbox", { name: "ID", exact: true }).uncheck();
  const teams = page.locator("article.sw-measure").filter({
    has: page.getByRole("heading", { name: "Teams then", exact: true }),
  });
  const valueField = fields.getByRole("combobox", {
    name: t.data.table.field,
    exact: true,
  });
  // Following the latest version: red alone, and its fields, whose number
  // is a total the widget sums.
  await expect(valueField).toHaveValue("total");
  await expect(teams.locator("tbody tr")).toHaveCount(1);
  await expect(teams).not.toContainText("blue");
  // Numbers first (#959).
  await expect(valueField.locator("option")).toHaveText([
    t.data.table.rows,
    "Total",
    "ID",
    "Team",
  ]);
  // Pinned to version 1: the fields version 1 has, an amount and no total,
  // which stays listed as missing until the widget counts rows instead.
  await version.selectOption("1");
  await expect(valueField.locator("option")).toHaveText([
    t.data.table.rows,
    fill(t.data.table.missingField, { name: "total" }),
    "Amount",
    "ID",
    "Team",
  ]);
  await valueField.selectOption("");
  await expect(valueField.locator("option")).toHaveText([
    t.data.table.rows,
    "Amount",
    "ID",
    "Team",
  ]);
  // Every team (the widget fits two of them).
  await expect(teams).toContainText("blue");
  await expect(
    groups.getByRole("checkbox", { name: "Amount", exact: true }),
  ).toBeVisible();

  // ── The dashboard's filter: a table no widget reads is unmapped ───────
  await page.getByRole("button", { name: t.done, exact: true }).click();
  const targets = page.getByRole("combobox", { name: "Targets", exact: true });
  await expect(targets).toHaveValue("team");
  await targets.selectOption("");

  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await saved).status()).toBe(200);
  const stored = (await (
    await page.request.get(`${ws}/dashboards/${dashboardId}`)
  ).json()) as {
    dashboard: {
      settings: { dataFilters: { mappings: unknown[] }[] };
      slides: { widgets: { title: string; binding: unknown }[] }[];
    };
  };
  expect(stored.dashboard.settings.dataFilters[0]!.mappings).toEqual([
    { table: datasetId, fieldId: "team" },
    { table: preparedRef, fieldId: "team" },
  ]);
  const bindings = Object.fromEntries(
    stored.dashboard.slides[0]!.widgets.map((widget) => [
      widget.title,
      widget.binding,
    ]),
  );
  expect(bindings["Order total"]).toMatchObject({
    table: { ref: datasetId },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: [],
    fieldTypes: { amount: "number" },
  });
  expect(bindings["Per month"]).toMatchObject({
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: ["ordered_on"],
    groupByGrain: { ordered_on: "month" },
  });
  expect(bindings["Teams then"]).toMatchObject({
    table: { ref: preparedRef, version: 1 },
    values: [{ op: "count" }],
    groupBy: ["team"],
  });

  // ── The saved dashboard ───────────────────────────────────────────────
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  const view = (name: string) =>
    page.locator("article.sw-measure").filter({
      has: page.getByRole("heading", { name, exact: true }),
    });
  await expect(view("Order total").locator(".sw-measure-value")).toHaveText(
    /100[.,]5/,
  );
  await expect(view("Per month").locator(".sw-measure-bar")).toHaveCount(2);
  await expect(view("Teams then")).toContainText("blue");
  await page.screenshot({
    path: testInfo.outputPath(`dashboard-${locale}.png`),
    fullPage: true,
  });

  // ── A paired browser screen plays it ──────────────────────────────────
  const kioskContext = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  try {
    const kiosk = await kioskContext.newPage();
    await kiosk.goto("/kiosk");
    const code = (await kiosk
      .getByLabel(t.kiosk.pairingCode)
      .textContent())!.trim();
    await page.goto(`/devices/approve?code=${encodeURIComponent(code)}`);
    await page.locator("#pairing-dashboard").selectOption(dashboardId);
    await page.locator("#pairing-name").fill("Orders");
    await page.getByRole("button", { name: t.approval }).click();
    await expect(page.getByText("Orders").first()).toBeVisible();
    const screen = (name: string) =>
      kiosk.locator("article.sw-measure").filter({
        has: kiosk.getByRole("heading", { name, exact: true }),
      });
    await expect(screen("Order total").locator(".sw-measure-value")).toHaveText(
      /100[.,]5/,
    );
    await expect(screen("Per month").locator(".sw-measure-bar")).toHaveCount(2);
    await expect(screen("Teams then")).toContainText("blue");
    await kiosk.screenshot({
      path: testInfo.outputPath(`kiosk-${locale}.png`),
    });
  } finally {
    await kioskContext.close();
    // Give back the pairing (PAIRING_RATE_LIMIT is per IP, shared).
    const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
    try {
      await sql`delete from device_pairings
        where workspace_id = ${workspaceId}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }

  // ── Version 3 drops the output; the pinned widget stays editable ──────
  const latest = (await (
    await page.request.get(`${ws}/data/preparations/${preparationId}`)
  ).json()) as { preparation: { version: number; graph: Graph } };
  const without = latest.preparation.graph;
  const renamed = (await send(
    page,
    "PUT",
    `${ws}/data/preparations/${preparationId}`,
    {
      name: "Teams",
      version: latest.preparation.version,
      graph: {
        ...without,
        nodes: without.nodes.map((node) =>
          node.id === "kept" ? { ...node, id: "renamed" } : node,
        ),
        outputs: ["renamed"],
      },
    },
  )) as { preparation: { version: number } };
  await send(page, "POST", `${ws}/data/preparations/${preparationId}/publish`, {
    version: renamed.preparation.version,
  });
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await page.locator('.editor-widget[aria-label*="Teams then"]').click();
  // The output is listed nowhere now, but version 1 has it: its fields.
  await expect(valueField.locator("option")).toHaveText([
    t.data.table.rows,
    "Amount",
    "ID",
    "Team",
  ]);
  await expect(valueField).toHaveValue("");
  // Only versions with the output; following the latest is no option.
  await expect(version).toHaveValue("1");
  await expect(version.locator("option")).toHaveText([
    t.data.table.followLatestUnavailable,
    /^Version 2\b/,
    /^Version 1\b/,
  ]);
  await expect(version.locator("option").first()).toBeDisabled();
  // Its output has no date or timestamp: no line chart to switch to.
  await expect(
    fields
      .getByRole("combobox", { name: t.data.view, exact: true })
      .locator('option[value="line"]'),
  ).toBeDisabled();
  // Still editable: sum version 1's amount.
  await valueField.selectOption("amount");
  await fields
    .getByRole("combobox", { name: t.data.table.aggregation, exact: true })
    .selectOption("sum");
  // The preview reads version 1's output: blue's amount is 20.
  await expect(
    teams.locator("tbody tr").filter({ hasText: "blue" }),
  ).toContainText("20");
});

type Graph = { nodes: { id: string }[]; outputs: string[] } & Record<
  string,
  unknown
>;
