import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { customApiDe } from "../apps/web/src/messages/custom-api/de.ts";
import { customApiEn } from "../apps/web/src/messages/custom-api/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { FIXTURE_SECRETS } from "../packages/connectors/src/custom-api/testing/fixture-server.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { openConnectionTab } from "./support/connection-tab.ts";
import {
  expectLongestTimesFit,
  expectSteadyOnHydration,
} from "./support/first-paint.ts";
import { CUSTOM_API_ORIGIN } from "./support/custom-api-origin.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { labels as dataLabels, type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { choose } from "./support/select.ts";
import { bodyRows } from "./support/table.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/** The fixture server's bearer token. */
const TOKEN = FIXTURE_SECRETS.token;

const labels = (locale: Locale) =>
  ((locale === "de" ? customApiDe : customApiEn) as typeof customApiEn)
    .customApi;
const common = (locale: Locale) =>
  ((locale === "de" ? commonDe : commonEn) as typeof commonEn).common;
const detail = (locale: Locale) =>
  ((locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn)
    .connections.detail;
const sources = (locale: Locale) =>
  ((locale === "de" ? sourcesDe : sourcesEn) as typeof sourcesEn).sources;

/** A complete definition without a login, made through the API. */
async function createNoLoginDefinition(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/custom-api/definitions`,
    {
      headers: { origin: ORIGIN },
      data: {
        document: {
          schemaVersion: 2,
          name,
          environments: [
            {
              id: "production",
              name: "Production",
              baseUrl: CUSTOM_API_ORIGIN,
            },
          ],
          auth: { type: "none" },
          streams: [
            {
              key: "stats",
              name: "Stats",
              request: { path: "/builder/stats" },
              pagination: { type: "none" },
              records: "data",
              fields: [
                {
                  id: "date",
                  name: "Date",
                  path: "date",
                  type: "date",
                  nullable: false,
                },
              ],
              keyFields: ["date"],
              mode: "upsert",
            },
          ],
        },
      },
    },
  );
  expect(created.status(), await created.text()).toBe(201);
  return ((await created.json()) as { definition: { id: string } }).definition
    .id;
}

/** The builder's Stepper (plan Task 21). */
const builderStepper = (page: Page, locale: Locale) =>
  page.getByRole("navigation", { name: labels(locale).stepper.label });

/** A done step's link in the builder's Stepper. */
const stepperLink = (
  page: Page,
  locale: Locale,
  step: keyof ReturnType<typeof labels>["steps"],
) =>
  builderStepper(page, locale).getByRole("link", {
    name: labels(locale).steps[step],
  });

/** The step the builder shows: its heading. */
const stepHeading = (
  page: Page,
  locale: Locale,
  step: keyof ReturnType<typeof labels>["steps"],
) =>
  page.getByRole("heading", { name: labels(locale).steps[step], exact: true });

/** The page never holds the token once it was sent. */
async function noToken(page: Page) {
  expect(await page.content()).not.toContain(TOKEN);
}

/**
 * The custom API builder (#807) in the browser, in English and German: a
 * member builds a custom API against the local fixture server, signs in
 * with a bearer token, tests the request, picks the records and fields,
 * tests the cursor paging, and saves it with its first connection. The
 * token never shows on a page or in an answer of the custom API routes.
 */
test("a member builds, tests and connects a custom API", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const s = sources(locale);
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/custom-api/"))
      answers.push(response.text().catch(() => ""));
  });

  const { workspaceId } = await startWorkspace(page, locale);
  // The catalogue is step 1 of Add source.
  await gotoReady(page, `/workspaces/${workspaceId}/connections/new`);
  await page.getByRole("link", { name: s.customApi.buildName }).click();
  await expect(page).toHaveURL(/\/custom-apis\/new/);

  // 1. Basics
  await page.locator("#custom-api-name").fill("Shop API");
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // 2. Login: the draft is created now and kept in the URL.
  await expect(
    page.getByRole("heading", { name: c.steps.login }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?draft=[0-9a-f-]{36}/);
  await page.getByRole("radio", { name: c.login.methods.bearer }).check();
  await page.locator("#custom-api-secret-token").fill(TOKEN);
  await page.getByRole("button", { name: c.login.save }).click();
  await expect(page.getByText(c.login.secretSaved)).toBeVisible();
  await noToken(page);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // 3. Request
  await expect(
    page.getByRole("heading", { name: c.steps.request }),
  ).toBeVisible();
  await page.locator("#custom-api-path").fill("/builder/stats");
  const query = page.locator("fieldset", {
    has: page.locator("legend", { hasText: c.request.query }),
  });
  for (const [index, [name, value]] of [
    ["from", "{{window.start}}"],
    ["to", "{{window.end}}"],
  ].entries()) {
    await query.getByRole("button", { name: c.request.addRow }).click();
    await page
      .getByLabel(`${c.request.query} ${index + 1}: ${c.request.name}`)
      .fill(name!);
    await page
      .getByLabel(`${c.request.query} ${index + 1}: ${c.request.value}`)
      .fill(value!);
  }
  await page.getByRole("button", { name: c.request.send }).click();
  const log = bodyRows(page.getByRole("table", { name: c.log.tableLabel }));
  await expect(log).toHaveCount(1);
  await expect(log.first().getByText("200", { exact: true })).toBeVisible();
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await noToken(page);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // 4. Response: the record list, then the fields.
  await expect(
    page.getByRole("heading", { name: c.steps.response }),
  ).toBeVisible();
  await page.locator('[data-pick="data"]').click();
  await expect(
    page.getByText(
      formatMessage(locale, c.response.recordsAt, { path: "data", count: 3 }),
    ),
  ).toBeVisible();
  for (const path of ["date", "orders", "revenue.amount"])
    await page.getByRole("checkbox", { name: path, exact: true }).check();
  for (const type of [
    c.response.types.date,
    c.response.types.integer,
    c.response.types.decimal,
  ])
    await expect(
      page.getByText(formatMessage(locale, c.response.suggested, { type })),
    ).toBeVisible();
  // Picking a currency field gives the amount its unit (#1024); clearing it
  // takes the unit back, so the definition still saves (review of #1033).
  // Both are in the field's details, opened from its row's menu.
  await page
    .getByRole("checkbox", { name: "revenue.currency", exact: true })
    .check();
  const mapping = page.getByRole("table", {
    name: c.response.mapping.tableLabel,
  });
  await expect(bodyRows(mapping)).toHaveCount(4);
  await bodyRows(mapping)
    .filter({ hasText: "revenue.amount" })
    .getByRole("button", {
      name: formatMessage(locale, c.response.mapping.rowMenu, { name: "" }),
    })
    .click();
  await page.getByRole("menuitem", { name: c.response.mapping.edit }).click();
  const amountUnit = page.getByLabel(
    `revenue.amount: ${c.response.columns.unit}`,
  );
  const amountCurrency = page.getByRole("combobox", {
    name: `revenue.amount: ${c.response.columns.currency}`,
  });
  await choose(amountCurrency, "Revenue currency");
  await expect(amountUnit).toHaveValue("currency");
  await choose(amountCurrency, c.response.noCurrency);
  await expect(amountUnit).toHaveValue("");
  await page.getByRole("button", { name: c.response.updatePreview }).click();
  await expect(
    page.getByRole("heading", {
      name: formatMessage(locale, c.response.preview, { count: 3 }),
    }),
  ).toBeVisible();
  // The preview table: its header row and three rows.
  await expect(
    page
      .getByRole("table", { name: dataLabels(locale).previewRows })
      .getByRole("row"),
  ).toHaveCount(4);
  await noToken(page);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // 5. Paging: a cursor picked in the response.
  await expect(
    page.getByRole("heading", { name: c.steps.paging }),
  ).toBeVisible();
  await page
    .getByRole("radio", { name: c.paging.styles.cursor, exact: true })
    .check();
  await page.locator('[data-pick="meta.next"]').click();
  await page.getByRole("button", { name: c.paging.test }).click();
  await expect(
    page.getByText(
      formatMessage(locale, c.paging.fetched, { pages: 2, records: 6 }),
    ),
  ).toBeVisible();
  await noToken(page);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // 6. Schedule and review, save and connect.
  await expect(
    page.getByRole("heading", { name: c.steps.review }),
  ).toBeVisible();
  await page.locator("#custom-api-refresh").fill("60");
  await page.locator("#custom-api-backfill").fill("30");
  await expect(
    page.getByText(
      formatMessage(locale, c.review.hosts, {
        hosts: new URL(CUSTOM_API_ORIGIN).host,
      }),
      { exact: false },
    ),
  ).toBeVisible();
  await noToken(page);
  await page.getByRole("button", { name: c.review.save }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/[0-9a-f-]{36}$`),
  );
  await expect(
    page.getByRole("heading", { name: "Shop API", exact: false }).first(),
  ).toBeVisible();
  // The connection shows its definition version and its data tables, not
  // observations a custom API never writes (#834).
  await expect(page.locator('[data-slot="page-header"]')).toContainText(
    "Shop API v1",
  );
  // Its data tables are on the Datasets tab (plan Task 14: its streams'
  // table, with a link to Data & measures).
  await openConnectionTab(page, locale, "datasets");
  await expect(
    page.getByRole("table", {
      name: (locale === "de" ? sourcesDe : sourcesEn).sources.connectionPage
        .datasets.tableLabelStreams,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: detail(locale).openData }),
  ).toBeVisible();
  await expect(page.getByText(detail(locale).noObservations)).toHaveCount(0);
  await noToken(page);

  // Editing without the API's credentials: a schedule-only change saves a
  // new version (review #824).
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  // The row's link is its name; the page opens on the Builder tab.
  await page
    .getByRole("table", { name: c.list.tableLabel })
    .getByRole("link", { name: "Shop API" })
    .click();
  await stepperLink(page, locale, "review").click();
  await page.locator("#custom-api-refresh").fill("30");
  await page.getByRole("button", { name: c.review.saveVersion }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/custom-apis$`),
  );
  await expect(
    page.getByRole("table", { name: c.list.tableLabel }).getByRole("cell", {
      name: formatMessage(locale, c.list.version, { version: 2 }),
      exact: true,
    }),
  ).toBeVisible();
  // Back after the save (#1207 N-3): the save only turned clean and
  // navigated, so Back shows the builder's entry below the list once,
  // clean, on the saved version (its schedule as saved), no question.
  await page.goBack();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/custom-apis/[^/?]+`),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Shop API" }),
  ).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await stepperLink(page, locale, "review").click();
  await expect(page.locator("#custom-api-refresh")).toHaveValue("30");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  for (const body of await Promise.all(answers))
    expect(body).not.toContain(TOKEN);
});

/**
 * The Custom APIs list does not move when the page hydrates (#1140): its
 * Updated column says the same words on the server and in the browser,
 * on one line, in a column that holds the longest words, so every row
 * keeps its height and every column its width, wide, narrower and on a
 * phone (support/first-paint.ts, as table-hydration-journey).
 */
test("the Custom APIs list keeps its rows and columns on hydration", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    const created = await page.request.post(base, {
      headers: { origin: ORIGIN },
      data: { document: shopDocument(i === 1) },
    });
    expect(created.status(), await created.text()).toBe(201);
    ids.push(
      ((await created.json()) as { definition: { id: string } }).definition.id,
    );
  }
  // The longest words a recent change gets ("59 minutes ago", "vor 59
  // Minuten"), and a day-old one.
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update custom_api_definitions
      set updated_at = now() - interval '59 minutes' where id = ${ids[0]!}`;
    await sql`
      update custom_api_definitions
      set updated_at = now() - interval '26 hours' where id = ${ids[1]!}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  for (const width of [1280, 1024, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expectSteadyOnHydration(
      page,
      `/workspaces/${workspaceId}/custom-apis`,
      c.list.tableLabel,
    );
    // Both seeded rows ("59 minutes ago", "yesterday") followed the
    // server's clock first and the browser's after hydration.
    if (width === 1280) await expectLongestTimesFit(page, c.list.tableLabel);
  }
});

/** The Task 12 result as a document: daily stats by cursor, bearer login. */
function shopDocument(withCurrency: boolean) {
  return {
    schemaVersion: 1,
    name: "Shop API",
    environments: [
      { id: "production", name: "Production", baseUrl: CUSTOM_API_ORIGIN },
    ],
    variables: [],
    auth: { type: "bearer" },
    defaults: { refreshMinutes: 60, timeZone: "UTC" },
    streams: [
      {
        key: "daily_stats",
        name: "Daily stats",
        request: {
          path: "/builder/stats",
          query: { from: "{{window.start}}", to: "{{window.end}}" },
        },
        pagination: {
          type: "cursor",
          cursorPath: "meta.next",
          param: "cursor",
        },
        records: "data",
        fields: [
          {
            id: "date",
            name: "Date",
            path: "date",
            type: "date",
            nullable: false,
          },
          { id: "orders", name: "Orders", path: "orders", type: "integer" },
          {
            id: "revenue_amount",
            name: "Revenue",
            path: "revenue.amount",
            type: "decimal",
          },
          ...(withCurrency
            ? [
                {
                  id: "revenue_currency",
                  name: "Currency",
                  path: "revenue.currency",
                  type: "string",
                },
              ]
            : []),
        ],
        keyFields: ["date"],
        mode: "upsert",
        reportingField: "date",
        window: {
          type: "date",
          stepDays: 31,
          lookbackDays: 3,
          backfillDays: 30,
          paramFormat: "date",
        },
      },
    ],
  };
}

/**
 * Versions, connection updates, export and import (#808), in English and
 * German: a saved custom API gets a second version; its connection is
 * offered the update and takes it; version 1 is restored as version 3;
 * the export holds no login; the file is imported into another workspace
 * and connected there.
 */
test("a member versions, updates, exports and imports a custom API", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const t = (message: string, values: Record<string, unknown> = {}) =>
    formatMessage(locale, message, values);
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const created = await page.request.post(base, {
    headers: { origin: ORIGIN },
    data: { document: shopDocument(false) },
  });
  expect(created.status(), await created.text()).toBe(201);
  const definitionId = (
    (await created.json()) as { definition: { id: string } }
  ).definition.id;
  const connected = await page.request.post(
    `${base}/${definitionId}/connections`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Shop API",
        environmentId: "production",
        credentials: { token: TOKEN },
      },
    },
  );
  expect(connected.status(), await connected.text()).toBe(201);
  const connectionId = (
    (await connected.json()) as { connection: { id: string } }
  ).connection.id;
  // The edit: revenue.currency is ticked, saved as version 2.
  const saved = await page.request.post(`${base}/${definitionId}/versions`, {
    headers: { origin: ORIGIN },
    data: { baseVersion: 1, document: shopDocument(true) },
  });
  expect(saved.status(), await saved.text()).toBe(201);

  // History (its tab): versions 1 and 2 with the member's name.
  const definitionPage = `/workspaces/${workspaceId}/custom-apis/${definitionId}`;
  await gotoReady(page, `${definitionPage}?tab=history`);
  const history = page.getByRole("table", { name: c.history.tableLabel });
  const versionRow = (version: number) =>
    history.getByRole("row").filter({
      has: page.getByText(t(c.history.versionName, { version }), {
        exact: true,
      }),
    });
  for (const version of [1, 2])
    await expect(versionRow(version)).toContainText(`Journey ${locale}`);
  // "When" holds every date and time on one line (#1140).
  await expectLongestTimesFit(page, c.history.tableLabel);
  // Connections (its tab): the connection is offered the update.
  await page
    .getByRole("navigation", { name: c.detail.tabsLabel })
    .getByRole("link", { name: c.detail.tabs.connections })
    .click();
  await expect(
    page.getByRole("table", { name: c.connections.tableLabel }),
  ).toContainText(c.connections.updateAvailable);

  // The connection is offered the update, reviews and takes it.
  const connectionPage = `/workspaces/${workspaceId}/connections/${connectionId}`;
  await gotoReady(page, connectionPage);
  // The page's one banner (plan Task 13).
  const banner = page.locator('[data-slot="banner"]');
  await expect(banner).toContainText(
    t(c.update.banner, { name: "Shop API", version: 2 }),
  );
  await banner.getByRole("link", { name: c.update.review }).click();
  await expect(
    page.getByText(
      t(c.update.changes.field_added, {
        field: "revenue_currency",
        stream: "Daily stats",
      }),
    ),
  ).toBeVisible();
  await expect(page.getByText(c.update.login.kept)).toBeVisible();
  await page.getByRole("button", { name: c.update.apply }).click();
  // The connection's page confirms the update once (#834), then leaves
  // the URL without it.
  // A notice (its view and its announcement carry the same words).
  await expect(
    page.getByText(t(c.update.done, { version: 2 })).first(),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${connectionPage}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Shop API" }),
  ).toBeVisible();
  // No update offered any more (the new version's history loads now).
  await expect(
    page.getByText(t(c.update.banner, { name: "Shop API", version: 2 })),
  ).toHaveCount(0);

  // Restore version 1 (the header's "Restore a version" opens History):
  // it comes back as version 3.
  await gotoReady(page, definitionPage);
  const header = page.locator('[data-slot="page-header"]');
  await header.getByRole("button", { name: c.menu.more }).click();
  await page.getByRole("menuitem", { name: c.menu.restoreVersion }).click();
  await expect(page).toHaveURL(/\?tab=history$/);
  await versionRow(1)
    .getByRole("button", { name: t(c.history.menuLabel, { version: 1 }) })
    .click();
  await page.getByRole("menuitem", { name: c.history.restore }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    t(c.history.restoreConfirm, { version: 1 }),
  );
  await dialog
    .getByRole("button", { name: t(c.history.restoreAction, { version: 1 }) })
    .click();
  await expect(versionRow(3)).toContainText(
    t(c.history.sameAs, { version: 1 }),
  );
  await expect(header).toContainText(t(c.list.version, { version: 3 }));

  // Export (the header's menu): the definition only, no login.
  const downloading = page.waitForEvent("download");
  await header.getByRole("button", { name: c.menu.more }).click();
  await page.getByRole("menuitem", { name: c.menu.export }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("shop-api.netrics-api.json");
  const path = await download.path();
  const text = readFileSync(path, "utf8");
  expect(text).not.toContain(TOKEN);
  expect(text).not.toContain(connectionId);
  expect(text).not.toContain(workspaceId);
  const file = JSON.parse(text) as Record<string, unknown>;
  expect(file).toMatchObject({
    format: "netrics.custom-api-definition",
    schemaVersion: 3,
  });

  // Archive it from its row in the list, find it under Show archived and
  // restore it (#1189): no question, a notice, active again as before.
  const listPage = `/workspaces/${workspaceId}/custom-apis`;
  await gotoReady(page, listPage);
  const list = page.getByRole("table", { name: c.list.tableLabel });
  const shopRow = list.getByRole("row").filter({
    has: page.getByRole("link", { name: "Shop API" }),
  });
  const rowMenu = page.getByRole("button", {
    name: t(c.list.menuLabel, { name: "Shop API" }),
  });
  await rowMenu.click();
  await page.getByRole("menuitem", { name: c.menu.archive }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: c.menu.archive })
    .click();
  await expect(
    page.getByText(t(c.menu.archived, { name: "Shop API" })).first(),
  ).toBeVisible();
  await expect(shopRow).toHaveCount(0);
  const showArchived = page.getByRole("switch", { name: c.list.showArchived });
  await showArchived.click();
  await expect(page).toHaveURL(/\?archived=1$/);
  await expect(shopRow).toContainText(c.list.status.archived);
  await rowMenu.click();
  await expect(
    page.getByRole("menuitem", { name: c.menu.archive, exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("menuitem", { name: c.menu.restore, exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(
    page.getByText(t(c.menu.restored, { name: "Shop API" })).first(),
  ).toBeVisible();
  // Active again: its connection still reads it, and it shows without
  // Show archived.
  await expect(shopRow).toContainText(c.list.status.inUse);
  await expect(shopRow).not.toContainText(c.list.status.archived);
  await showArchived.click();
  await expect(shopRow).toHaveCount(1);
  // Usable again: Connect is a link on its page, no reason attached.
  await gotoReady(page, definitionPage);
  await expect(
    header.getByRole("link", { name: c.menu.connect, exact: true }),
  ).toBeVisible();
  await expect(header).toContainText(t(c.list.version, { version: 3 }));

  // Import it in another workspace, connect it there (exit gate 5 in
  // miniature).
  const other = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${other.workspaceId}/custom-apis`);
  // Import is the header's second action; it opens a flyout.
  await page
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: c.list.import })
    .click();
  const flyout = page.getByRole("dialog", { name: c.import.title });
  const choosing = page.waitForEvent("filechooser");
  await flyout.getByRole("button", { name: c.import.chooseFile }).click();
  await (await choosing).setFiles(path);
  await expect(flyout.getByLabel(c.import.file)).not.toHaveValue("");
  await flyout.getByRole("button", { name: c.import.button }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${other.workspaceId}/custom-apis/[0-9a-f-]{36}$`),
  );
  await page
    .locator('[data-slot="page-header"]')
    .getByRole("link", { name: c.menu.connect, exact: true })
    .click();
  await page.getByLabel(c.login.token, { exact: true }).fill(TOKEN);
  await page.getByRole("button", { name: c.connect.submit }).click();
  // Add source's done step, then its "Open source".
  const s = sources(locale).addSource;
  await expect(
    page.getByRole("heading", { name: t(s.doneTitle, { name: "Shop API" }) }),
  ).toBeVisible();
  await page.getByRole("link", { name: s.openSource }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${other.workspaceId}/connections/[0-9a-f-]{36}`),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Shop API" }),
  ).toBeVisible();
  await noToken(page);
});

/**
 * A custom API connection's plain values are edited on its connection page
 * (#830), not only through a definition update; its login stays.
 */
test("a member changes a custom API connection's values on its page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const w = (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const created = await page.request.post(base, {
    headers: { origin: ORIGIN },
    data: {
      document: {
        ...shopDocument(false),
        variables: [{ id: "shop", label: "Shop", secret: false }],
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const definitionId = (
    (await created.json()) as { definition: { id: string } }
  ).definition.id;
  const connected = await page.request.post(
    `${base}/${definitionId}/connections`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Shop API",
        environmentId: "production",
        variables: { shop: "north" },
        credentials: { token: TOKEN },
      },
    },
  );
  expect(connected.status(), await connected.text()).toBe(201);
  const connectionId = (
    (await connected.json()) as { connection: { id: string } }
  ).connection.id;

  await gotoReady(
    page,
    `/workspaces/${workspaceId}/connections/${connectionId}?tab=settings`,
  );
  const value = page.locator("#config-shop");
  await expect(value).toHaveValue("north");
  await value.fill("south");
  await page
    .getByRole("button", { name: w.connections.edit.saveChanges })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: w.connections.edit.updated }),
  ).toHaveCount(1);
  await page.reload();
  await shortcutReady(page, "palette");
  await expect(page.locator("#config-shop")).toHaveValue("south");
  const stored = await page.request.get(
    `/v1/workspaces/${workspaceId}/connections/${connectionId}`,
  );
  expect(
    ((await stored.json()) as { connection: { config: unknown } }).connection
      .config,
  ).toEqual({ shop: "south" });
  await noToken(page);
});

/**
 * ADR 0030: a connection shows what it sends to everyone who can see it,
 * the POST bodies included, with the JSON body's read-only note.
 */
test("a connection shows its POST and GraphQL requests", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const shop = shopDocument(true);
  const query =
    "query Items($first: Int!, $after: String) { items(first: $first, after: $after) { nodes { id } pageInfo { endCursor } } }";
  const itemFields = [
    { id: "id", name: "ID", path: "id", type: "integer", nullable: false },
  ];
  const document = {
    ...shop,
    schemaVersion: 2,
    streams: [
      ...shop.streams,
      {
        key: "graphql_items",
        name: "GraphQL items",
        request: {
          method: "POST",
          path: "/graphql/string-cursor",
          body: {
            kind: "graphql",
            query,
            variables: { first: 10, after: null },
          },
        },
        pagination: {
          type: "cursor",
          cursorPath: "data.items.pageInfo.endCursor",
          bodyPath: "variables.after",
        },
        records: "data.items.nodes",
        fields: itemFields,
        keyFields: ["id"],
        mode: "snapshot",
      },
      {
        key: "query_items",
        name: "Query items",
        request: {
          method: "POST",
          path: "/query",
          body: {
            kind: "json",
            value: { kind: "ItemsQuery", page: { offset: 0, limit: 0 } },
            readOnlyConfirmed: true,
          },
        },
        pagination: {
          type: "offset",
          offsetBodyPath: "page.offset",
          limitBodyPath: "page.limit",
          limit: 10,
        },
        records: "items",
        fields: itemFields,
        keyFields: ["id"],
        mode: "snapshot",
      },
    ],
  };
  const created = await page.request.post(base, {
    headers: { origin: ORIGIN },
    data: { document },
  });
  expect(created.status(), await created.text()).toBe(201);
  const definitionId = (
    (await created.json()) as { definition: { id: string } }
  ).definition.id;
  const connected = await page.request.post(
    `${base}/${definitionId}/connections`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Shop API",
        environmentId: "production",
        credentials: { token: TOKEN },
      },
    },
  );
  expect(connected.status(), await connected.text()).toBe(201);
  const connectionId = (
    (await connected.json()) as { connection: { id: string } }
  ).connection.id;

  await gotoReady(
    page,
    `/workspaces/${workspaceId}/connections/${connectionId}?tab=sync`,
  );
  const requests = page.locator("#custom-api-requests");
  await expect(
    requests.getByRole("heading", { name: c.connectionRequests.title }),
  ).toBeVisible();
  await expect(
    requests.getByTestId("custom-api-request-daily_stats"),
  ).toContainText("GET /builder/stats");
  const graphql = requests.getByTestId("custom-api-request-graphql_items");
  await expect(graphql).toContainText("POST /graphql/string-cursor");
  await expect(graphql).toContainText(c.connectionRequests.graphql);
  await expect(graphql).toContainText(query);
  const json = requests.getByTestId("custom-api-request-query_items");
  await expect(json).toContainText("POST /query");
  await expect(json).toContainText(c.connectionRequests.jsonReadOnly);
  await expect(json).toContainText('"kind": "ItemsQuery"');
  await noToken(page);
});

/**
 * ADR 0030 §2 in the editor: testing a saved JSON-body POST stream shows
 * the exact request and sends it only after "this request only reads
 * data"; the method and body stay POST.
 */
test("a member confirms a JSON-body POST test before it is sent", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const created = await page.request.post(base, {
    headers: { origin: ORIGIN },
    data: {
      document: {
        schemaVersion: 2,
        name: "Query API",
        environments: [
          { id: "production", name: "Production", baseUrl: CUSTOM_API_ORIGIN },
        ],
        auth: { type: "none" },
        streams: [
          {
            key: "query_items",
            name: "Query items",
            request: {
              method: "POST",
              path: "/query",
              body: {
                kind: "json",
                value: { kind: "ItemsQuery", page: { offset: 0, limit: 0 } },
                readOnlyConfirmed: true,
              },
            },
            pagination: {
              type: "offset",
              offsetBodyPath: "page.offset",
              limitBodyPath: "page.limit",
              limit: 10,
            },
            records: "items",
            fields: [
              {
                id: "id",
                name: "ID",
                path: "id",
                type: "integer",
                nullable: false,
              },
            ],
            keyFields: ["id"],
            mode: "snapshot",
          },
        ],
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const definitionId = (
    (await created.json()) as { definition: { id: string } }
  ).definition.id;

  await gotoReady(
    page,
    `/workspaces/${workspaceId}/custom-apis/${definitionId}`,
  );
  await stepperLink(page, locale, "request").click();
  await expect(
    page.getByRole("heading", { name: c.steps.request }),
  ).toBeVisible();
  // The saved method and body load into the editor (#869).
  await expect(
    page.getByRole("radio", { name: "POST", exact: true }),
  ).toBeChecked();
  await expect(page.locator("#custom-api-body-json")).toHaveValue(
    /"kind": "ItemsQuery"/,
  );
  await page.getByRole("button", { name: c.request.send }).click();

  // Nothing is sent before the confirmation (the app's question, plan
  // Task 22).
  const confirm = page.getByRole("dialog", { name: c.test.readOnly.title });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText(`POST ${CUSTOM_API_ORIGIN}/query`);
  await expect(confirm).toContainText('"kind": "ItemsQuery"');
  // The body as sent: the paging's limit (10), not the template's 0.
  await expect(confirm).toContainText('"limit": 10');
  await expect(confirm).toContainText(c.test.readOnly.laterRequests);
  const send = confirm.getByRole("button", { name: c.test.readOnly.send });
  await expect(send).toBeDisabled();
  await confirm
    .getByRole("checkbox", { name: c.test.readOnly.confirm })
    .check();
  await send.click();

  await expect(page.getByText(c.test.ok)).toBeVisible();
  const log = bodyRows(page.getByRole("table", { name: c.log.tableLabel }));
  await expect(log).toHaveCount(1);
  await expect(log.first().getByText("200", { exact: true })).toBeVisible();
  await expect(confirm).toHaveCount(0);

  // "Insert value" never edits a body editor that is hidden (#886 review):
  // after switching to GraphQL it inserts into the path instead.
  const json = page.locator("#custom-api-body-json");
  const before = await json.inputValue();
  await json.click();
  await page.getByRole("radio", { name: c.request.bodyKinds.graphql }).check();
  await page.getByRole("button", { name: c.request.insert }).click();
  await page.getByRole("menuitem", { name: "{{window.start}}" }).click();
  await expect(page.locator("#custom-api-path")).toHaveValue(
    "/query{{window.start}}",
  );
  await page.getByRole("radio", { name: c.request.bodyKinds.json }).check();
  await expect(json).toHaveValue(before);
});

/** A new builder up to its Request step, without a login (#869). */
async function newRequest(page: Page, locale: Locale, name: string) {
  const c = labels(locale);
  const s = sources(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // The catalogue is step 1 of Add source.
  await gotoReady(page, `/workspaces/${workspaceId}/connections/new`);
  await page.getByRole("link", { name: s.customApi.buildName }).click();
  await page.locator("#custom-api-name").fill(name);
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: c.steps.login }),
  ).toBeVisible();
  await page.getByRole("radio", { name: c.login.methods.none }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: c.steps.request }),
  ).toBeVisible();
  return workspaceId;
}

/** Opens a collapsed node of the response tree. */
async function expand(page: Page, path: string) {
  await page
    .getByRole("treeitem")
    .and(page.locator(`[data-path="${path}"]`))
    .getByRole("button", { name: /^(Expand|Aufklappen)$/ })
    .click();
}

/**
 * #869: a member authors a GraphQL POST stream in the builder. The
 * read-only check shows as the query is typed (a mutation is refused),
 * the test sends it without a confirmation, the cursor goes into the
 * variables, and the saved connection shows the query.
 */
test("a member builds a GraphQL POST stream", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const workspaceId = await newRequest(page, locale, "GraphQL API");

  await page.locator("#custom-api-path").fill("/graphql/string-cursor");
  await page.getByRole("radio", { name: "POST", exact: true }).check();
  await page.getByRole("radio", { name: c.request.bodyKinds.graphql }).check();
  const query = page.locator("#custom-api-graphql-query");
  const check = page.getByTestId("custom-api-graphql-check");
  await query.fill("mutation { deleteItems }");
  await expect(check).toHaveText(c.request.graphqlCheck.not_query);
  await expect(query).toHaveAttribute("aria-invalid", "true");
  await query.fill(
    "query Items($first: Int!, $after: String) { items(first: $first, after: $after) { nodes { id name } pageInfo { endCursor } } }",
  );
  await expect(check).toHaveText(c.request.graphqlCheck.ok);
  await page
    .locator("#custom-api-graphql-variables")
    .fill('{ "first": 10, "after": null }');
  await page.getByRole("button", { name: c.request.send }).click();
  // A GraphQL query needs no read-only confirmation: its check holds.
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: c.test.readOnly.title }),
  ).toHaveCount(0);
  const log = bodyRows(page.getByRole("table", { name: c.log.tableLabel }));
  await expect(log.first().getByText("200", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  await expect(
    page.getByRole("heading", { name: c.steps.response }),
  ).toBeVisible();
  await expand(page, "data.items");
  await page.locator('[data-pick="data.items.nodes"]').click();
  for (const path of ["id", "name"])
    await page.getByRole("checkbox", { name: path, exact: true }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // Paging: the cursor goes into the variables, never a URL parameter.
  await expect(
    page.getByRole("heading", { name: c.steps.paging }),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: c.paging.styles.next_url, exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("radio", { name: c.paging.styles.cursor, exact: true })
    .check();
  const placement = page.getByTestId("custom-api-cursor-placement");
  await placement
    .getByRole("radio", { name: c.paging.placement.body, exact: true })
    .check();
  await expect(page.locator("#custom-api-cursor-param")).toHaveCount(0);
  await choose(page.locator("#custom-api-cursor-body-path"), "variables.after");
  await expand(page, "data.items");
  await expand(page, "data.items.pageInfo");
  await page.locator('[data-pick="data.items.pageInfo.endCursor"]').click();
  await page.getByRole("button", { name: c.paging.test }).click();
  await expect(
    page.getByText(
      formatMessage(locale, c.paging.fetched, { pages: 3, records: 25 }),
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  await expect(
    page.getByRole("heading", { name: c.steps.review }),
  ).toBeVisible();
  await expect(page.getByTestId("custom-api-read-only-save")).toHaveCount(0);
  await page.getByRole("button", { name: c.review.save }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/[0-9a-f-]{36}$`),
  );
  await openConnectionTab(page, locale, "sync");
  const requests = page.locator("#custom-api-requests");
  await expect(requests).toContainText("POST /graphql/string-cursor");
  await expect(requests).toContainText(c.connectionRequests.graphql);
});

/**
 * #869: a member authors a JSON-body POST stream. A test confirmation goes
 * stale when the body changes; the offset and limit go into the body; and
 * the version is saved only after the save-time confirmation of the exact
 * request.
 */
test("a member builds a JSON POST stream and confirms it at save", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const workspaceId = await newRequest(page, locale, "Query API");

  await page.locator("#custom-api-path").fill("/query");
  await page.getByRole("radio", { name: "POST", exact: true }).check();
  const body = page.locator("#custom-api-body-json");
  await body.fill('{ "kind": "ItemsQuery", "page": ');
  await expect(body).toHaveAttribute("aria-invalid", "true");
  await body.fill(
    '{ "kind": "ItemsQuery", "page": { "offset": 0, "limit": 5 } }',
  );
  await expect(body).not.toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: c.request.send }).click();
  const confirm = page.getByRole("dialog", { name: c.test.readOnly.title });
  await expect(confirm).toContainText(`POST ${CUSTOM_API_ORIGIN}/query`);

  // Cancelled, nothing is sent; the changed body is asked about anew
  // (the question is a modal: the body can't change while it is open).
  await confirm.getByRole("button", { name: c.test.readOnly.cancel }).click();
  await expect(confirm).toHaveCount(0);
  await expect(
    bodyRows(page.getByRole("table", { name: c.log.tableLabel })),
  ).toHaveCount(0);
  await body.fill(
    '{ "kind": "ItemsQuery", "page": { "offset": 0, "limit": 10 } }',
  );
  await page.getByRole("button", { name: c.request.send }).click();
  await expect(confirm).toContainText('"limit": 10');
  await confirm
    .getByRole("checkbox", { name: c.test.readOnly.confirm })
    .check();
  await confirm.getByRole("button", { name: c.test.readOnly.send }).click();
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  await expect(
    page.getByRole("heading", { name: c.steps.response }),
  ).toBeVisible();
  await page.locator('[data-pick="items"]').click();
  for (const path of ["id", "name"])
    await page.getByRole("checkbox", { name: path, exact: true }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // Paging: offset and limit replace values of the body.
  await expect(
    page.getByRole("heading", { name: c.steps.paging }),
  ).toBeVisible();
  await page
    .getByRole("radio", { name: c.paging.styles.offset, exact: true })
    .check();
  for (const [value, path] of [
    ["offset", "page.offset"],
    ["limit", "page.limit"],
  ] as const) {
    await page
      .getByTestId(`custom-api-${value}-placement`)
      .getByRole("radio", { name: c.paging.placement.body, exact: true })
      .check();
    await choose(page.locator(`#custom-api-${value}-body-path`), path);
  }
  await page.locator("#custom-api-limit").fill("7");
  await page.getByRole("button", { name: c.paging.test }).click();
  // The paging changed the request: it is confirmed again before sending.
  await expect(confirm).toContainText("page.offset");
  await confirm
    .getByRole("checkbox", { name: c.test.readOnly.confirm })
    .check();
  await confirm.getByRole("button", { name: c.test.readOnly.send }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: locale === "en" ? /^Fetched / : / abgerufen\.$/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();

  // Save: only after confirming the exact request this version saves.
  await expect(
    page.getByRole("heading", { name: c.steps.review }),
  ).toBeVisible();
  const save = page.getByRole("button", { name: c.review.save });
  await expect(save).toBeDisabled();
  await expect(page.getByText(c.issues.readOnlyUnconfirmed)).toBeVisible();
  const saveConfirm = page.getByTestId("custom-api-read-only-save");
  await expect(saveConfirm).toContainText(`POST ${CUSTOM_API_ORIGIN}/query`);
  await expect(saveConfirm).toContainText('"kind": "ItemsQuery"');
  // The body as sent: the paging writes limit 7 over the template's 10.
  await expect(saveConfirm).toContainText('"limit": 7');
  await expect(saveConfirm).not.toContainText('"limit": 10');
  await saveConfirm.getByRole("checkbox").check();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/[0-9a-f-]{36}$`),
  );
  await openConnectionTab(page, locale, "sync");
  const requests = page.locator("#custom-api-requests");
  await expect(requests).toContainText("POST /query");
  await expect(requests).toContainText(c.connectionRequests.jsonReadOnly);
});

/**
 * Plan Task 22: the JSON body is a code editor in the step's column. A
 * 2,000-character body on one line scrolls inside the field at 375 and
 * 1280 px: the step, the frame and the page keep their width, and the
 * invalid body is marked at the field with what was typed kept.
 */
test("a 2,000-character JSON body does not widen the step", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  await newRequest(page, locale, "Wide API");
  await page.locator("#custom-api-path").fill("/query");
  await page.getByRole("radio", { name: "POST", exact: true }).check();
  const body = page.locator("#custom-api-body-json");
  const long = `{ "kind": "ItemsQuery", "filter": "${"x".repeat(2000)}" }`;
  await body.fill(long);
  await expect(body).toHaveValue(long);
  await expect(body).not.toHaveAttribute("aria-invalid", "true");
  const step = page.getByRole("region", { name: c.steps.request });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalOverflow(page);
    const sizes = await body.evaluate((field) => {
      const column = field.closest("section")!;
      return {
        field: field.getBoundingClientRect().width,
        column: column.getBoundingClientRect().width,
        scroll: field.scrollWidth,
        page: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
      };
    });
    // The line scrolls inside the field, which keeps the column's width.
    expect(sizes.scroll, `${width}px`).toBeGreaterThan(sizes.field);
    expect(sizes.field, `${width}px`).toBeLessThanOrEqual(sizes.column);
    expect(sizes.column, `${width}px`).toBeLessThanOrEqual(720);
    expect(sizes.page, `${width}px`).toBeLessThanOrEqual(sizes.viewport);
  }
  await expect(step).toBeVisible();
  // Broken JSON: marked at the field, the text kept as typed.
  await body.fill(long.slice(0, -1));
  await expect(body).toHaveAttribute("aria-invalid", "true");
  await expect(body).toHaveValue(long.slice(0, -1));
  await expect(
    page.getByRole("group", { name: c.nav.before }).getByRole("link", {
      name: c.issues.bodyJson,
    }),
  ).toBeVisible();
});

/**
 * Controls in `scope` lower than a finger's 44 px, by name and height,
 * and how many were measured (a guard: a scope that lost its controls
 * would pass with none). A RadioGroup's or Checkbox's target is its row
 * (the label around the control); Base UI's own hidden inputs are not
 * targets. A JSON tree's tick box is its own target.
 */
async function smallTargets(scope: ReturnType<Page["locator"]>) {
  return scope.evaluate((root) => {
    const targets = [
      ...root.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type="hidden"]), textarea, [role="combobox"], [role="radio"], [role="checkbox"], [role="menuitem"]',
      ),
    ]
      .filter((element) => {
        if (element.getAttribute("aria-hidden") === "true") return false;
        if (element instanceof HTMLInputElement && element.tabIndex < 0)
          // Base UI's native input beside its radio or checkbox.
          return !element.closest("label");
        return element.getBoundingClientRect().width > 0;
      })
      .map((element) => {
        const role = element.getAttribute("role");
        const row =
          role === "radio" || role === "checkbox"
            ? (element.closest("label") ?? element)
            : element;
        // A dense row's button keeps its box and takes taps on a 44 px
        // area around it (phoneTarget "area", #1185): that area counts.
        const area =
          element.dataset.phoneTarget === "area"
            ? parseFloat(getComputedStyle(element, "::after").height) || 0
            : 0;
        return {
          name:
            element.getAttribute("aria-label") ??
            (row.textContent?.trim() || element.id),
          height: Math.max(row.getBoundingClientRect().height, area),
        };
      });
    return {
      counted: targets.length,
      small: targets
        .filter((target) => target.height < 44 - 0.5)
        .map((target) => `${target.name}: ${target.height}px`),
    };
  });
}

/** Expects every control in `scope` to be 44 px high, at least `least` of them. */
async function expectTargets(
  scope: ReturnType<Page["locator"]>,
  least: number,
) {
  const { counted, small } = await smallTargets(scope);
  expect(small).toEqual([]);
  expect(counted).toBeGreaterThanOrEqual(least);
}

/**
 * Plan Task 22, Ruling 5: at 375 px every button, link and field of the
 * Basics, Login and Request steps (and "Before you continue") is at
 * least 44 px high: several environments with their Remove, a bearer
 * login with its secret, and rows of query parameters and headers.
 */
test("Basics, Login and Request have 44 px targets at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const s = sources(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/connections/new`);
  await page.getByRole("link", { name: s.customApi.buildName }).click();
  const step = (name: string) => page.getByRole("region", { name });
  await page.locator("#custom-api-name").fill("Touch API");
  await page.locator("#custom-api-base-url-0").fill("http://not-https.test");
  await page.getByRole("button", { name: c.basics.addEnvironment }).click();
  await expect(page.locator("#custom-api-base-url-1")).toBeVisible();
  // Remove, Add environment, the fields and the list's link.
  await expect(page.getByRole("group", { name: c.nav.before })).toBeVisible();
  await expectTargets(step(c.steps.basics), 6);
  // Remove the second environment ("Staging").
  await page.getByRole("button", { name: /Staging/ }).click();
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(step(c.steps.login)).toBeVisible();
  await page.getByRole("radio", { name: c.login.methods.bearer }).check();
  await expect(page.locator("#custom-api-secret-token")).toBeVisible();
  await expectTargets(step(c.steps.login), 8);
  // OAuth sign-in: its fields, the client's secrets, the redirect URL's
  // Copy and Sign in.
  await page
    .getByRole("radio", { name: c.login.methods.oauth_authorization_code })
    .check();
  await expect(
    page.getByRole("button", { name: c.login.copy, exact: true }),
  ).toBeVisible();
  await expectTargets(step(c.steps.login), 14);
  await page.getByRole("radio", { name: c.login.methods.none }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(step(c.steps.request)).toBeVisible();
  for (const kind of [c.request.query, c.request.headers]) {
    await page
      .getByRole("group", { name: kind })
      .getByRole("button", { name: c.request.addRow })
      .click();
  }
  await page.getByRole("button", { name: c.request.addVariable }).click();
  await expect(page.locator("#custom-api-headers-0-name")).toBeVisible();
  // The method and body toggles' segments are counted with the rest (#1178).
  expect(
    await step(c.steps.request).locator('[data-slot="segment"]').count(),
  ).toBeGreaterThanOrEqual(2);
  await expectTargets(step(c.steps.request), 10);
});

/**
 * Plan Task 23 (Review Focus 1 and 2): a saved custom API of 100 fields
 * (the most a data set holds), one named with 100 characters and no
 * space. Its Builder tab's Response step lists them in the field
 * mapping, which has a search and scrolls inside its own frame; the long
 * name is cut with its whole text as title in columns, wraps whole on
 * its own line in stacked rows, and wraps in its details; the
 * page never scrolls sideways, at 1280 and at 375 px. Entered by the
 * list's row link.
 */
test("the field mapping of 100 fields scrolls in its frame and cuts a long name", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const long = `Revenue${"x".repeat(93)}`;
  const document = shopDocument(false);
  const stream = document.streams[0]!;
  stream.fields = [
    ...stream.fields,
    ...Array.from({ length: 97 }, (_, index) => ({
      id: `m${index}`,
      name: index === 0 ? long : `Metric ${index}`,
      path: `metrics.m${index}`,
      type: "decimal",
    })),
  ] as typeof stream.fields;
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/custom-api/definitions`,
    { headers: { origin: ORIGIN }, data: { document } },
  );
  expect(created.status(), await created.text()).toBe(201);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page
    .getByRole("table", { name: c.list.tableLabel })
    .getByRole("link", { name: "Shop API" })
    .click();
  await stepperLink(page, locale, "response").click();
  await expect(stepHeading(page, locale, "response")).toBeVisible();
  const mapping = page.getByRole("table", {
    name: c.response.mapping.tableLabel,
  });
  await expect(bodyRows(mapping)).toHaveCount(100);
  const frame = page.getByRole("region", {
    name: c.response.mapping.tableLabel,
  });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    // The rows scroll inside the table's own frame, not the page.
    const box = await frame.evaluate((region) => ({
      scrolls: region.scrollHeight > region.clientHeight + 1,
      height: region.getBoundingClientRect().height,
    }));
    expect(box.scrolls, `${width}px`).toBe(true);
    expect(box.height, `${width}px`).toBeLessThan(600);
    await expectNoHorizontalOverflow(page);
    // The long name: cut, its whole text as title once measured.
    const name = bodyRows(mapping)
      .filter({ hasText: "metrics.m0" })
      .locator('[data-slot="truncate"]')
      .filter({ hasText: long })
      .first();
    await name.scrollIntoViewIfNeeded();
    if (width >= 720) {
      // In columns: cut, the whole name as its title once measured.
      await name.hover();
      await expect(name).toHaveAttribute("title", long);
    } else {
      // Stacked (#1172): the name has its line and wraps whole.
      expect(
        await name.evaluate(
          (element) => element.scrollWidth <= element.clientWidth + 1,
        ),
      ).toBe(true);
    }
  }
  // The search narrows the rows; the long name's details wrap it.
  await page
    .getByRole("searchbox", { name: c.response.mapping.searchLabel })
    .fill("Revenuexxx");
  await expect(bodyRows(mapping)).toHaveCount(1);
  await bodyRows(mapping)
    .getByRole("button", {
      name: formatMessage(locale, c.response.mapping.rowMenu, { name: long }),
    })
    .click();
  await page.getByRole("menuitem", { name: c.response.mapping.edit }).click();
  const details = page.getByTestId("custom-api-field-details");
  await expect(details.getByRole("heading", { name: long })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

/**
 * Plan Task 23 (Task 22 review): a key/value row whose name has an error
 * keeps its value input and Remove on the line of the name's input.
 */
test("a header row with an error keeps its controls on one line", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  await page.setViewportSize({ width: 1280, height: 900 });
  await newRequest(page, locale, "Rows API");
  await page
    .getByRole("group", { name: c.request.headers })
    .getByRole("button", { name: c.request.addRow })
    .click();
  const name = page.locator("#custom-api-headers-0-name");
  await name.fill("Authorization");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  const value = page.locator("#custom-api-headers-0-value");
  const remove = page.getByRole("button", {
    name: `${c.request.headers} 1: ${c.request.remove}`,
  });
  const top = async (locator: ReturnType<Page["locator"]>) =>
    (await locator.boundingBox())!.y;
  const [nameTop, valueTop, removeTop] = await Promise.all([
    top(name),
    top(value),
    top(remove),
  ]);
  expect(Math.abs(valueTop - nameTop)).toBeLessThan(1);
  // Remove is 40 px against the inputs' 44: centred on them.
  expect(Math.abs(removeTop - nameTop)).toBeLessThan(3);
});

/**
 * Plan Task 23, Ruling 5: at 375 px every control of the Response,
 * Paging and Review steps and of the test panel is at least 44 px high
 * (the tree's toggles and ticks, the field mapping's selects and row
 * menus, the radio rows, the review's Edit links, the panel's parts).
 */
test("Response, Paging and Review have 44 px targets at 375 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  await newRequest(page, locale, "Touch API");
  const step = (name: string) => page.getByRole("region", { name });
  const panel = page.getByRole("region", { name: c.test.title, exact: true });
  await page.locator("#custom-api-path").fill("/builder/echo-query");
  await page.getByRole("button", { name: c.request.send }).click();
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(step(c.steps.response)).toBeVisible();
  await expectTargets(step(c.steps.response), 3);
  await page.locator('[data-pick="data"]').click();
  await page.getByRole("checkbox", { name: "url", exact: true }).check();
  await expect(
    page.getByRole("table", { name: c.response.mapping.tableLabel }),
  ).toBeVisible();
  await expectTargets(step(c.steps.response), 6);
  // A row's menu and its items, then the field's details.
  const mapping = page.getByRole("table", {
    name: c.response.mapping.tableLabel,
  });
  await bodyRows(mapping)
    .first()
    .getByRole("button", {
      name: formatMessage(locale, c.response.mapping.rowMenu, { name: "" }),
    })
    .click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  // Measured after its opening (a short scale-in): at rest.
  await menu.evaluate((element) =>
    Promise.all(
      element
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    ),
  );
  await expectTargets(menu, 2);
  await menu.getByRole("menuitem", { name: c.response.mapping.edit }).click();
  await expect(page.getByTestId("custom-api-field-details")).toBeVisible();
  await expectTargets(page.getByTestId("custom-api-field-details"), 4);
  await page
    .getByTestId("custom-api-field-details")
    .getByRole("button", { name: c.response.mapping.done })
    .click();
  // The test panel's parts open on a phone only when asked; the
  // response's Copy too.
  const requests = panel.getByRole("button", { name: c.log.title });
  await expect(requests).toHaveAttribute("aria-expanded", "false");
  await requests.click();
  await expect(requests).toHaveAttribute("aria-expanded", "true");
  const response = panel.getByRole("button", {
    name: c.test.response,
    exact: true,
  });
  await response.click();
  await expect(
    panel.getByRole("button", { name: c.test.copy, exact: true }),
  ).toBeVisible();
  // The two parts' buttons and the response's Copy (#1179).
  await expectTargets(panel, 3);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(step(c.steps.paging)).toBeVisible();
  await page
    .getByRole("radio", { name: c.paging.styles.cursor, exact: true })
    .check();
  await expectTargets(step(c.steps.paging), 10);
  await page
    .getByRole("radio", { name: c.paging.styles.none, exact: true })
    .check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(step(c.steps.review)).toBeVisible();
  await expectTargets(step(c.steps.review), 10);
  // "Fix these first" and its Edit link (a refresh out of range).
  await page.locator("#custom-api-refresh").fill("0");
  const fix = page.getByRole("alert").filter({ hasText: c.review.fixFirst });
  await expect(fix).toBeVisible();
  await expectTargets(fix, 1);
});

/**
 * Plan Task 21: the builder's step is in the URL. Entered the way a user
 * does (the Custom APIs list's "Build a custom API"), browser Back and
 * Forward walk the steps with what was typed, and nothing asks between
 * them (Review Focus 4 and 5).
 */
test("Back in the browser returns to the previous step with its values", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.type());
    void dialog.dismiss();
  });
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page.getByRole("link", { name: c.list.build }).first().click();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await page.locator("#custom-api-name").fill("Steps API");
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await expect(page).toHaveURL(/\?draft=[0-9a-f-]{36}&step=login$/);
  await page.getByRole("radio", { name: c.login.methods.none }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  // The step's name has the focus.
  await expect(stepHeading(page, locale, "request")).toBeFocused();
  await page.locator("#custom-api-path").fill("/builder/stats");

  await page.goBack();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await expect(page).toHaveURL(/&step=login$/);
  await expect(
    page.getByRole("radio", { name: c.login.methods.none }),
  ).toBeChecked();
  await page.goForward();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  await expect(page.locator("#custom-api-path")).toHaveValue("/builder/stats");
  await page.goBack();
  await page.goBack();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await expect(page.locator("#custom-api-name")).toHaveValue("Steps API");
  await expect(page.locator("#custom-api-base-url-0")).toHaveValue(
    CUSTOM_API_ORIGIN,
  );
  // (On the builder's first entry the Back guard stands above it, so the
  // browser's Forward entries are gone, as in Add source; the Stepper and
  // Continue go forward.)
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await stepperLink(page, locale, "request").click();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  await expect(page.locator("#custom-api-path")).toHaveValue("/builder/stats");
  // Between its steps nothing is lost: no question, in the app or the
  // browser's.
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(dialogs).toEqual([]);

  // The Stepper: done steps are links, the rest are not.
  await expect(stepperLink(page, locale, "basics")).toBeVisible();
  await expect(
    builderStepper(page, locale).getByRole("link", { name: c.steps.paging }),
  ).toHaveCount(0);
  await stepperLink(page, locale, "basics").click();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  // The step and the draft in the URL, whichever entry it came from.
  await expect(page).toHaveURL(/[?&]step=basics(&|$)/);
  await expect(page).toHaveURL(/[?&]draft=[0-9a-f-]{36}(&|$)/);

  // Back from the builder's first entry would leave it: one question.
  for (const step of ["request", "login", "basics"] as const) {
    await page.goBack();
    await expect(stepHeading(page, locale, step)).toBeVisible();
  }
  await page.goBack();
  const dialog = page.getByRole("alertdialog");
  // "No login" was chosen: the question is about unsaved changes, not a
  // test login.
  await expect(dialog).toContainText(common(locale).leaveUnsaved);
  await expect(dialog).not.toContainText(c.errors.leave);
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common(locale).stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/custom-apis\/new/);
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await page.goBack();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/custom-apis$`),
  );
});

test("reload on step 3 of a saved draft stays on step 3", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  const workspaceId = await newRequest(page, locale, "Reload API");
  await page.locator("#custom-api-path").fill("/builder/stats");
  await expect(page).toHaveURL(/\?draft=[0-9a-f-]{36}&step=request$/);
  const url = page.url();
  await page.reload();
  await shortcutReady(page, "palette");
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  expect(page.url()).toBe(url);
  await expect(page.locator("#custom-api-path")).toHaveValue("/builder/stats");
  await expect(page.locator("#custom-api-name")).toHaveCount(0);
  // The reload asked the browser's own question once (unsaved work).
  expect(asked).toEqual(["beforeunload"]);
  // Back walks to Login and Basics of the restored draft.
  await stepperLink(page, locale, "login").click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await expect(
    page.getByRole("radio", { name: c.login.methods.none }),
  ).toBeChecked();
  await page.goBack();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  // A step typed ahead of what is filled in opens the first open one.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/custom-apis/new?step=paging`,
  );
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await expect(page).toHaveURL(/\/custom-apis\/new\?step=basics$/);
});

/**
 * Review Focus 5: an edited builder on a saved custom API, entered by the
 * list's row link, asks once before every exit that drops the edit: the
 * menu, a tab of the definition, the header's Archive and browser Back.
 * "Stay" keeps the edit and the URL.
 */
test("an edited builder asks before leaving by the menu", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/custom-api/definitions`,
    {
      headers: { origin: ORIGIN },
      data: {
        document: {
          schemaVersion: 2,
          name: "Guarded API",
          environments: [
            {
              id: "production",
              name: "Production",
              baseUrl: CUSTOM_API_ORIGIN,
            },
          ],
          auth: { type: "none" },
          streams: [
            {
              key: "stats",
              name: "Stats",
              request: { path: "/builder/stats" },
              pagination: { type: "none" },
              records: "data",
              fields: [
                {
                  id: "date",
                  name: "Date",
                  path: "date",
                  type: "date",
                  nullable: false,
                },
              ],
              keyFields: ["date"],
              mode: "upsert",
            },
          ],
        },
      },
    },
  );
  expect(created.status(), await created.text()).toBe(201);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page
    .getByRole("table", { name: c.list.tableLabel })
    .getByRole("link", { name: "Guarded API" })
    .click();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  const definitionUrl = page.url();

  // Clean: the menu just goes, and Back returns.
  await page.getByTestId("nav-sources").click();
  await expect(page).toHaveURL(/\/sources$/);
  await page.goBack();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();

  await page.locator("#custom-api-name").fill("Guarded API v2");
  const stay = async () => {
    const dialog = page.getByRole("alertdialog");
    // No test login on this edit: the question is about unsaved changes.
    await expect(dialog).toContainText(common(locale).leaveUnsaved);
    // One question, not one per guard.
    await expect(dialog).toHaveCount(1);
    await dialog.getByRole("button", { name: common(locale).stay }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(page.url()).toBe(definitionUrl);
    await expect(page.locator("#custom-api-name")).toHaveValue(
      "Guarded API v2",
    );
  };
  await page.getByTestId("nav-sources").click();
  await stay();
  await page
    .getByRole("navigation", { name: c.detail.tabsLabel })
    .getByRole("link", { name: c.detail.tabs.connections })
    .click();
  await stay();
  // Archive: its own question, then the leave question once.
  const header = page.locator('[data-slot="page-header"]');
  await header.getByRole("button", { name: c.menu.more }).click();
  await page.getByRole("menuitem", { name: c.menu.archive }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: c.menu.archive })
    .click();
  await stay();
  // Browser Back off the page (the list lies below): asks once too.
  await page.goBack();
  await stay();
  // Leave by the menu: gone, nothing archived.
  await page.getByTestId("nav-sources").click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(page).toHaveURL(/\/sources$/);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await expect(
    page
      .getByRole("table", { name: c.list.tableLabel })
      .getByRole("link", { name: "Guarded API" }),
  ).toBeVisible();
});

/** Review Focus 1: the German step names in the Stepper. */
/** The Stepper's six names, each whole: none cut (Review Focus 1). */
async function expectWholeNames(page: Page, locale: Locale) {
  const nav = builderStepper(page, locale);
  const names = nav.locator(
    '[data-slot="stepper-list"] [data-slot="truncate"]',
  );
  await expect(names).toHaveCount(6);
  const steps = Object.values(labels(locale).steps);
  for (let i = 0; i < 6; i++) {
    const name = names.nth(i);
    await expect(name).toHaveText(steps[i]!);
    const size = await name.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(size.scroll, steps[i]).toBeLessThanOrEqual(size.client);
  }
  await expectNoHorizontalOverflow(page);
}

test("the six German step names fit the Stepper at 1280 px and collapse at 375 px", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "de", "German only");
  const c = labels("de");
  const { workspaceId } = await startWorkspace(page, "de");
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/new`);
  await expectWholeNames(page, "de");
  // On a saved custom API's Builder tab too (under its header and tabs).
  const id = await createNoLoginDefinition(page, workspaceId, "Shop API");
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/${id}`);
  await expectWholeNames(page, "de");
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/new`);

  await page.setViewportSize({ width: 375, height: 800 });
  const nav = builderStepper(page, "de");
  const compact = nav.locator('[data-slot="stepper-compact"]');
  await expect(compact).toBeVisible();
  await expect(compact).toContainText("Schritt 1 von 6");
  await expect(compact).toContainText(c.steps.basics);
  await expect(nav.locator('[data-slot="stepper-list"]')).toBeHidden();
  await expectNoHorizontalOverflow(page);
});

test("the six English step names fit the Stepper at 1280 px, on a saved custom API's tab too", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "en", "English only");
  const { workspaceId } = await startWorkspace(page, "en");
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/new`);
  await expectWholeNames(page, "en");
  const id = await createNoLoginDefinition(page, workspaceId, "Shop API");
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/${id}`);
  await expectWholeNames(page, "en");
});

/**
 * Ruling 4 (fix round 1): browser Back onto the builder's first entry,
 * written before the draft existed, then a reload restores the draft.
 */
test("reload after browser Back to Basics keeps the draft", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  page.on("dialog", (dialog) => void dialog.accept());
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page.getByRole("link", { name: c.list.build }).first().click();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await page.locator("#custom-api-name").fill("Kept API");
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await page.getByRole("radio", { name: c.login.methods.none }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  await page.goBack();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await page.goBack();
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  // The entry says which draft it shows.
  await expect(page).toHaveURL(/[?&]draft=[0-9a-f-]{36}(&|$)/);
  await page.reload();
  await shortcutReady(page, "palette");
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await expect(page.locator("#custom-api-name")).toHaveValue("Kept API");
  await expect(page.locator("#custom-api-base-url-0")).toHaveValue(
    CUSTOM_API_ORIGIN,
  );
});

/**
 * Never zero questions (fix round 1): on a saved custom API, a secret
 * typed alone (no draft is made for it) is unsaved work.
 */
test("a typed replacement secret on a saved custom API asks before leaving", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.dismiss();
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/custom-api/definitions`,
    {
      headers: { origin: ORIGIN },
      data: { document: shopDocument(false) },
    },
  );
  expect(created.status(), await created.text()).toBe(201);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page
    .getByRole("table", { name: c.list.tableLabel })
    .getByRole("link", { name: "Shop API" })
    .click();
  await stepperLink(page, locale, "login").click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  const url = page.url();
  // Clean: the menu just goes.
  await page.getByTestId("nav-sources").click();
  await expect(page).toHaveURL(/\/sources$/);
  await gotoReady(page, url);
  await page.locator("#custom-api-secret-token").fill("a-replacement-token");
  await page.getByTestId("nav-sources").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(common(locale).leaveUnsaved);
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common(locale).stay }).click();
  expect(page.url()).toBe(url);
  // A reload asks the browser's question (dismissed: the page stays).
  await page.evaluate(() => window.location.reload()).catch(() => undefined);
  await expect.poll(() => asked).toEqual(["beforeunload"]);
  await expect(page.locator("#custom-api-secret-token")).toHaveValue(
    "a-replacement-token",
  );
});

/**
 * Drafts (#1188): a member starts a custom API, fills two steps, saves a
 * draft and leaves without a question; the list marks it "Draft"; opening
 * it continues on its step with every input; finishing it makes it a
 * custom API like any other.
 */
test("a member saves a draft, leaves, and finishes it later", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.type());
    void dialog.dismiss();
  });
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  await page.getByRole("link", { name: c.list.build }).first().click();

  // Basics and Login, then Save draft.
  await expect(stepHeading(page, locale, "basics")).toBeVisible();
  await page.locator("#custom-api-name").fill("Draft API");
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await page.getByRole("radio", { name: c.login.methods.none }).check();
  await page.getByRole("button", { name: c.nav.saveDraft }).click();
  await expect(page.getByText(c.nav.draftSaved).first()).toBeVisible();
  await expect(page).toHaveURL(/[?&]resume=[0-9a-f-]{36}(&|$)/);

  // Leaving asks nothing: everything is saved.
  await page
    .getByTestId("custom-api-builder")
    .getByRole("link", { name: c.nav.backToList })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/custom-apis$`),
  );
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(dialogs).toEqual([]);

  // The list marks it.
  const table = page.getByRole("table", { name: c.list.tableLabel });
  const row = bodyRows(table).filter({ hasText: "Draft API" });
  await expect(
    row.getByText(c.list.status.draft, { exact: true }),
  ).toBeVisible();

  // Opening it continues on Login, with every step's input; the page is
  // named after the draft (#1197).
  await row.getByRole("link", { name: "Draft API" }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await expect(page).toHaveTitle("Draft API · netrics");
  await expect(
    page.getByRole("heading", { level: 1, name: "Draft API" }),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: c.login.methods.none }),
  ).toBeChecked();
  await stepperLink(page, locale, "basics").click();
  await expect(page.locator("#custom-api-name")).toHaveValue("Draft API");
  await expect(page.locator("#custom-api-base-url-0")).toHaveValue(
    CUSTOM_API_ORIGIN,
  );

  // Finish it: Request, Response, Paging, then save and connect.
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "login")).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "request")).toBeVisible();
  // The fixture's feed that needs no login.
  await page.locator("#custom-api-path").fill("/daily");
  await page.getByRole("button", { name: c.request.send }).click();
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "response")).toBeVisible();
  await page.locator('[data-pick="data"]').click();
  for (const path of ["date", "orders"])
    await page.getByRole("checkbox", { name: path, exact: true }).check();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "paging")).toBeVisible();
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await expect(stepHeading(page, locale, "review")).toBeVisible();
  await page.getByRole("button", { name: c.review.save }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/[0-9a-f-]{36}$`),
  );

  // A custom API like any other: a version, no Draft mark, in use.
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis`);
  const finished = bodyRows(
    page.getByRole("table", { name: c.list.tableLabel }),
  ).filter({ hasText: "Draft API" });
  await expect(finished).toHaveCount(1);
  await expect(finished.getByText("v1", { exact: true })).toBeVisible();
  await expect(
    finished.getByText(c.list.status.draft, { exact: true }),
  ).toHaveCount(0);
  await expect(
    finished.getByText(c.list.status.inUse, { exact: true }),
  ).toBeVisible();
  expect(dialogs).toEqual([]);
});
