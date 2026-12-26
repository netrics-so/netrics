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
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { approvePairing, watchPairings } from "./support/pairing.ts";
import { choose, optionsOf } from "./support/select.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";
import {
  addWidget,
  canvasGroup,
  chooseWidgetType,
  inspectorFields,
  openInspectorTab,
  openStudio,
  railSlide,
  studioNotice,
  widgetTypeField,
  widgetTypeLabel,
  dashboardNameField,
  addColumnField,
  addRowsColumn,
  chooseAsking,
  rowsColumnAt,
  rowsColumnField,
  rowsColumns,
  noticeUndo,
  stateText,
} from "./support/studio.ts";
import { becomeViewer } from "./support/viewer.ts";

const catalogs = (locale: Locale) => {
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn)
    .studio as (typeof studioEn)["studio"];
  const data = (de ? dataDe : dataEn).data as (typeof dataEn)["data"];
  return {
    railItem: studio.rail.itemLabel,
    waiting: studio.bar.waiting,
    confirmedSave: studio.session.confirmedSave,
    confirmedCopy: studio.session.confirmedCopy,
    saveCopy: studio.editor.saveCopy,
    rows: data.dashboard.rows,
    numberFormats: data.dashboard.numberFormats,
    source: studio.fields.measure.source,
    applyBeforeSave: data.dashboard.applyBeforeSave,
    discardFilter: data.dashboard.discardFilter,
    manualTable: studio.fields.measure.manual,
    builder: data.builder,
    fieldFormat: data.fieldFormat,
    save: ((de ? commonDe : commonEn).common as (typeof commonEn)["common"])
      .save,
    kiosk: ((de ? screenDe : screenEn).screen as (typeof screenEn)["screen"])
      .kiosk,
  };
};

/** The slide's only widget on the canvas. */
const onlyWidget = (page: Page, locale: Locale) =>
  canvasGroup(page, locale).getByRole("button");

/** A slide's name in the rail starts with its position: "2 of 3: …". */
const slideAt = (t: ReturnType<typeof catalogs>, number: number) =>
  new RegExp(`^${fill(t.railItem.split("{count}")[0]!, { number })}\\d+:`);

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
 * this journey dates its pairing back out of the limit's window once the
 * screen is done (support/pairing.ts).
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
        email: "ada.lovelace.of.the.analytical.engine@example-company.com",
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
        email: "cleo.patra.of.the.nile.delta.archive@example-company.com",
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
  await openStudio(page, workspaceId, dashboardId);
  await addWidget(page, locale, "rows");
  const fields = inspectorFields(page);
  await expect(rowsColumns(page, locale)).toBeVisible();
  const canvas = page.locator(".sw-rows").first();
  // The first three fields that are not personal; the email is left out.
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "Amount"]);
  await expect(canvas.locator("tbody tr")).toHaveCount(3);
  const column = (number: number) => rowsColumnAt(page, locale, number);
  const fieldOf = (number: number) => rowsColumnField(column(number), locale);
  // The personal field is marked, and asks before it is shown.
  const personalLabel = fill(t.rows.personalOption, { name: "Email" });
  const dialog = page.getByRole("dialog", { name: t.rows.personalTitle });
  // Asked from "Add column": the question has the focus; Cancel adds
  // nothing and gives the focus back to "Add column".
  const add = addColumnField(page, locale);
  await chooseAsking(page, add, personalLabel);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "Amount"]);
  // Asked from a column's Field: back on that Field after Cancel.
  await chooseAsking(page, fieldOf(1), personalLabel);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Email");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(fieldOf(1)).toBeFocused();
  await expect(fieldOf(1)).toHaveText("ID");
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "Amount"]);
  await chooseAsking(page, fieldOf(1), personalLabel);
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
  const condition = fields.getByRole("group", {
    name: fill(t.builder.condition, { number: 1 }),
  });
  const conditionColumn = condition.getByRole("combobox", {
    name: t.builder.column,
    exact: true,
  });
  await choose(conditionColumn, "Name");
  const pending = fields.getByText(t.applyBeforeSave, { exact: true });
  await expect(pending).toBeVisible();
  const sourcePicker = fields.getByRole("combobox", {
    name: t.source,
    exact: true,
  });
  await expect(sourcePicker).toContainText("Customers");
  await chooseAsking(page, sourcePicker, `Contacts ${t.manualTable}`);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Phone");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  // Back on the Source that asked.
  await expect(sourcePicker).toBeFocused();
  await expect(sourcePicker).toContainText("Customers");
  await expect(pending).toBeVisible();
  await expect(conditionColumn).toContainText("Name");
  await expect(canvas.locator("thead th")).toHaveText([
    "Customer",
    "Email",
    "Amount",
  ]);
  await fields
    .getByRole("button", { name: t.discardFilter, exact: true })
    .click();
  await expect(pending).toBeHidden();
  // The largest amounts first, two of them.
  await choose(
    fields.getByRole("combobox", { name: t.rows.sort, exact: true }),
    "Amount",
  );
  await fields
    .getByRole("radiogroup", { name: t.rows.direction, exact: true })
    .getByRole("radio", { name: t.rows.descending, exact: true })
    .click();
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
  // The amount's own format (#959): a whole number, in its column.
  await choose(
    column(3).getByRole("combobox", {
      name: t.fieldFormat.label,
      exact: true,
    }),
    t.fieldFormat.kinds.number,
  );
  await choose(
    column(3).getByRole("combobox", {
      name: t.fieldFormat.decimals,
      exact: true,
    }),
    "0",
  );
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
    personalFields: ["email"],
  });

  // ── The dashboard page ─────────────────────────────────────────────────
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await expect(page.locator(".sw-rows tbody tr")).toHaveCount(2);
  expect((await cells(page)).map((row) => row[1])).toEqual([
    "cleo.patra.of.the.nile.delta.archive@example-company.com",
    "ada.lovelace.of.the.analytical.engine@example-company.com",
  ]);

  // ── A paired browser screen ────────────────────────────────────────────
  const kioskContext = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  // Its pairing is dated back once done (support/pairing.ts).
  const pairings = watchPairings(kioskContext);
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
    await approvePairing(page, locale, {
      code,
      dashboardName: "Customers board",
      name: "Customers",
    });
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
    // release() reports its own failure without replacing the journey's.
    try {
      await pairings.release();
    } finally {
      await kioskContext.close();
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

  // ── The scroll view on a phone: the table scrolls sideways ────────────
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await page
    .getByRole("radio", {
      name: locale === "de" ? "Scroll-Ansicht" : "Scroll view",
      exact: true,
    })
    .click();
  const wrapper = page.locator(".scroll-item .sw-rows-scroll");
  await expect(wrapper.locator("tbody tr")).toHaveCount(2);
  // Long addresses make the table wider than the phone: the card stays
  // inside the screen, and its table scrolls sideways, nothing cut.
  const drawn = await wrapper.evaluate((element) => ({
    overflow: getComputedStyle(element).overflowX,
    scrollable: element.scrollWidth > element.clientWidth + 1,
    right: element.getBoundingClientRect().right,
    cut: [...element.querySelectorAll("td, th")].filter(
      (cell) => cell.scrollWidth > cell.clientWidth + 1,
    ).length,
  }));
  expect(drawn.overflow).toBe("auto");
  expect(drawn.scrollable).toBe(true);
  expect(drawn.right).toBeLessThanOrEqual(390);
  expect(drawn.cut).toBe(0);
  // The amounts lie beyond the right edge until scrolled to.
  const amount = wrapper.locator("tbody tr").first().locator("td").last();
  const visible = () =>
    amount.evaluate((cell) => {
      const box = cell.getBoundingClientRect();
      const frame = cell.closest(".sw-rows-scroll")!.getBoundingClientRect();
      return box.left >= frame.left - 1 && box.right <= frame.right + 1;
    });
  expect(await visible()).toBe(false);
  await wrapper.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  expect(await visible()).toBe(true);
});

/**
 * A column whose field became personal after its preparation was
 * published (#948, last review of #1021): the Studio cannot see it in the
 * catalogue, so adding the column asks the server, and the confirmation
 * names it, though another column was confirmed before.
 */
test("a column personal only upstream is confirmed before it is added", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = catalogs(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const headers = { origin: ORIGIN };
  const field = (id: string, personal = false) => ({
    id,
    name: id === "id" ? "ID" : id === "name" ? "Name" : "Email",
    type: "string",
    nullable: id !== "id",
    classification: personal ? "personal" : "internal",
    ...(personal ? { retentionDays: 90 } : {}),
  });
  const people = [
    { id: "p1", name: "Ada", email: "ada@example.com" },
    { id: "p2", name: "Bob", email: "bob@example.com" },
  ];
  const definition = (version: number, fields: object[]) => ({
    key: "people",
    name: "People",
    version,
    mode: "snapshot",
    grain: "one person",
    keyFields: ["id"],
    fields,
  });
  const v1 = await page.request.post(`${ws}/data/manual`, {
    headers,
    data: {
      definition: definition(1, [
        field("id", true),
        field("name"),
        field("email", true),
      ]),
      records: people.map((values) => ({ values })),
    },
  });
  expect(v1.status(), await v1.text()).toBe(200);
  const table = (await v1.json()) as {
    datasetId: string;
    generationId: string;
  };
  const prep = await page.request.post(`${ws}/data/preparations`, {
    headers,
    data: {
      name: "People kept",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: table.datasetId },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["name", "email"],
          },
        ],
        outputs: ["kept"],
      },
    },
  });
  expect(prep.status(), await prep.text()).toBe(200);
  const preparationId = ((await prep.json()) as { preparation: { id: string } })
    .preparation.id;
  const published = await page.request.post(
    `${ws}/data/preparations/${preparationId}/publish`,
    { headers, data: { version: 1 } },
  );
  expect(published.status(), await published.text()).toBe(200);
  const ref = `prepared:${preparationId}:kept`;
  const created = await page.request.post(`${ws}/dashboards`, {
    headers,
    data: {
      name: "People board",
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "People",
              binding: {
                source: { table: { ref } },
                columns: [{ id: "email" }],
                sort: { columnId: "email", direction: "asc" },
                limit: 4,
                exclusions: [],
                personalFields: ["email"],
              },
            },
          ],
        },
        {
          widgets: [
            {
              type: "text",
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              title: null,
              text: "Hello",
              options: { size: "body", align: "start" },
            },
          ],
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboard = (
    (await created.json()) as {
      dashboard: {
        id: string;
        slides: Array<{ widgets: Array<{ id: string }> }>;
      };
    }
  ).dashboard;
  // After publishing, the input drops the name, then brings it back
  // classified personal; the preparation passes it on as it is now.
  const v2 = await page.request.put(`${ws}/data/manual/${table.datasetId}`, {
    headers,
    data: {
      generationId: table.generationId,
      definition: definition(2, [field("id", true), field("email", true)]),
      records: people.map(({ id, email }) => ({ values: { id, email } })),
    },
  });
  expect(v2.status(), await v2.text()).toBe(200);
  const v3 = await page.request.put(`${ws}/data/manual/${table.datasetId}`, {
    headers,
    data: {
      generationId: ((await v2.json()) as { generationId: string })
        .generationId,
      definition: definition(3, [
        field("id", true),
        field("name", true),
        field("email", true),
      ]),
      records: people.map((values) => ({ values })),
    },
  });
  expect(v3.status(), await v3.text()).toBe(200);

  await openStudio(page, workspaceId, dashboard.id);
  await onlyWidget(page, locale).click();
  await expect(rowsColumns(page, locale)).toBeVisible();
  const dialog = page.getByRole("dialog", { name: t.rows.personalTitle });
  const fieldOf = (number: number) =>
    rowsColumnField(rowsColumnAt(page, locale, number), locale);
  // The catalogue (the output as published) does not know the name is
  // personal now: only the server's read can say so.
  expect(
    await optionsOf(
      rowsColumns(page, locale).getByRole("combobox", {
        name: t.rows.add,
        exact: true,
      }),
    ),
  ).toContain("Name");
  const preview = "**/dashboards/data/preview";
  const putDashboard = () =>
    page.waitForResponse(
      (response) =>
        response.url().includes(`/dashboards/${dashboard.id}`) &&
        response.request().method() === "PUT",
    );
  // Add column takes the name. The server cannot be asked (its check
  // fails), so the catalogue's word counts: no question yet. The save is
  // refused and says which widget and field: asked then, naming the name
  // and not the email confirmed before; confirmed, the next save goes
  // through (#948 review).
  await page.route(preview, (route) => route.abort());
  await addRowsColumn(page, locale, "Name");
  await expect(fieldOf(2)).toHaveText("Name");
  await expect(dialog).toBeHidden();
  await page.unroute(preview);
  const refused = putDashboard();
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await refused).status()).toBe(400);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Name");
  await expect(dialog).not.toContainText("Email");
  await dialog.getByRole("button", { name: t.rows.personalConfirm }).click();
  // Not a banner: a notice says what to do (#1035 item 4).
  await expect(studioNotice(page, t.confirmedSave)).toBeVisible();
  // A new rows widget: the only source that needs no confirmation by the
  // catalogue is this output, whose name the server knows is personal.
  // It is asked for first; cancel adds nothing, confirm adds it.
  const add = () => addWidget(page, locale, "rows");
  const placed = canvasGroup(page, locale).getByRole("button");
  await expect(placed).toHaveCount(1);
  await add();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Name");
  await dialog.getByRole("button", { name: t.rows.personalCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(placed).toHaveCount(1);
  await add();
  await dialog.getByRole("button", { name: t.rows.personalConfirm }).click();
  await expect(placed).toHaveCount(2);
  // A slow answer for a slide no longer shown adds nothing, and asks
  // nothing: the addition was for slide 1 (#948 review).
  const slow = async (route: import("@playwright/test").Route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  };
  await page.route(preview, slow);
  await add();
  await railSlide(page, slideAt(t, 2)).click();
  await page.waitForTimeout(2500);
  await expect(dialog).toBeHidden();
  await expect(placed).toHaveCount(1);
  await railSlide(page, slideAt(t, 1)).click();
  await expect(placed).toHaveCount(2);
  // On slide 2, the text widget made rows, then (while the server is slow)
  // a clock: the newer choice wins, and nothing is asked.
  await railSlide(page, slideAt(t, 2)).click();
  await placed.first().click();
  const type = widgetTypeField(page, locale);
  await chooseWidgetType(page, locale, "rows");
  await chooseWidgetType(page, locale, "clock");
  await page.waitForTimeout(2500);
  await expect(dialog).toBeHidden();
  await expect(type).toContainText(widgetTypeLabel(locale, "clock"));
  // On slide 1, the new rows widget gets a column while the server is
  // slow, and is made a measure meanwhile: the late answer leaves the
  // measure as it is (#948 review).
  await railSlide(page, slideAt(t, 1)).click();
  await placed.nth(1).click();
  // Whichever field is left.
  const addColumn = rowsColumns(page, locale).getByRole("combobox", {
    name: t.rows.add,
    exact: true,
  });
  await addColumn.click();
  await page.getByRole("option").first().click();
  await chooseWidgetType(page, locale, "measure");
  await expect(type).toContainText(widgetTypeLabel(locale, "measure"));
  await page.waitForTimeout(2500);
  await expect(dialog).toBeHidden();
  await expect(type).toContainText(widgetTypeLabel(locale, "measure"));
  await page.unroute(preview, slow);
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboard.id}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await saved).status()).toBe(200);
  const stored = (
    (await (
      await page.request.get(`${ws}/dashboards/${dashboard.id}`)
    ).json()) as {
      dashboard: {
        slides: Array<{ widgets: Array<{ type: string; binding: unknown }> }>;
      };
    }
  ).dashboard.slides[0]!.widgets;
  expect(stored).toMatchObject([
    {
      type: "rows",
      binding: {
        columns: [{ id: "email" }, { id: "name" }],
        personalFields: ["email", "name"],
      },
    },
    // A measure's binding, untouched by the rows widget's late answer.
    { type: "measure" },
  ]);
  expect(stored[1]!.binding).not.toHaveProperty("columns");
});

/**
 * Saving while the server's check of a rows widget's columns is held open
 * (#1022): the save, by the button or the keyboard, waits for it and says
 * so, instead of sending the binding before the edit and dropping the
 * edit when its answer lands. And a type change still waiting for its
 * check is dropped once another slide is shown.
 */
test("a save waits for a pending column check, and another slide drops a pending type change", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = catalogs(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Teams",
    key: "teams",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [
      { id: "t1", team: "Red" },
      { id: "t2", team: "Blue" },
    ],
  });
  const created = await page.request.post(`${ws}/dashboards`, {
    headers: { origin: ORIGIN },
    data: {
      name: "Teams board",
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "Teams",
              binding: {
                source: { table: { ref: datasetId } },
                columns: [{ id: "id" }],
                sort: { columnId: "id", direction: "asc" },
                limit: 4,
                exclusions: [],
              },
            },
          ],
        },
        {
          widgets: [
            {
              type: "text",
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              title: null,
              text: "Hello",
              options: { size: "body", align: "start" },
            },
          ],
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboard = (
    (await created.json()) as {
      dashboard: {
        id: string;
        slides: Array<{ widgets: Array<{ id: string }> }>;
      };
    }
  ).dashboard;
  const puts: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PUT" &&
      request.url().includes(`/dashboards/${dashboard.id}`)
    )
      puts.push(request.url());
  });

  await openStudio(page, workspaceId, dashboard.id);
  await onlyWidget(page, locale).click();
  await expect(rowsColumns(page, locale)).toBeVisible();
  const canvas = page.locator(".sw-rows").first();
  await expect(canvas.locator("tbody tr")).toHaveCount(2);
  const fieldOf = (number: number) =>
    rowsColumnField(rowsColumnAt(page, locale, number), locale);

  // An edit to save: column 1's heading.
  await rowsColumnAt(page, locale, 1)
    .getByRole("textbox", { name: t.rows.label, exact: true })
    .fill("Code");
  await expect(canvas.locator("thead th")).toHaveText(["Code"]);
  // The server's checks are held open until released.
  const preview = "**/dashboards/data/preview";
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  const hold = async (route: import("@playwright/test").Route) => {
    if (route.request().postData()?.includes(`"id":"team"`)) held += 1;
    await gate;
    await route.continue().catch(() => {});
  };
  await page.route(preview, hold);

  // Add column: its check is pending, the column not added yet.
  await addRowsColumn(page, locale, "Team");
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(fieldOf(2)).toHaveCount(0);
  // Save, by the keyboard and by the button: it waits, and Save says why
  // (#1035: the start of the check reaches the bar).
  const save = page.getByRole("button", { name: t.save, exact: true });
  await expect(save).toHaveAccessibleDescription(t.waiting);
  await page.keyboard.press("ControlOrMeta+s");
  expect(puts).toEqual([]);
  // Disabled with its reason, it stays focusable and pressable: the press
  // shows the reason and saves nothing (force: Playwright waits for an
  // aria-disabled control to be enabled).
  await save.click({ force: true });
  await expect(save).toHaveAccessibleDescription(t.waiting);
  await page.waitForTimeout(300);
  expect(puts).toEqual([]);
  // The check answers: the column is added, and the save sends it.
  release();
  await page.unroute(preview, hold);
  await expect(fieldOf(2)).toHaveText("Team");
  await expect(canvas.locator("thead th")).toHaveText(["Code", "Team"]);
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboard.id}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await saved).status()).toBe(200);
  const stored = async () =>
    (
      (await (
        await page.request.get(`${ws}/dashboards/${dashboard.id}`)
      ).json()) as {
        dashboard: {
          slides: Array<{
            widgets: Array<{ type: string; binding?: unknown }>;
          }>;
        };
      }
    ).dashboard.slides;
  expect((await stored())[0]!.widgets[0]!.binding).toMatchObject({
    columns: [{ id: "id", label: "Code" }, { id: "team" }],
  });

  // Slide 2: the text widget made a rows widget while the check is held,
  // then slide 1 shown. The late answer changes nothing.
  // The type change's check: a rows binding on the table, as the probe
  // sends it (without saved field types, which the canvas's read of the
  // saved widget on slide 1 has). Only it is held.
  const isTypeProbe = (request: import("@playwright/test").Request) => {
    const body = request.postDataJSON() as {
      rows?: Array<{ binding?: { source?: unknown; fieldTypes?: unknown } }>;
    } | null;
    const binding = body?.rows?.[0]?.binding;
    return (
      binding !== undefined &&
      JSON.stringify(binding.source) ===
        JSON.stringify({ table: { ref: datasetId } }) &&
      binding.fieldTypes === undefined
    );
  };
  let releaseType!: () => void;
  const typeGate = new Promise<void>((resolve) => (releaseType = resolve));
  let typeProbe: import("@playwright/test").Request | undefined;
  const holdType = async (route: import("@playwright/test").Route) => {
    if (!typeProbe && isTypeProbe(route.request())) {
      typeProbe = route.request();
      await typeGate;
    }
    await route.continue().catch(() => {});
  };
  await railSlide(page, slideAt(t, 2)).click();
  await onlyWidget(page, locale).click();
  const type = widgetTypeField(page, locale);
  await expect(type).toContainText(widgetTypeLabel(locale, "text"));
  await page.route(preview, holdType);
  await chooseWidgetType(page, locale, "rows");
  await expect.poll(() => typeProbe !== undefined).toBe(true);
  await railSlide(page, slideAt(t, 1)).click();
  await expect(type).toBeHidden();
  // Moot now: the held check no longer holds a save up, though its
  // answer has not come yet (#1022). (An edit to save: Cmd/Ctrl+S saves
  // nothing clean, as Save's reason says.)
  await openInspectorTab(page, locale, "dashboard");
  await dashboardNameField(page, locale).fill("Teams board, checked");
  const before = puts.length;
  const savedMeanwhile = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboard.id}`) &&
      response.request().method() === "PUT",
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await savedMeanwhile).status()).toBe(200);
  expect(puts.length).toBe(before + 1);
  // The answer comes, and is handled (two frames for React to commit).
  releaseType();
  await (await typeProbe!.response())?.finished();
  await page.unroute(preview, holdType);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await railSlide(page, slideAt(t, 2)).click();
  await onlyWidget(page, locale).click();
  await expect(type).toContainText(widgetTypeLabel(locale, "text"));
  await expect(page.locator(".sw-rows")).toHaveCount(0);
});

/**
 * A copy after a conflict is checked like a save (#1022): a rows widget
 * whose personal field is not confirmed is refused, and the Studio asks
 * for the field, as it does for a save; confirmed, the copy goes through.
 */
test("saving a copy asks for an unconfirmed personal field", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = catalogs(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Members",
    key: "members",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "name",
        name: "Name",
        type: "string",
        nullable: false,
        classification: "personal",
        retentionDays: 90,
      },
    ],
    rows: [{ id: "m1", name: "Ada" }],
  });
  const created = await page.request.post(`${ws}/dashboards`, {
    headers: { origin: ORIGIN },
    data: {
      name: "Members board",
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "Members",
              binding: {
                source: { table: { ref: datasetId } },
                columns: [{ id: "id" }, { id: "name" }],
                sort: { columnId: "id", direction: "asc" },
                limit: 4,
                exclusions: [],
                personalFields: ["name"],
              },
            },
          ],
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    // As stored without its confirmation (an older editor's widget): an
    // unrelated save does not check it again, a copy does.
    await sql`update dashboard_widgets
      set model_binding = model_binding - 'personalFields'
      where workspace_id = ${workspaceId} and dashboard_id = ${dashboardId}`;
    await openStudio(page, workspaceId, dashboardId);
    await expect(canvasGroup(page, locale).getByRole("button")).toHaveCount(1);
    // Someone else saves meanwhile.
    await sql`update dashboards set version = version + 1
      where workspace_id = ${workspaceId} and id = ${dashboardId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  // An edit here (a clock), saved: the conflict.
  await addWidget(page, locale, "clock");
  await expect(canvasGroup(page, locale).getByRole("button")).toHaveCount(2);
  const conflict = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: t.save, exact: true }).click();
  expect((await conflict).status()).toBe(409);
  // Mine as a copy: refused for the name, which is asked for.
  const copy = page.getByRole("button", { name: t.saveCopy, exact: true });
  const refused = page.waitForResponse(
    (response) =>
      response.url().endsWith(`${ws}/dashboards`) &&
      response.request().method() === "POST",
  );
  await copy.click();
  expect((await refused).status()).toBe(400);
  const dialog = page.getByRole("dialog", { name: t.rows.personalTitle });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Name");
  await dialog.getByRole("button", { name: t.rows.personalConfirm }).click();
  await expect(studioNotice(page, t.confirmedCopy)).toBeVisible();
  // Again: the copy goes through, with the field confirmed.
  const copied = page.waitForResponse(
    (response) =>
      response.url().endsWith(`${ws}/dashboards`) &&
      response.request().method() === "POST",
  );
  await copy.click();
  const response = await copied;
  expect(response.status()).toBe(200);
  const made = (
    (await response.json()) as {
      dashboard: {
        slides: Array<{ widgets: Array<{ type: string; binding?: unknown }> }>;
      };
    }
  ).dashboard.slides[0]!.widgets.find((widget) => widget.type === "rows");
  expect(made?.binding).toMatchObject({ personalFields: ["name"] });
});

/**
 * A rows widget's Data tab by keyboard alone (web UI redesign, stage 5,
 * Task 16): Add column takes a field from its list by keys and puts the
 * focus on the new column's field; Shift+Tab reaches the column's buttons;
 * Move up keeps the focus on the moved column (on Move down once Move up
 * is disabled); Remove asks nothing, says so with Undo and puts the focus
 * on the next column's field; Sort by, Order and Rows answer their keys.
 */
test("a rows widget's columns, sort and rows work by keyboard alone", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = catalogs(locale);
  const own = (
    (locale === "de" ? studioDe : studioEn)
      .studio as (typeof studioEn)["studio"]
  ).fields.rows;
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Places",
    key: "places",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "name", name: "Name", type: "string", nullable: false },
      { id: "city", name: "City", type: "string", nullable: false },
    ],
    rows: [
      { id: "p1", name: "Ada", city: "Berlin" },
      { id: "p2", name: "Bob", city: "Paris" },
      { id: "p3", name: "Cleo", city: "Rome" },
    ],
  });
  const created = await page.request.post(`${ws}/dashboards`, {
    headers: { origin: ORIGIN },
    data: {
      name: "Places board",
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "Places",
              binding: {
                source: { table: { ref: datasetId } },
                columns: [{ id: "id" }, { id: "name" }],
                sort: { columnId: "id", direction: "asc" },
                limit: 10,
                exclusions: [],
              },
            },
          ],
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  const widget = canvasGroup(page, locale).getByRole("button").first();
  await widget.focus();
  await page.keyboard.press("Enter");
  const columns = rowsColumns(page, locale);
  await expect(columns).toBeVisible();
  const canvas = page.locator(".sw-rows").first();
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name"]);
  const column = (number: number) => rowsColumnAt(page, locale, number);
  const button = (name: string, number: number) =>
    columns.getByRole("button", { name: fill(name, { number }), exact: true });

  // Add column, reached by Tab from the last column's Heading: Enter
  // opens its list with the search, keys choose City.
  const add = addColumnField(page, locale);
  const heading = (number: number) =>
    column(number).getByRole("textbox", { name: t.rows.label, exact: true });
  await heading(2).focus();
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: own.fieldSearch, exact: true }),
  ).toBeFocused();
  await page.keyboard.type("Cit");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name", "City"]);
  // The new column's field has the focus.
  const cityField = rowsColumnField(column(3), locale);
  await expect(cityField).toHaveText("City");
  await expect(cityField).toBeFocused();

  // Back to its buttons: Remove, Move down (disabled, still a stop with
  // its reason), Move up.
  await page.keyboard.press("Shift+Tab");
  await expect(button(t.rows.remove, 3)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  const lastDown = button(t.rows.moveDown, 3);
  await expect(lastDown).toBeFocused();
  await expect(lastDown).toHaveAttribute("aria-disabled", "true");
  await expect(lastDown).toHaveAccessibleDescription(own.lastColumn);
  await page.keyboard.press("Shift+Tab");
  await expect(button(t.rows.moveUp, 3)).toBeFocused();

  // Move up twice: the focus stays with City, then goes to its Move down.
  await page.keyboard.press("Enter");
  await expect(canvas.locator("thead th")).toHaveText(["ID", "City", "Name"]);
  await expect(button(t.rows.moveUp, 2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(canvas.locator("thead th")).toHaveText(["City", "ID", "Name"]);
  await expect(button(t.rows.moveDown, 1)).toBeFocused();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Remove: nothing asked, a notice with Undo, the focus on the next
  // column's field.
  await page.keyboard.press("Tab");
  await expect(button(t.rows.remove, 1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(canvas.locator("thead th")).toHaveText(["ID", "Name"]);
  await expect(
    studioNotice(page, fill(own.columnRemoved, { name: "City" })),
  ).toBeVisible();
  const idField = rowsColumnField(column(1), locale);
  await expect(idField).toHaveText("ID");
  await expect(idField).toBeFocused();
  // Undo, once, by keys: City is back in its place.
  const undo = noticeUndo(page, locale);
  await undo.focus();
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(canvas.locator("thead th")).toHaveText(["City", "ID", "Name"]);
  await expect(undo).toHaveCount(0);

  // Every field is a column again: no "Add column", a line says why.
  await expect(add).toHaveCount(0);
  await expect(
    columns.getByText(own.everyField, { exact: true }),
  ).toBeVisible();

  // Sort by, reached by Tab from the last column's Heading: Name by
  // keys; the focus stays on the list's button.
  const sort = inspectorFields(page).getByRole("combobox", {
    name: t.rows.sort,
    exact: true,
  });
  await heading(3).focus();
  await page.keyboard.press("Tab");
  await expect(sort).toBeFocused();
  await page.keyboard.press("Enter");
  // The list is open with the chosen column in focus, then the arrow.
  await expect(
    page.getByRole("listbox").getByRole("option", { name: "ID", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(sort).toHaveText("Name");
  await expect(sort).toBeFocused();
  // Order: Tab reaches the chosen one; the arrow takes Descending.
  await page.keyboard.press("Tab");
  const order = inspectorFields(page).getByRole("radiogroup", {
    name: t.rows.direction,
    exact: true,
  });
  const ascending = order.getByRole("radio", { name: t.rows.ascending });
  const descending = order.getByRole("radio", { name: t.rows.descending });
  await expect(ascending).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(descending).toBeFocused();
  await expect(descending).toBeChecked();
  await expect(canvas.locator("tbody tr").first()).toContainText("Cleo");
  // Rows: Tab to it; Home is the least, ArrowUp one more.
  await page.keyboard.press("Tab");
  const limit = inspectorFields(page).getByRole("spinbutton", {
    name: t.rows.limit,
    exact: true,
  });
  await expect(limit).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await expect(limit).toHaveValue("2");
  await expect(canvas.locator("tbody tr")).toHaveCount(2);
});
