import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import {
  installedAppPortfolioHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, type Locale } from "./support/labels.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { installWithConnections, ownerUrl } from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;
const commonText = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;

// A 1×1 PNG, stored as the App Store app's icon.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type Products = {
  products: {
    productId: string;
    pricing: string;
    paid: boolean;
    website: { projectId: string; name: string } | null;
  }[];
};
async function productsOf(page: Page, workspaceId: string, requestId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/stores/installs/${requestId}/products`,
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as Products).products;
}

/** The App Store app "Focus" of the install's Apple source. */
async function seedFocus(workspaceId: string, appleId: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`insert into connection_resources
        (connection_id, workspace_id, resource_id, name, kind)
      values (${appleId}, ${workspaceId}, '1001', 'Focus', 'app')`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The installed page's tabs and the controls the journeys use. */
function installedPage(page: Page, locale: Locale) {
  const { installedPortfolio: p, storeTemplate: s } = catalog(locale);
  const tabs = page.getByRole("navigation", { name: p.tabsLabel });
  const table = page.getByRole("table", { name: p.identity.table });
  return {
    p,
    s,
    tab: (name: keyof typeof p.tabs) =>
      tabs.getByRole("link", { name: p.tabs[name], exact: true }),
    table,
    pricing: (app: string) =>
      page.getByRole("combobox", {
        name: fill(p.identity.pricingOf, { name: app }),
      }),
    website: (app: string) =>
      page.getByRole("combobox", {
        name: fill(p.identity.websiteOf, { name: app }),
      }),
    row: (app: string) =>
      table.getByRole("row").filter({
        has: page.getByRole("cell").getByText(app, { exact: true }),
      }),
    box: (source: string) =>
      page.getByRole("checkbox", { name: new RegExp(`^${source}`) }),
  };
}

/**
 * App identity of a template dashboard (#708), in English and German, on
 * the Identity tab of the installed page: each app shows its stored App
 * Store icon and starts at automatic paid or free (free: no proceeds yet)
 * without a website. The customer sets one app to paid and links the
 * other to a Vercel Web Analytics project; both are saved without a
 * review.
 */
test("a customer sets an app to paid and links a website", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const resource = (connectionId: string, id: string, name: string) =>
      sql`insert into connection_resources
          (connection_id, workspace_id, resource_id, name, kind)
        values (${connectionId}, ${workspaceId}, ${id}, ${name}, 'app')`;
    await resource(connections.apple, "1001", "Focus");
    await resource(connections.play, "com.timer", "Timer");
    const [vercel] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'vercel', 'Websites', false)
      returning id`;
    await sql`insert into connection_resources
        (connection_id, workspace_id, resource_id, name, kind)
      values (${vercel!.id}, ${workspaceId}, 'prj_timer', 'timer.example', 'project')`;
    await sql`insert into workspace_images
        (workspace_id, name, content_type, bytes, width, height, sha256,
         content, origin, connection_id, resource_id)
      values (${workspaceId}, 'Focus icon', 'image/png', ${PNG.length}, 1, 1,
        ${createHash("sha256").update(PNG).digest("hex")}, ${PNG},
        'resource_icon', ${connections.apple}, '1001')`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto(
    installedAppPortfolioHref(workspaceId, requestId, "identity"),
  );
  await expect($.tab("identity")).toHaveAttribute("aria-current", "page");
  await expect($.table).toBeVisible();
  await expect($.row("Focus").locator("img")).toHaveAttribute(
    "src",
    /\/images\//,
  );
  // No icon stored for the Play app: it offers to get one.
  await expect(
    $.row("Timer").getByRole("button", { name: $.s.useIcon }),
  ).toBeVisible();
  await expect($.pricing("Focus")).toHaveText($.s.pricingAutoFree);

  const save = page.getByRole("button", { name: $.p.identity.save });
  await expect(save).toBeDisabled();
  await hydrated($.pricing("Focus"));
  await choose($.pricing("Focus"), $.s.pricingPaid);
  await choose($.website("Timer"), "timer.example", "Websites");
  await save.click();
  await expect(
    page.getByRole("status").filter({ hasText: $.p.identity.saved }),
  ).toBeVisible();
  await expect(save).toBeDisabled();

  const products = await productsOf(page, workspaceId, requestId);
  const of = (id: string) => products.find((p) => p.productId === id)!;
  expect(of(`${connections.apple}:1001`)).toMatchObject({
    pricing: "paid",
    paid: true,
    website: null,
  });
  expect(of(`${connections.play}:com.timer`)).toMatchObject({
    pricing: "auto",
    paid: false,
    website: { projectId: "prj_timer", name: "timer.example" },
  });

  // After a reload the saved choices are what the screen shows.
  await page.reload();
  await expect($.pricing("Focus")).toHaveText($.s.pricingPaid);
  await expect($.website("Timer")).toHaveText("timer.example");
});

/**
 * Each tab holds its own draft (Review Focus 1): unsaved identity choices,
 * then the Apps tab, asks first. Stay keeps the choices on the Identity
 * tab; Leave drops them and shows Apps, nothing saved.
 */
test("unsaved identity choices, then the Apps tab: the leave question; Stay keeps the choices; Leave drops them and shows Apps", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const common = commonText(locale);
  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(dialog.type());
    void dialog.dismiss();
  });

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  await seedFocus(workspaceId, connections.apple);
  const identity = installedAppPortfolioHref(
    workspaceId,
    requestId,
    "identity",
  );
  await page.goto(identity);
  await hydrated($.pricing("Focus"));
  await choose($.pricing("Focus"), $.s.pricingFree);

  const question = page.getByRole("alertdialog", { name: $.p.unsaved });
  await hydrated($.tab("apps"));
  await $.tab("apps").click();
  await expect(question).toHaveCount(1);
  const stay = question.getByRole("button", { name: common.stay, exact: true });
  await expect(stay).toBeFocused();
  await stay.click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(identity);
  await expect($.pricing("Focus")).toHaveText($.s.pricingFree);

  await $.tab("apps").click();
  await expect(question).toHaveCount(1);
  await question
    .getByRole("button", { name: common.leave, exact: true })
    .click();
  await expect(page).toHaveURL(
    installedAppPortfolioHref(workspaceId, requestId),
  );
  await expect($.tab("apps")).toHaveAttribute("aria-current", "page");
  await expect($.box("Second Play")).toBeVisible();
  // Nothing was saved, and back on Identity the choice is gone.
  const products = await productsOf(page, workspaceId, requestId);
  expect(
    products.find((p) => p.productId === `${connections.apple}:1001`),
  ).toMatchObject({ pricing: "auto" });
  await $.tab("identity").click();
  await expect(page).toHaveURL(identity);
  await expect($.pricing("Focus")).toHaveText($.s.pricingAutoFree);
  expect(native).toEqual([]);
});

/**
 * The tabs save on their own: identity saved on its tab stays when the
 * apps change afterwards on the Apps tab (no question on the way: the
 * Identity tab was clean), through to the update page.
 */
test("a saved identity survives a scope change made afterwards on the Apps tab", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const { storeUpdate: u } = catalog(locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  await seedFocus(workspaceId, connections.apple);

  await page.goto(
    installedAppPortfolioHref(workspaceId, requestId, "identity"),
  );
  await hydrated($.pricing("Focus"));
  await choose($.pricing("Focus"), $.s.pricingFree);
  await page.getByRole("button", { name: $.p.identity.save }).click();
  await expect(
    page.getByRole("status").filter({ hasText: $.p.identity.saved }),
  ).toBeVisible();

  await $.tab("apps").click();
  await expect(page).toHaveURL(
    installedAppPortfolioHref(workspaceId, requestId),
  );
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await hydrated($.box("Second Play"));
  await $.box("Second Play").check();
  await page.getByRole("button", { name: $.p.apps.review }).click();
  await expect(
    page.getByRole("heading", { name: $.p.apps.reviewTitle }),
  ).toBeVisible();
  await page.getByRole("button", { name: u.apply }).click();
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
  const products = await productsOf(page, workspaceId, requestId);
  expect(
    products.find((p) => p.productId === `${connections.apple}:1001`),
  ).toMatchObject({ pricing: "free" });
});

/** A tab typed by hand that names none shows Apps (Review Focus 4). */
test("?tab=nope shows Apps", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId } = await installWithConnections(page, workspaceId);

  await page.goto(
    `${installedAppPortfolioHref(workspaceId, requestId)}&tab=nope`,
  );
  await expect($.tab("apps")).toHaveAttribute("aria-current", "page");
  await expect($.tab("identity")).not.toHaveAttribute("aria-current", "page");
  await expect($.box("Apple team")).toBeChecked();
  await expect($.box("Second Play")).not.toBeChecked();
  await expect(
    page.getByRole("heading", { level: 1, name: "App portfolio" }),
  ).toBeVisible();
});

/**
 * When app identity cannot be read (more website projects than the
 * workspace's row limit), the Identity tab says so under the tabs, at
 * heading level 2; the Apps tab still changes the apps.
 */
test("Identity failing to load shows its error under the tabs and Apps still saves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const { storeUpdate: u } = catalog(locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId } = await installWithConnections(page, workspaceId);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [vercel] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'vercel', 'Websites', false)
      returning id`;
    for (const index of [1, 2, 3, 4, 5])
      await sql`insert into connection_resources
          (connection_id, workspace_id, resource_id, name, kind)
        values (${vercel!.id}, ${workspaceId}, ${"prj_" + index},
          ${"site" + index + ".example"}, 'project')`;
    await sql`select admin_set_data_policy(${workspaceId}::uuid,
      ${sql.json({ queryRows: 3 })})`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto(
    installedAppPortfolioHref(workspaceId, requestId, "identity"),
  );
  await expect(
    page.getByRole("heading", { level: 2, name: $.p.loadFailed.identity }),
  ).toBeVisible();
  await expect(page.getByText($.p.tooLarge)).toBeVisible();
  await expect($.table).toHaveCount(0);
  // The tabs stay, and the Apps tab works.
  await hydrated($.tab("apps"));
  await $.tab("apps").click();
  await hydrated($.box("Second Play"));
  await $.box("Second Play").check();
  await page.getByRole("button", { name: $.p.apps.review }).click();
  await expect(
    page.getByRole("heading", { name: $.p.apps.reviewTitle }),
  ).toBeVisible();
  await page.getByRole("button", { name: u.apply }).click();
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
});

/**
 * Each tab's form has its own leave guard (#723): leaving by a link in the
 * app asks once while the tab shown has unsaved changes, in the app's own
 * dialog (#798), and not at all without any.
 */
test("leaving a tab with unsaved changes asks once", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const common = commonText(locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  await seedFocus(workspaceId, connections.apple);

  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(dialog.type());
    void dialog.dismiss();
  });
  // A destructive question: an alert dialog (the Modal of @netrics/ui).
  const question = page.getByRole("alertdialog", { name: $.p.unsaved });
  const leave = async (tab: "apps" | "identity" | null) => {
    await page.goto(
      installedAppPortfolioHref(workspaceId, requestId, tab ?? "apps"),
    );
    if (tab === "identity") {
      await hydrated($.pricing("Focus"));
      await choose($.pricing("Focus"), $.s.pricingFree);
    } else {
      await hydrated($.box("Second Play"));
      if (tab === "apps") await $.box("Second Play").check();
    }
    const link = page
      .getByRole("navigation", { name: $.p.breadcrumbLabel })
      .getByRole("link", { name: $.p.templates, exact: true });
    await link.click();
    if (tab) {
      // One question, on Stay: staying keeps the page and its changes.
      await expect(question).toHaveCount(1);
      const stay = question.getByRole("button", {
        name: common.stay,
        exact: true,
      });
      await expect(stay).toBeFocused();
      await stay.click();
      await expect(question).toHaveCount(0);
      await expect(page).toHaveURL(/install=/);
      await link.click();
      await expect(question).toHaveCount(1);
      await question
        .getByRole("button", { name: common.leave, exact: true })
        .click();
    }
    // Without changes nothing asks: the link leaves at once.
    await expect(page).toHaveURL(templatesHref(workspaceId));
    await expect(question).toHaveCount(0);
  };

  await leave(null);
  await leave("identity");
  await leave("apps");
  expect(native).toEqual([]);
});

/**
 * Browser Back with unsaved work on a tab (Review Focus 1): it asks; Stay
 * keeps the tab and its draft; Leave leaves the page (past its tab
 * states), here to Templates, where the reader came from.
 */
test("browser Back with unsaved identity choices asks; Stay keeps them; Leave leaves the page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = installedPage(page, locale);
  const common = commonText(locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  await seedFocus(workspaceId, connections.apple);
  await page.goto(templatesHref(workspaceId));
  const identity = installedAppPortfolioHref(
    workspaceId,
    requestId,
    "identity",
  );
  await page.goto(identity);
  await hydrated($.pricing("Focus"));
  await choose($.pricing("Focus"), $.s.pricingFree);

  const question = page.getByRole("alertdialog", { name: $.p.unsaved });
  await page.goBack();
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: common.stay, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(identity);
  await expect($.tab("identity")).toHaveAttribute("aria-current", "page");
  await expect($.pricing("Focus")).toHaveText($.s.pricingFree);

  await page.goBack();
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: common.leave, exact: true })
    .click();
  await expect(page).toHaveURL(templatesHref(workspaceId));
});
