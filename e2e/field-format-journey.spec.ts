import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { screenDe } from "../apps/web/src/messages/screen/de.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

async function send(page: Page, method: string, path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

const widget = (
  title: string,
  y: number,
  table: string,
  value: { op: string; fieldId: string },
) => ({
  type: "measure",
  x: 0,
  y,
  w: 6,
  h: 4,
  title,
  binding: { table: { ref: table }, values: [value], groupBy: [] },
  options: { view: "value", limit: 20 },
});

/**
 * Field formats end to end (#959, ADR 0032 §8): a manual table's amount is
 * given a currency format in the table editor, and a widget over its share
 * a percent override in the Studio. Both read in their format in the
 * Studio's preview, on the saved dashboard and on a paired screen, in the
 * page's language.
 *
 * Pairing is limited per IP (PAIRING_RATE_LIMIT, shared by every journey):
 * this journey removes its pairing row once the screen is paired.
 */
test("fields and widgets show numbers in their formats", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const t = labels(locale);
  const common = (de ? commonDe : commonEn)
    .common as (typeof commonEn)["common"];
  const kioskText = (
    (de ? screenDe : screenEn).screen as (typeof screenEn)["screen"]
  ).kiosk;
  const approval = (
    (de ? workspaceDe : workspaceEn)
      .deviceApproval as (typeof workspaceEn)["deviceApproval"]
  ).connect;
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
      { id: "amount", name: "Amount", type: "decimal", nullable: false },
      { id: "share", name: "Share", type: "number", nullable: false },
    ],
    rows: [
      { id: "o1", amount: "1234.5", share: 0.2 },
      { id: "o2", amount: "100", share: 0.3 },
    ],
  });

  // ── The table editor: the amount is money in EUR ─────────────────────
  await page.goto(`/workspaces/${workspaceId}/data`);
  await page
    .getByRole("complementary")
    .getByRole("button", { name: "Orders" })
    .click();
  await page.getByRole("button", { name: t.editReference }).click();
  const amountColumn = page.locator(".data-reference-table th").nth(1);
  await amountColumn.getByText(t.fieldOptions, { exact: true }).click();
  await amountColumn
    .getByRole("combobox", { name: t.fieldFormat.label, exact: true })
    .selectOption({ label: t.fieldFormat.kinds.currency });
  const kind = amountColumn.getByRole("combobox", {
    name: t.fieldFormat.label,
    exact: true,
  });
  const code = amountColumn.getByRole("textbox", {
    name: t.fieldFormat.currency,
    exact: true,
  });
  // A partial code stays while it is typed (review of #1019).
  await code.pressSequentially("eu");
  await expect(code).toHaveValue("EU");
  // Another kind and back: the box starts empty again.
  await kind.selectOption({ label: t.fieldFormat.kinds.number });
  await kind.selectOption({ label: t.fieldFormat.kinds.currency });
  await expect(code).toHaveValue("");
  // Another column's box is its own.
  const shareColumn = page.locator(".data-reference-table th").nth(2);
  await shareColumn.getByText(t.fieldOptions, { exact: true }).click();
  const shareKind = shareColumn.getByRole("combobox", {
    name: t.fieldFormat.label,
    exact: true,
  });
  await shareKind.selectOption({ label: t.fieldFormat.kinds.currency });
  await expect(
    shareColumn.getByRole("textbox", {
      name: t.fieldFormat.currency,
      exact: true,
    }),
  ).toHaveValue("");
  await shareKind.selectOption({ label: t.fieldFormat.none });
  await code.fill("EUR");
  await expect(code).toHaveValue("EUR");
  // A partial code is no format: Save stops and says why (review of #1019).
  await code.fill("EU");
  await expect(
    amountColumn.getByText(t.fieldFormat.currencyInvalid, { exact: true }),
  ).toBeVisible();
  let writes = 0;
  const countWrites = (request: {
    url: () => string;
    method: () => string;
  }) => {
    if (request.url().includes("/data/manual") && request.method() !== "GET")
      writes++;
  };
  page.on("request", countWrites);
  await page.getByRole("button", { name: t.saveReference }).click();
  expect(
    await code.evaluate(
      (input) => (input as HTMLInputElement).validationMessage,
    ),
  ).toBe(t.fieldFormat.currencyInvalid);
  await expect(code).toBeFocused();
  expect(writes).toBe(0);
  page.off("request", countWrites);
  await code.fill("EUR");
  await expect(
    amountColumn.getByText(t.fieldFormat.currencyInvalid, { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(
    page.getByRole("button", { name: t.editReference }),
  ).toBeVisible();
  const sources = (await (
    await page.request.get(`${ws}/data/sources`)
  ).json()) as {
    sources: { id: string; fields: { id: string; format?: unknown }[] }[];
  };
  expect(
    sources.sources
      .find((source) => source.id === datasetId)!
      .fields.find((field) => field.id === "amount")!.format,
  ).toEqual({ kind: "currency", currency: "EUR" });

  // ── The Studio: a widget's own percent format over the share ──────────
  const created = (await send(page, "POST", `${ws}/dashboards`, {
    name: "Formats board",
    slides: [
      {
        widgets: [
          widget("Revenue", 0, datasetId, { op: "sum", fieldId: "amount" }),
          widget("Share", 4, datasetId, { op: "avg", fieldId: "share" }),
        ],
      },
    ],
  })) as { dashboard: { id: string } };
  const dashboardId = created.dashboard.id;
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  const tile = (name: string) =>
    page.locator("article.sw-measure").filter({
      has: page.getByRole("heading", { name, exact: true }),
    });
  const revenueText = de ? "1.334,50 EUR" : "1,334.50 EUR";
  const shareText = de ? "25,0%" : "25.0%";
  // The field's format, with no widget format.
  await expect(tile("Revenue").locator(".sw-measure-value")).toHaveText(
    revenueText,
  );
  await expect(tile("Share").locator(".sw-measure-value")).toHaveText(
    de ? "0,25" : "0.25",
  );
  await page.locator('.editor-widget[aria-label*="Share"]').click();
  const formats = page.locator(".measure-formats");
  await formats.getByText(t.dashboard.numberFormats, { exact: true }).click();
  await formats
    .getByRole("combobox", { name: "Share", exact: true })
    .selectOption({ label: t.fieldFormat.kinds.percentRatio });
  await formats
    .getByRole("combobox", { name: t.fieldFormat.decimals, exact: true })
    .selectOption("1");
  await expect(tile("Share").locator(".sw-measure-value")).toHaveText(
    shareText,
  );
  await page.getByRole("button", { name: common.done, exact: true }).click();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: common.save, exact: true }).click();
  expect((await saved).status()).toBe(200);
  const stored = (await (
    await page.request.get(`${ws}/dashboards/${dashboardId}`)
  ).json()) as {
    dashboard: { slides: { widgets: { title: string; options: object }[] }[] };
  };
  expect(
    stored.dashboard.slides[0]!.widgets.find((w) => w.title === "Share")!
      .options,
  ).toMatchObject({
    formats: { v1: { kind: "percent", base: "ratio", decimals: 1 } },
  });

  // ── The saved dashboard ───────────────────────────────────────────────
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await expect(tile("Revenue").locator(".sw-measure-value")).toHaveText(
    revenueText,
  );
  await expect(tile("Share").locator(".sw-measure-value")).toHaveText(
    shareText,
  );
  await page.screenshot({
    path: testInfo.outputPath(`dashboard-${locale}.png`),
    fullPage: true,
  });

  // ── A paired browser screen ───────────────────────────────────────────
  const kioskContext = await browser.newContext({
    locale: de ? "de-DE" : "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  try {
    const kiosk = await kioskContext.newPage();
    await kiosk.goto("/kiosk");
    const code = (await kiosk
      .getByLabel(kioskText.pairingCode)
      .textContent())!.trim();
    await page.goto(`/devices/approve?code=${encodeURIComponent(code)}`);
    await page.locator("#pairing-dashboard").selectOption(dashboardId);
    await page.locator("#pairing-name").fill("Formats");
    await page.getByRole("button", { name: approval }).click();
    await expect(page.getByText("Formats").first()).toBeVisible();
    const screen = (name: string) =>
      kiosk.locator("article.sw-measure").filter({
        has: kiosk.getByRole("heading", { name, exact: true }),
      });
    // A screen speaks the workspace's screen language, not the browser's.
    await expect(screen("Revenue").locator(".sw-measure-value")).toHaveText(
      /^1[.,]334[.,]50 EUR$/,
    );
    await expect(screen("Share").locator(".sw-measure-value")).toHaveText(
      /^25[.,]0%$/,
    );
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
});
