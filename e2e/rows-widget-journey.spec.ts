import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { screenDe } from "../apps/web/src/messages/screen/de.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";
import { becomeViewer } from "./support/viewer.ts";

const catalogs = (locale: Locale) => {
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn)
    .studio as (typeof studioEn)["studio"];
  const data = (de ? dataDe : dataEn).data as (typeof dataEn)["data"];
  return {
    addType: studio.addMenu.addType,
    rows: data.dashboard.rows,
    numberFormats: data.dashboard.numberFormats,
    source: data.dashboard.table.source,
    applyBeforeSave: data.dashboard.applyBeforeSave,
    builder: data.builder,
    fieldFormat: data.fieldFormat,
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

/** "Add {type, select, … rows {rows} …}" for the rows type. */
const addRowsLabel = (message: string) =>
  message
    .replace(
      /\{type, select,.*\}\}/,
      (select) => /rows \{([^}]*)\}/.exec(select)![1]!,
    )
    .trim();

/** A table's cells, row by row, as the widget shows them. */
const cells = (page: Page, root = page.locator(".sw-rows").first()) =>
  root
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll("td")].map((cell) => cell.textContent),
      ),
    );

/**
 * The rows widget end to end (#948, R2): added in the Studio on a manual
 * table, its columns chosen (a personal one only after the explicit
 * confirmation, which names it), sorted, limited and saved; shown on the
 * dashboard page, on a paired browser screen (the kiosk asks with
 * `features=rows`), and to a viewer through the saved dashboard's route.
 *
 * Pairing is limited per IP (PAIRING_RATE_LIMIT, shared by every journey):
 * this journey removes its pairing row once the screen is paired.
 */
test("a rows widget is added, configured, saved and shown everywhere", async ({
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
    name: "Customers",
    key: "customers",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "name", name: "Name", type: "string", nullable: false },
      {
        id: "email",
        name: "Email",
        type: "string",
        nullable: true,
        classification: "personal",
        retentionDays: 90,
      },
      {
        id: "amount",
        name: "Amount",
        type: "decimal",
        nullable: false,
        unit: "currency",
        currencyField: "cur",
      },
      { id: "cur", name: "Currency", type: "string", nullable: false },
    ],
    rows: [
      {
        id: "c1",
        name: "Ada",
        email: "ada@example.com",
        amount: "12.50",
        cur: "EUR",
      },
      {
        id: "c2",
        name: "Bob",
        email: "bob@example.com",
        amount: "7.00",
        cur: "USD",
      },
      {
        id: "c3",
        name: "Cleo",
        email: "cleo@example.com",
        amount: "30.00",
        cur: "EUR",
      },
    ],
  });
  // A table of personal fields only: switching to it asks first.
  await seedReferenceTable(page, workspaceId, {
    name: "Contacts",
    key: "contacts",
    fields: [
      {
        id: "phone",
        name: "Phone",
        type: "string",
        nullable: false,
        classification: "personal",
        retentionDays: 90,
      },
    ],
    rows: [{ phone: "+49 30 1234" }],
  });
  const created = await page.request.post(`${ws}/dashboards`, {
    headers: { origin: ORIGIN },
    data: { name: "Customers board", slides: [{ widgets: [] }] },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;

  // ── Studio: add on the table, columns, a personal one, sort, limit ────
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await page
    .getByRole("button", { name: addRowsLabel(fill(t.addType, {})) })
    .click();
  const fields = page.locator(".rows-fields");
  await expect(fields).toBeVisible();
  const canvas = page.locator(".sw-rows").first();
  // The first three fields that are not personal; the email is left out.
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "Amount"]);
  await expect(canvas.locator("tbody tr")).toHaveCount(3);
  const column = (number: number) =>
    fields.getByRole("group", {
      name: fill(t.rows.columnNumber, { number }),
      exact: true,
    });
  const fieldOf = (number: number) =>
    column(number).getByRole("combobox", { name: t.rows.field, exact: true });
  // The personal field is marked, and asks before it is shown.
  const personalLabel = fill(t.rows.personalOption, { name: "Email" });
  const dialog = page.getByRole("dialog", { name: t.rows.personalTitle });
  await fieldOf(1).selectOption({ label: personalLabel });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Email");
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(fieldOf(1)).toHaveValue("id");
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "Amount"]);
  await fieldOf(1).selectOption({ label: personalLabel });
  await dialog.getByRole("button", { name: t.rows.personalConfirm }).click();
  await expect(canvas.locator("thead th")).toHaveText([
    "Email",
    "Name",
    "Amount",
  ]);
  await expect(
    fields.getByText(fill(t.rows.personalShown, { names: "Email" })),
  ).toBeVisible();
  // A heading of its own, and the name first.
  await column(2)
    .getByRole("textbox", { name: t.rows.label, exact: true })
    .fill("Customer");
  await column(2)
    .getByRole("button", { name: fill(t.rows.moveUp, { number: 2 }) })
    .click();
  await expect(canvas.locator("thead th")).toHaveText([
    "Customer",
    "Email",
    "Amount",
  ]);
  // A row filter being written, then another source asked for: cancelling
  // its confirmation keeps the source and the pending filter (#948 review).
  await fields
    .getByRole("button", { name: t.rows.addFilter, exact: true })
    .click();
  const condition = fields.getByRole("group", {
    name: fill(t.builder.condition, { number: 1 }),
  });
  await condition
    .getByRole("combobox", { name: t.builder.column, exact: true })
    .selectOption({ label: "Name" });
  const pending = fields.getByText(t.applyBeforeSave, { exact: true });
  await expect(pending).toBeVisible();
  const sourcePicker = fields.getByRole("combobox", {
    name: t.source,
    exact: true,
  });
  const customersSource = await sourcePicker.inputValue();
  await sourcePicker.selectOption({ label: "Contacts" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Phone");
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(sourcePicker).toHaveValue(customersSource);
  await expect(pending).toBeVisible();
  await expect(
    condition.getByRole("combobox", { name: t.builder.column, exact: true }),
  ).toHaveValue("name");
  await expect(canvas.locator("thead th")).toHaveText([
    "Customer",
    "Email",
    "Amount",
  ]);
  await fields
    .getByRole("button", { name: t.rows.discardFilter, exact: true })
    .click();
  await expect(pending).toBeHidden();
  // The largest amounts first, two of them.
  await fields
    .getByRole("combobox", { name: t.rows.sort, exact: true })
    .selectOption({ label: "Amount" });
  await fields
    .getByRole("combobox", { name: t.rows.direction, exact: true })
    .selectOption({ label: t.rows.descending });
  await fields
    .getByRole("spinbutton", { name: t.rows.limit, exact: true })
    .fill("2");
  await expect(canvas.locator("tbody tr")).toHaveCount(2);
  const top = await cells(page);
  expect(top.map((row) => row[0])).toEqual(["Cleo", "Ada"]);
  // Amounts in their own currency, end-aligned.
  expect(top[0]![2]).toMatch(/30[.,]00/);
  expect(top[0]![2]).toContain("EUR");
  await expect(canvas.locator("tbody td.sw-rows-number")).toHaveCount(2);
  await expect(canvas).toContainText(
    fill(t.rows.shownRows, { shown: 2, total: 3 }),
  );
  // The amount's own format (#959): a whole number.
  const formats = fields.locator(".measure-formats");
  await formats.getByText(t.numberFormats, { exact: true }).click();
  await formats
    .getByRole("combobox", { name: "Amount", exact: true })
    .selectOption({ label: t.fieldFormat.kinds.number });
  await formats
    .getByRole("combobox", { name: t.fieldFormat.decimals, exact: true })
    .selectOption("0");
  await expect(
    canvas.locator("tbody tr").first().locator("td").nth(2),
  ).toHaveText("30");
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await saved).status()).toBe(200);
  const stored = (
    (await (
      await page.request.get(`${ws}/dashboards/${dashboardId}`)
    ).json()) as {
      dashboard: {
        slides: Array<{ widgets: Array<{ type: string; binding: unknown }> }>;
      };
    }
  ).dashboard.slides[0]!.widgets[0]!;
  expect(stored.type).toBe("rows");
  expect(stored.binding).toMatchObject({
    source: { table: { ref: datasetId } },
    columns: [
      { id: "name", label: "Customer" },
      { id: "email" },
      { id: "amount", format: { kind: "number", decimals: 0 } },
    ],
    sort: { columnId: "amount", direction: "desc" },
    limit: 2,
    allowPersonal: true,
  });

  // ── The dashboard page ─────────────────────────────────────────────────
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await expect(page.locator(".sw-rows tbody tr")).toHaveCount(2);
  expect((await cells(page)).map((row) => row[1])).toEqual([
    "cleo@example.com",
    "ada@example.com",
  ]);

  // ── A paired browser screen ────────────────────────────────────────────
  const kioskContext = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  try {
    const kiosk = await kioskContext.newPage();
    const asked = kiosk.waitForResponse(
      (response) =>
        response.url().includes("/v1/device/dashboard?") &&
        response.status() === 200,
    );
    await kiosk.goto("/kiosk");
    const code = (await kiosk
      .getByLabel(t.kiosk.pairingCode)
      .textContent())!.trim();
    await page.goto(`/devices/approve?code=${encodeURIComponent(code)}`);
    await page.locator("#pairing-dashboard").selectOption(dashboardId);
    await page.locator("#pairing-name").fill("Customers");
    await page.getByRole("button", { name: t.approval }).click();
    await expect(page.getByText("Customers").first()).toBeVisible();
    const served = await asked;
    expect(served.url()).toContain("features=measure_split,items,state,rows");
    const screen = kiosk.locator(".sw-rows").first();
    await expect(screen.locator("tbody tr")).toHaveCount(2);
    await expect(screen.locator("thead th")).toHaveText([
      "Customer",
      "Email",
      "Amount",
    ]);
    expect((await cells(kiosk, screen)).map((row) => row[0])).toEqual([
      "Cleo",
      "Ada",
    ]);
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

  // ── A viewer reads it through the saved dashboard's route ─────────────
  await becomeViewer(workspaceId);
  const read = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}/data`) &&
      response.request().method() === "POST",
  );
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  expect((await read).status()).toBe(200);
  await expect(page.locator(".sw-rows tbody tr")).toHaveCount(2);
  expect((await cells(page)).map((row) => row[0])).toEqual(["Cleo", "Ada"]);
});
