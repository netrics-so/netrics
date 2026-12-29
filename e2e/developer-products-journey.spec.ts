import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { PRESS_SETTLE_MS } from "../apps/web/src/lib/press-gate.ts";
import {
  developerProductsHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { pairScreen } from "./support/pairing.ts";
import { gotoReady, openPage } from "./support/ready.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";
import { templates } from "./support/templates-page.ts";

/*
 * A Developer Portfolio's products (#879; stage 3, plan Task 25), on
 * roles and names: the products table, the product and rename flyouts
 * (URL state, `?product=` and `?rename=`), the one publish question for
 * every ready install, and "Last change", whose rows each settle when
 * their own step does (#1282: every wait below is on one install's row).
 */

/** The longest a dashboard update or publish may take here. */
const UPDATE_MS = 60_000;

const words = (locale: Locale) => {
  const catalog = (
    locale === "de" ? dashboardsDe : dashboardsEn
  ) as typeof dashboardsEn;
  return {
    p: catalog.developerProducts,
    d: catalog.developerTemplate,
    common: (locale === "de" ? commonDe : commonEn)
      .common as typeof commonEn.common,
  };
};

/**
 * Railway, Vercel and HTTP check connections in no project, and App Store
 * and Google Play connections, stored as set up (no network), with their
 * discovered resources and domains (#987): the App Store app's seller
 * website and the Vercel project share focus.app, the health check checks
 * status.focus.app.
 */
async function seed(workspaceId: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const add = async (
      connectorId: string,
      name: string,
      resources: [string, string, string, string[] | null][],
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, ${connectorId}, ${name}, false)
        returning id`;
      for (const [id, resourceName, kind, domains] of resources)
        await sql`insert into connection_resources
            (connection_id, workspace_id, resource_id, name, kind, domains)
          values (${row!.id}, ${workspaceId}, ${id}, ${resourceName}, ${kind},
            ${domains})`;
      return row!.id;
    };
    return {
      railway: await add("railway", "Railway team", [
        ["rw-focus", "focus", "project", null],
        ["rw-blog", "blog", "project", null],
      ]),
      vercel: await add("vercel", "Vercel team", [
        ["prj_focus", "focus-web", "project", ["focus.app"]],
        ["prj_blog", "blog", "project", ["blog.example"]],
      ]),
      checks: await add("http-check", "Uptime", [
        ["chk_status", "Status page", "check", ["status.focus.app"]],
        ["chk_blog", "Blog up", "check", ["blog.example"]],
      ]),
      apple: await add("app-store-connect", "Apple team", [
        ["1001", "Focus", "app", ["focus.app"]],
      ]),
      play: await add("google-play", "Play account", [
        ["com.focus", "Focus", "app", null],
      ]),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** An install through the API, answered 200 (installs wait their turn). */
async function install(
  page: Page,
  workspaceId: string,
  template: "stores" | "developer",
  data: Record<string, unknown>,
): Promise<{ requestId: string; dashboardId: string }> {
  const requestId = randomUUID();
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboard-templates/${template}`,
    {
      headers: { origin: ORIGIN },
      data: { requestId, ...data },
      timeout: 90_000,
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  const { dashboardId } = (await response.json()) as { dashboardId: string };
  return { requestId, dashboardId };
}

/** A workspace with the sources and a Developer Portfolio of all of them. */
async function developerWorkspace(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const connections = await seed(workspaceId);
  const developer = await install(page, workspaceId, "developer", {
    name: "Developer portfolio",
    connections: Object.values(connections),
    links: [],
  });
  return { workspaceId, connections, developer };
}

/** The Developer Portfolio's open update's unpublished drafts. */
async function unpublishedDrafts(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/developer/installs`,
  );
  expect(response.status(), await response.text()).toBe(200);
  const { installs } = (await response.json()) as {
    installs: {
      openUpdate: { drafts: { published: boolean }[] } | null;
    }[];
  };
  return (installs[0]?.openUpdate?.drafts ?? []).filter(
    (draft) => !draft.published,
  ).length;
}

/** The App Portfolio's products, each with its apps' ids. */
async function storeProducts(
  page: Page,
  workspaceId: string,
  requestId: string,
) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/stores/installs/${requestId}/products`,
  );
  expect(response.status(), await response.text()).toBe(200);
  const { products } = (await response.json()) as {
    products: { name: string; apps: { appId: string }[] }[];
  };
  return products
    .map((product) => ({
      name: product.name,
      apps: product.apps.map((app) => app.appId).sort(),
    }))
    .sort((a, b) => a.apps.join().localeCompare(b.apps.join()));
}

/** The slide tabs of the live (not archived) dashboard named `name`. */
async function slides(page: Page, workspaceId: string, name: string) {
  await openPage(page, `/workspaces/${workspaceId}/dashboards`);
  await page
    .getByRole("list")
    .getByRole("link", { name, exact: true })
    .first()
    .click();
  const tabs = page.getByRole("tablist").first().getByRole("tab");
  await expect(tabs.first()).toBeVisible();
  return tabs;
}

/** The products page as the journeys find it, by role and name. */
function productsPage(page: Page, locale: Locale) {
  const { p, d, common } = words(locale);
  const table = page.getByRole("table", { name: p.tableLabel });
  const flyout = page.getByTestId("product-flyout");
  const lastChange = page.getByRole("region", { name: p.lastChange.title });
  return {
    p,
    common,
    table,
    flyout,
    renameFlyout: page.getByTestId("rename-flyout"),
    // The header's Add product (an empty list shows one more below).
    add: page.getByRole("button", { name: p.add, exact: true }).first(),
    row: (name: string) => table.getByRole("row").filter({ hasText: name }),
    /** The row's link: its Change flyout. */
    rowLink: (name: string) =>
      table.getByRole("link", { name: new RegExp(`^${name}`) }),
    menu: (name: string) =>
      table.getByRole("button", {
        name: fill(p.menuLabel, { name }),
        exact: true,
      }),
    source: (connector: keyof typeof d.connectors, name: string) =>
      flyout.getByRole("combobox", {
        name: fill(p.sourceColumn, {
          connector: d.connectors[connector],
          source: name,
        }),
        exact: true,
      }),
    publish: page.getByRole("dialog", { name: p.publish.title }),
    decision: page.getByTestId("products-decision"),
    lastChange,
    /** "Last change"'s line of the install `install`. */
    status: (install: string) =>
      lastChange.getByRole("listitem").filter({ hasText: install }),
  };
}

/** Opens the row menu of `name` and chooses `item`. */
async function rowAction(
  $: ReturnType<typeof productsPage>,
  page: Page,
  name: string,
  item: string,
) {
  const menu = $.menu(name);
  await hydrated(menu);
  await menu.click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** Publish in the one question, once it has been on screen a moment. */
async function publishAll($: ReturnType<typeof productsPage>, page: Page) {
  await expect($.publish).toBeVisible({ timeout: UPDATE_MS });
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.publish
    .getByRole("button", { name: $.p.publish.confirm, exact: true })
    .click();
  await expect($.publish).toHaveCount(0);
}

test("Add product opens the flyout at ?product=new; saving links the resources and the table has the row", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = productsPage(page, locale);
  const { p } = $;
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId, developer } = await developerWorkspace(page, locale);

  // From the Templates index's Installed row to the install's products.
  await gotoReady(page, templatesHref(workspaceId));
  const row = templates(page, locale).rowLink("Developer portfolio");
  await hydrated(row);
  await row.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Developer portfolio" }),
  ).toBeVisible();
  await expect(page.getByText(p.emptyTitle)).toBeVisible();

  await hydrated($.add);
  await $.add.click();
  await expect(page).toHaveURL(/[?&]product=new/);
  await expect($.flyout).toBeVisible();
  // The suggestions come in as the name is typed: by name, and by the
  // App Store app's website domain for the Vercel project and the check.
  await $.flyout
    .getByRole("textbox", { name: p.flyout.projectName, exact: true })
    .fill("Focus");
  await expect($.source("railway", "Railway team")).toContainText("focus");
  await expect($.source("app-store-connect", "Apple team")).toContainText(
    "Focus",
  );
  await expect($.source("vercel", "Vercel team")).toContainText("focus-web");
  await expect($.source("http-check", "Uptime")).toContainText("Status page");
  await expect(
    $.flyout.getByText(p.flyout.suggestedDomain).first(),
  ).toBeVisible();
  // One source left out: None is a choice.
  await choose($.source("google-play", "Play account"), p.noResource);
  await $.flyout
    .getByRole("button", { name: p.flyout.save, exact: true })
    .click();

  await expect($.flyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/product=/);
  // One install ready: the question names it; Not now leaves the update
  // for later, with its link.
  await expect($.publish).toBeVisible({ timeout: UPDATE_MS });
  await expect(
    $.publish.getByRole("region", { name: "Developer portfolio" }),
  ).toBeVisible();
  await $.publish
    .getByRole("button", { name: p.publish.later, exact: true })
    .click();
  await expect($.publish).toHaveCount(0);
  await expect($.status("Developer portfolio")).toContainText(
    p.lastChange.ready,
  );
  // The question is gone: the table is in reach again.
  await expect($.row("Focus")).toContainText("focus-web");
  await expect($.row("Focus")).toContainText("Status page");
  await expect($.row("Focus")).toContainText(p.noResource);

  // The row opens its Change flyout (URL state), and Cancel closes it.
  await hydrated($.rowLink("Focus"));
  await $.rowLink("Focus").click();
  await expect(page).toHaveURL(/[?&]product=[0-9a-f-]{36}/);
  await expect(
    page.getByRole("dialog", {
      name: fill(p.flyout.editTitle, { name: "Focus" }),
    }),
  ).toBeVisible();
  await expect($.source("vercel", "Vercel team")).toContainText("focus-web");
  await $.flyout
    .getByRole("button", { name: $.common.cancel, exact: true })
    .click();
  await expect($.flyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/product=/);

  await expect(
    $.decision.getByRole("link", { name: p.decision.open, exact: true }),
  ).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/dashboards/developer/updates/${developer.requestId}`,
  );
  expect(await unpublishedDrafts(page, workspaceId)).toBeGreaterThan(0);
});

/**
 * The flow of #879 across both templates: the product's apps become one
 * product of the App Portfolio too, so a change prepares two dashboard
 * updates, and the page asks once, naming both, before anything goes on
 * the screens. Then rename and unlink by the row menu, the same way.
 */
test("a change that needs publishing for two installs asks once, in one dialog that names both", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const locale = testInfo.project.name as Locale;
  const $ = productsPage(page, locale);
  const { p, common } = $;
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const connections = await seed(workspaceId);
  const stores = await install(page, workspaceId, "stores", {
    name: "App portfolio",
    connections: [connections.apple, connections.play],
    groups: [],
  });
  const { dashboardId: developerId, requestId: developerRequest } =
    await install(page, workspaceId, "developer", {
      name: "Developer portfolio",
      connections: Object.values(connections),
      links: [],
    });
  const screen = await pairScreen(page, workspaceId, {
    name: "Office TV",
    dashboardId: developerId,
  });
  const products = developerProductsHref(workspaceId, developerRequest);

  await gotoReady(page, products);
  await hydrated($.add);
  await $.add.click();
  await $.flyout
    .getByRole("textbox", { name: p.flyout.projectName, exact: true })
    .fill("Focus");
  await expect($.source("google-play", "Play account")).toContainText("Focus");
  await expect(
    $.flyout.getByRole("checkbox", { name: p.flyout.alsoStores }),
  ).toBeChecked();
  await $.flyout
    .getByRole("button", { name: p.flyout.save, exact: true })
    .click();

  // Each install's line settles on its own.
  await expect($.status("App portfolio")).toContainText(
    fill(p.lastChange.store, { product: "Focus" }),
    { timeout: UPDATE_MS },
  );
  // One question for both, with what publishing changes in each; nothing
  // is on the screens before the owner says so.
  await expect($.publish).toBeVisible({ timeout: UPDATE_MS });
  await expect(
    $.publish.getByRole("region", { name: "Developer portfolio" }),
  ).toContainText("Office TV");
  await expect(
    $.publish.getByRole("region", { name: "App portfolio" }),
  ).toBeVisible();
  await expect(
    $.publish.getByRole("button", { name: p.publish.confirm, exact: true }),
  ).toHaveCount(1);
  expect(await screen()).toBe(developerId);
  expect(await unpublishedDrafts(page, workspaceId)).toBeGreaterThan(0);
  await publishAll($, page);
  await expect($.status("Developer portfolio")).toContainText(
    p.lastChange.onScreens,
    { timeout: UPDATE_MS },
  );
  await expect($.status("App portfolio")).toContainText(
    p.lastChange.onScreens,
    { timeout: UPDATE_MS },
  );
  await expect($.row("Focus")).toContainText("focus-web");
  const shown = await screen();
  expect(shown).not.toBe(developerId);

  const overview = locale === "de" ? "Übersicht" : "Overview";
  await expect(
    await slides(page, workspaceId, "Developer portfolio"),
  ).toHaveText([overview, "Focus"]);
  // The App Portfolio's two Focus apps are one product, one slide.
  const storeTabs = await slides(page, workspaceId, "App portfolio");
  await expect(storeTabs.filter({ hasText: "Focus" })).toHaveCount(1);

  await test.step("Rename by the row menu", async () => {
    await openPage(page, products);
    await rowAction($, page, "Focus", p.rename);
    await expect(page).toHaveURL(/[?&]rename=/);
    const name = $.renameFlyout.getByRole("textbox", {
      name: p.renameFlyout.name,
      exact: true,
    });
    await expect(name).toHaveValue("Focus");
    await name.fill("Focus Pro");
    await $.renameFlyout
      .getByRole("button", { name: p.renameFlyout.save, exact: true })
      .click();
    await expect($.renameFlyout).toHaveCount(0);
    await publishAll($, page);
    await expect($.row("Focus Pro")).toBeVisible();
    await expect($.status("Developer portfolio")).toContainText(
      p.lastChange.onScreens,
      { timeout: UPDATE_MS },
    );
    await expect($.status("App portfolio")).toContainText(
      fill(p.lastChange.store, { product: "Focus Pro" }),
    );
    await expect($.status("App portfolio")).toContainText(
      p.lastChange.onScreens,
      { timeout: UPDATE_MS },
    );
    await expect(
      await slides(page, workspaceId, "Developer portfolio"),
    ).toHaveText([overview, "Focus Pro"]);
    expect(await storeProducts(page, workspaceId, stores.requestId)).toEqual([
      { name: "Focus Pro", apps: ["1001", "com.focus"] },
    ]);
  });
  const showing = await screen();

  await test.step("Unlink asks and removes the row", async () => {
    await openPage(page, products);
    // Cancel sends nothing.
    await rowAction($, page, "Focus Pro", p.unlink);
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText(
      fill(p.unlinkTitle, { name: "Focus Pro" }),
    );
    await question
      .getByRole("button", { name: common.cancel, exact: true })
      .click();
    await expect(question).toHaveCount(0);
    await expect($.row("Focus Pro")).toBeVisible();

    await rowAction($, page, "Focus Pro", p.unlink);
    await question
      .getByRole("button", { name: p.unlinkConfirm, exact: true })
      .click();
    await expect($.status("App portfolio")).toContainText(
      p.lastChange.storeUnlinked,
      { timeout: UPDATE_MS },
    );
    // The App Portfolio's apps are their own products again.
    expect(await storeProducts(page, workspaceId, stores.requestId)).toEqual([
      { name: "Focus", apps: ["1001"] },
      { name: "Focus", apps: ["com.focus"] },
    ]);
    // "Not now": the copies stay ready, the screen keeps what it shows,
    // and each update is a link away.
    await expect($.publish).toBeVisible({ timeout: UPDATE_MS });
    await $.publish
      .getByRole("button", { name: p.publish.later, exact: true })
      .click();
    await expect($.publish).toHaveCount(0);
    await expect($.row("Focus Pro")).toHaveCount(0);
    await expect(page.getByText(p.emptyTitle)).toBeVisible();
    // The last row gone and the question answered, the focus is on what
    // the change did ("Last change"), where the question gives it back.
    await expect(page.locator(":focus")).toContainText(
      p.lastChange.storeUnlinked,
    );
    expect(await screen()).toBe(showing);
    expect(await unpublishedDrafts(page, workspaceId)).toBeGreaterThan(0);
    await expect($.decision.getByRole("link")).toHaveCount(2);
  });
});

test("?product=<unknown> opens nothing and tells it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = productsPage(page, locale);
  const { workspaceId, developer } = await developerWorkspace(page, locale);
  await gotoReady(
    page,
    `${developerProductsHref(workspaceId, developer.requestId)}?product=00000000-0000-4000-8000-00000000dead`,
  );
  await expect(page.getByText($.p.productGone).first()).toBeVisible();
  await expect($.flyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/product=/);
  // A rename of nothing, likewise.
  await gotoReady(
    page,
    `${developerProductsHref(workspaceId, developer.requestId)}?rename=nope`,
  );
  await expect(page.getByText($.p.productGone).first()).toBeVisible();
  await expect($.renameFlyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/rename=/);
});

test("a half-filled flyout, then Back: the leave question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = productsPage(page, locale);
  const { workspaceId, developer } = await developerWorkspace(page, locale);
  await gotoReady(
    page,
    developerProductsHref(workspaceId, developer.requestId),
  );
  await hydrated($.add);
  await $.add.click();
  await expect(page).toHaveURL(/[?&]product=new/);
  const name: Locator = $.flyout.getByRole("textbox", {
    name: $.p.flyout.projectName,
    exact: true,
  });
  await name.fill("Half");

  const question = page.getByRole("alertdialog");
  await page.goBack();
  await expect(question).toContainText($.common.leaveUnsaved);
  // Stay: the flyout and what was typed stay.
  await question
    .getByRole("button", { name: $.common.stay, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  await expect(name).toHaveValue("Half");
  await expect(page).toHaveURL(/[?&]product=new/);

  // Leave: the flyout closes in place, the page stays.
  await page.goBack();
  await question
    .getByRole("button", { name: $.common.leave, exact: true })
    .click();
  await expect($.flyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/product=/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Developer portfolio" }),
  ).toBeVisible();
});
