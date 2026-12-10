import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { FIXTURE_SECRETS } from "../packages/connectors/src/custom-api/testing/fixture-server.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { CUSTOM_API_ORIGIN } from "./support/custom-api-origin.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { runCustomApiSync } from "./support/run-sync.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// Which streams a connection syncs (#964), in English and German: a custom
// API connection with two streams; a member turns one off on the
// connection's page, sees the dashboard that reads it in the confirmation,
// and confirms. The next sync does not fetch it, and the dashboard's tile
// and rows widget still show its stored rows with a "not synced" note
// (#1023: beyond a measure tile). The member then removes the stream's
// stored data, after a confirmation naming the dashboard (#1023). Turned
// on again, it syncs like a new stream and the note goes. Syncs run in
// this process (the journeys' API has no worker) against the local
// fixture server.

const datasetsText = (locale: Locale) =>
  ((locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn)
    .connections.datasets;
const tabText = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources.connectionPage
    .datasets as typeof sourcesEn.sources.connectionPage.datasets;
const dashboardText = (locale: Locale) =>
  ((locale === "de" ? dataDe : dataEn) as typeof dataEn).data.dashboard;

function shopDocument() {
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
      {
        key: "items",
        name: "Items",
        request: { path: "/items/pages" },
        pagination: {
          type: "page_number",
          param: "page",
          start: 1,
          sizeParam: "per_page",
          size: 10,
        },
        records: "data",
        fields: [
          {
            id: "id",
            name: "ID",
            path: "id",
            type: "integer",
            nullable: false,
          },
          { id: "name", name: "Name", path: "name", type: "string" },
        ],
        keyFields: ["id"],
        mode: "snapshot",
      },
    ],
  };
}

/**
 * The Datasets tab's streams (plan Task 14): the table, a stream's row,
 * its switch (named "Synced", in its row) and its row menu.
 */
function streams(page: Page, locale: Locale) {
  const p = tabText(locale);
  const table = page.getByRole("table", { name: p.tableLabelStreams });
  const row = (name: string) =>
    table.getByRole("row").filter({ hasText: name });
  return {
    table,
    row,
    toggle: (name: string) => row(name).getByRole("switch"),
    menu: (name: string) =>
      row(name).getByRole("button", {
        name: formatMessage(locale, p.menuLabel, { name }),
      }),
  };
}

/** What the shell's notice told last (its live regions). */
const told = (page: Page) => page.getByTestId("notice-announcer-polite");
const refused = (page: Page) => page.getByTestId("notice-announcer-assertive");

async function send(page: Page, method: string, path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return response.json();
}

/** Generations stored for one of the connection's datasets. */
async function generations(connectionId: string, key: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int as count from data_generations g
      join data_datasets d on d.id = g.dataset_id
      where d.connection_id = ${connectionId} and d.key = ${key}`;
    return row!.count;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("a member turns a stream off and on, and widgets on it say it is not synced", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = datasetsText(locale);
  const tiles = dashboardText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;

  // A custom API with two streams, connected and synced once.
  const definition = (await send(page, "POST", `${ws}/custom-api/definitions`, {
    document: shopDocument(),
  })) as { definition: { id: string } };
  const connected = (await send(
    page,
    "POST",
    `${ws}/custom-api/definitions/${definition.definition.id}/connections`,
    {
      name: "Shop API",
      environmentId: "production",
      credentials: { token: FIXTURE_SECRETS.token },
    },
  )) as { connection: { id: string } };
  const connectionId = connected.connection.id;
  await runCustomApiSync(workspaceId, connectionId, "connection.backfill");
  const listed = (await (
    await page.request.get(`${ws}/connections/${connectionId}/datasets`)
  ).json()) as { datasets: { key: string; sourceId: string | null }[] };
  const itemsId = listed.datasets.find((d) => d.key === "items")!.sourceId!;
  expect(itemsId).toBeTruthy();

  // A dashboard tile counting the items.
  const dashboard = (await send(page, "POST", `${ws}/dashboards`, {
    name: "Stream board",
    slides: [
      {
        widgets: [
          {
            type: "measure",
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            title: "Items",
            binding: {
              table: { ref: itemsId },
              values: [{ op: "count" }],
              groupBy: [],
            },
            options: { view: "value", limit: 20 },
          },
          {
            type: "rows",
            x: 6,
            y: 0,
            w: 6,
            h: 4,
            title: "Item names",
            binding: {
              source: { table: { ref: itemsId } },
              columns: [{ id: "name" }],
              sort: { columnId: "name", direction: "asc" },
              limit: 5,
            },
            options: {},
          },
        ],
      },
    ],
  })) as { dashboard: { id: string } };
  const dashboardUrl = `/workspaces/${workspaceId}/dashboards/${dashboard.dashboard.id}`;
  const tile = page.locator("article.sw-measure:not(.sw-rows)");
  const rows = page.locator("article.sw-rows");
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toHaveCount(0);
  await expect(rows.locator("tbody tr").first()).toBeVisible();
  await expect(rows.getByText(tiles.notSynced)).toHaveCount(0);

  // ── Turn the stream off: the confirmation names the dashboard ─────────
  // The dataset switches are on the Datasets tab (plan Task 14: a table).
  const p = tabText(locale);
  const connectionUrl = `/workspaces/${workspaceId}/connections/${connectionId}?tab=datasets`;
  // A second tab opened before, with both streams on (#1023).
  const other = await page.context().newPage();
  await other.goto(connectionUrl);
  await expect(streams(other, locale).toggle("Items")).toBeChecked();
  await page.goto(connectionUrl);
  const s = streams(page, locale);
  await expect(
    page
      .getByRole("region", { name: p.titleStreams })
      .getByRole("heading", { name: p.titleStreams }),
  ).toBeVisible();
  const items = s.toggle("Items");
  await expect(items).toBeChecked();
  await items.click();
  const dialog = page.getByRole("dialog", {
    name: formatMessage(locale, t.confirmTitle, { name: "Items" }),
  });
  await expect(dialog.getByText("Stream board")).toBeVisible();
  // Cancel keeps it on.
  await dialog.getByRole("button", { name: t.cancel }).click();
  await expect(dialog).toHaveCount(0);
  await expect(items).toBeChecked();
  await items.click();
  await expect(dialog.getByText("Stream board")).toBeVisible();
  await dialog.getByRole("button", { name: t.confirm }).click();
  await expect(told(page)).toHaveText(
    formatMessage(locale, t.turnedOff, { name: "Items" }),
  );
  await expect(items).not.toBeChecked();
  await expect(s.row("Items")).toContainText(t.offWithData);
  // The last stream on cannot be turned off: read-only, and says why.
  await expect(s.toggle("Daily stats")).toHaveAttribute(
    "aria-readonly",
    "true",
  );
  await expect(s.row("Daily stats")).toContainText(t.lastStream);

  // ── The other tab still shows Items on: its change starts from the
  // server's choice, so it never turns Items back on (#1023) ────────────
  const o = streams(other, locale);
  await o.toggle("Daily stats").click();
  const otherDialog = other.getByRole("dialog", {
    name: formatMessage(locale, t.confirmTitle, { name: "Daily stats" }),
  });
  await otherDialog.getByRole("button", { name: t.confirm }).click();
  // Both off would sync nothing: refused, said, and the tab now shows the
  // choice.
  await expect(refused(other)).not.toBeEmpty();
  await expect(o.toggle("Items")).not.toBeChecked();
  await expect(o.toggle("Daily stats")).toBeChecked();
  const choice = (await (
    await page.request.get(`${ws}/connections/${connectionId}/datasets`)
  ).json()) as { datasets: { key: string; enabled: boolean }[] };
  expect(choice.datasets.map((d) => [d.key, d.enabled])).toEqual([
    ["daily_stats", true],
    ["items", false],
  ]);
  await other.close();

  // ── A sync skips it: no new generation of the items, stats synced ─────
  const itemsBefore = await generations(connectionId, "items");
  const statsBefore = await generations(connectionId, "daily_stats");
  await runCustomApiSync(workspaceId, connectionId);
  expect(await generations(connectionId, "items")).toBe(itemsBefore);
  expect(await generations(connectionId, "daily_stats")).toBeGreaterThan(
    statsBefore,
  );

  // ── The tile and the rows keep their stored rows, "not synced" ──────
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toBeVisible();
  await expect(rows.locator("tbody tr").first()).toBeVisible();
  await expect(rows.getByText(tiles.notSynced)).toBeVisible();

  // ── Remove its stored data: the confirmation names the dashboard ──────
  // In the row menu, as a destructive question.
  await page.goto(connectionUrl);
  const removeItem = page.getByRole("menuitem", { name: p.removeData });
  await s.menu("Items").click();
  await removeItem.click();
  const removeDialog = page.getByRole("alertdialog", {
    name: formatMessage(locale, t.removeTitle, { name: "Items" }),
  });
  await expect(removeDialog.getByText("Stream board")).toBeVisible();
  await removeDialog.getByRole("button", { name: t.cancel }).click();
  await expect(removeDialog).toHaveCount(0);
  expect(await generations(connectionId, "items")).toBe(itemsBefore);
  await s.menu("Items").click();
  await removeItem.click();
  await expect(removeDialog.getByText("Stream board")).toBeVisible();
  await removeDialog.getByRole("button", { name: t.removeConfirm }).click();
  await expect(told(page)).toHaveText(
    formatMessage(locale, t.removed, { name: "Items" }),
  );
  await expect(s.row("Items")).toContainText(t.off);
  await expect(s.row("Items")).not.toContainText(t.offWithData);
  await s.menu("Items").click();
  await expect(
    page.getByRole("menuitem", { name: p.changeRetention }),
  ).toBeVisible();
  await expect(removeItem).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await generations(connectionId, "items")).toBe(0);

  // ── On again: a new stream, read by the next sync; the note goes ─────
  await page.goto(connectionUrl);
  await s.toggle("Items").click();
  await expect(told(page)).toHaveText(
    formatMessage(locale, t.turnedOn, { name: "Items" }),
  );
  await expect(s.toggle("Items")).toBeChecked();
  await runCustomApiSync(workspaceId, connectionId);
  expect(await generations(connectionId, "items")).toBeGreaterThan(0);
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toHaveCount(0);
  await expect(rows.locator("tbody tr").first()).toBeVisible();
  await expect(rows.getByText(tiles.notSynced)).toHaveCount(0);
});
