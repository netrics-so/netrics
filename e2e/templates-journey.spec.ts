import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import {
  addSourceHref,
  appPortfolioHref,
  dashboardsHref,
  developerProductsHref,
  newDashboardHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { seedBuildWorkspace } from "./visual/build-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The Templates index (stage 3, plan Task 21; spec "Templates"): the menu
 * item opens `…/templates` and stays marked on the template pages below
 * Dashboards; the cards start each template (App Portfolio and Developer
 * Portfolio at their pages, Overview, Brand and Blank in the create
 * flyout, on their own choice); an installed row opens its page and its
 * menu's Review update the update, whose back link returns here. An
 * install list that cannot be read is named, never taken for "nothing
 * installed" (Review Focus 5); a viewer sees the cards disabled with the
 * reason and a menu without Review update (Review Focus 3); a workspace
 * without a store source is told what the App Portfolio needs and led to
 * Add source; the keyboard reaches each card, then each row's link and
 * its menu.
 */

const text = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

const url = (path: string) => `${ORIGIN}${path}`;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function templates(page: Page, locale: Locale) {
  const t = text(locale);
  const p = t.templatesPage;
  const grid = page.getByRole("list", { name: p.start.label });
  const table = page.getByRole("table", { name: p.table.label });
  const titles = {
    stores: t.storeTemplate.title,
    developer: t.developerTemplate.title,
    overview: p.cards.overview.title,
    brand: p.cards.brand.title,
    blank: p.cards.blank.title,
  };
  return {
    p,
    u: t.storeUpdate,
    titles,
    grid,
    table,
    // A card is one link named by its title first (a disabled one is a
    // role="link" without href).
    card: (title: string) =>
      grid.getByRole("link", { name: new RegExp(`^${escape(title)}`) }),
    row: (name: string) => table.getByRole("row", { name: new RegExp(name) }),
    rowLink: (name: string) =>
      table.getByRole("link", { name: new RegExp(`^${escape(name)}`) }),
    rowMenu: (name: string) =>
      table.getByRole("button", { name: fill(p.menuLabel, { name }) }),
  };
}

async function openTemplates(page: Page, workspaceId: string) {
  await gotoReady(page, templatesHref(workspaceId));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/**
 * Makes the Developer Portfolio's install list unreadable for this
 * workspace: an update row whose stored drafts are not a list, which the
 * server's list fails on (503; that one row takes the whole list down:
 * #1306). The App Portfolio's list is untouched.
 */
async function breakDeveloperList(workspaceId: string, requestId: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into data_template_updates
        (workspace_id, request_id, from_version, to_version, decisions,
         drafts, dashboards)
      values (${workspaceId}, ${requestId}, 1, 1, '[]'::jsonb,
        '"unreadable"'::jsonb, '[]'::jsonb)`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("the menu item opens …/templates and is marked current, also on dashboards/stores", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);

  const item = page.getByTestId("nav-templates");
  await item.click();
  await expect(page).toHaveURL(url(templatesHref(workspaceId)));
  await expect(
    page.getByRole("heading", { level: 1, name: t.templatesPage.title }),
  ).toBeVisible();
  await expect(item).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-dashboards")).not.toHaveAttribute(
    "aria-current",
  );

  // The template pages below Dashboards mark Templates, not Dashboards.
  for (const path of [
    appPortfolioHref(workspaceId),
    `/workspaces/${workspaceId}/dashboards/developer`,
  ]) {
    await gotoReady(page, path);
    await expect(item).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("nav-dashboards")).not.toHaveAttribute(
      "aria-current",
    );
  }
});

test("App Portfolio opens its wizard; Blank opens the create flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedBuildWorkspace(page, {
    locale,
    installs: ["stores"],
  });
  const ws = seed.workspaceId;
  await openTemplates(page, ws);
  const $ = templates(page, locale);
  await expect($.grid.getByRole("listitem")).toHaveCount(5);

  // Overview and Brand open the flyout on their own choice, not on Blank.
  await expect($.card($.titles.overview)).toHaveAttribute(
    "href",
    newDashboardHref(ws, "overview"),
  );
  await expect($.card($.titles.brand)).toHaveAttribute(
    "href",
    newDashboardHref(ws, "brand"),
  );
  const flyout = page.getByRole("dialog", {
    name: t.dashboardsPage.newDashboard,
  });
  const choice = (name: string) =>
    flyout.getByRole("radio", { name: new RegExp(`^${escape(name)}`) });
  const c = t.createDashboard.choices;
  for (const [card, chosen, href] of [
    [$.titles.overview, c.overview.title, newDashboardHref(ws, "overview")],
    [$.titles.brand, c.brand.title, newDashboardHref(ws, "brand")],
    [$.titles.blank, c.blank.title, newDashboardHref(ws, "blank")],
  ] as const) {
    await hydrated($.card(card));
    await $.card(card).click();
    await expect(page).toHaveURL(url(href));
    await expect(flyout).toBeVisible();
    await expect(choice(chosen)).toBeChecked();
    await page.goBack();
    await expect(page).toHaveURL(url(templatesHref(ws)));
  }

  await hydrated($.card($.titles.stores));
  await $.card($.titles.stores).click();
  await expect(page).toHaveURL(url(appPortfolioHref(ws)));
  await expect(page.getByTestId("nav-templates")).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("an installed row opens its page; its menu's Review update opens the update", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, {
    locale,
    installs: ["stores", "developer", "update"],
  });
  const ws = seed.workspaceId;
  const names = seed.names;
  await openTemplates(page, ws);
  const $ = templates(page, locale);
  await expect($.table.getByRole("row")).toHaveCount(4);
  await expect($.row(names.installUpdate!)).toContainText($.p.status.update);
  await expect($.row(names.installDeveloper!)).toContainText(
    $.p.status.upToDate,
  );
  // The row that needs the person also stands above the table, in one
  // Banner, with its action as a visible button named with the install.
  const attention = page.getByTestId("install-attention");
  await expect(attention).toHaveCount(1);
  await expect(
    attention.getByRole("link", {
      name: fill($.p.attention.actionLabel, {
        action: $.u.actions.review,
        name: names.installUpdate!,
      }),
    }),
  ).toHaveAttribute(
    "href",
    `/workspaces/${ws}/dashboards/stores/updates/${seed.installs.update!.requestId}`,
  );

  // An App Portfolio's row opens its installed page.
  await hydrated($.rowLink(names.installStores!));
  await $.rowLink(names.installStores!).click();
  await expect(page).toHaveURL(
    url(`/workspaces/${ws}/dashboards/stores?install=${seed.installs.stores!}`),
  );
  await page.goBack();
  await expect(page).toHaveURL(url(templatesHref(ws)));

  // A Developer Portfolio's row opens its products.
  await hydrated($.rowLink(names.installDeveloper!));
  await $.rowLink(names.installDeveloper!).click();
  await expect(page).toHaveURL(
    url(developerProductsHref(ws, seed.installs.developer!)),
  );
  await page.goBack();
  await expect(page).toHaveURL(url(templatesHref(ws)));

  // Review update from the row's menu, and back to Templates.
  const requestId = seed.installs.update!.requestId;
  await hydrated($.rowLink(names.installUpdate!));
  await $.row(names.installUpdate!).hover();
  await $.rowMenu(names.installUpdate!).click();
  await page.getByRole("menuitem", { name: $.u.actions.review }).click();
  await expect(page).toHaveURL(
    url(`/workspaces/${ws}/dashboards/stores/updates/${requestId}`),
  );
  await expect(page.getByTestId("nav-templates")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.getByRole("link", { name: text(locale).storeUpdate.back }).click();
  await expect(page).toHaveURL(url(templatesHref(ws)));
});

test('with the developer list failing (an unreadable update row) the banner says so and "Nothing installed yet" is not shown', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, {
    locale,
    installs: ["developer"],
  });
  const ws = seed.workspaceId;
  await breakDeveloperList(ws, seed.installs.developer!);
  await openTemplates(page, ws);
  const $ = templates(page, locale);

  await expect(page.getByText($.p.unread.developer)).toBeVisible();
  await expect(page.getByText($.p.unread.stores)).toHaveCount(0);
  await expect(page.getByText($.p.empty)).toHaveCount(0);
  await expect($.table).toHaveCount(0);
  // The templates are all still there.
  await expect($.grid.getByRole("listitem")).toHaveCount(5);
  const retry = page.getByRole("button", { name: $.p.retry });
  await expect(retry).toHaveCount(1);
  await hydrated(retry);
  await retry.click();
  await expect(page.getByText($.p.unread.developer)).toBeVisible();
});

test("a viewer sees the install cards disabled with the reason", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, {
    locale,
    installs: ["update"],
    role: "viewer",
  });
  const ws = seed.workspaceId;
  await openTemplates(page, ws);
  const $ = templates(page, locale);

  for (const title of Object.values($.titles)) {
    const card = $.card(title);
    await expect(card).toHaveAttribute("aria-disabled", "true");
    await expect(card).not.toHaveAttribute("href");
    await expect(card).toHaveAccessibleDescription($.p.roleCannot);
  }
  // The installed rows stay; the menu holds only what a viewer may open.
  const name = seed.names.installUpdate!;
  await hydrated($.rowLink(name));
  await $.row(name).hover();
  await $.rowMenu(name).click();
  await expect(page.getByRole("menuitem")).toHaveText([$.p.menu.openDashboard]);
  await page.keyboard.press("Escape");

  // A phone in German: nothing overflows.
  await page.setViewportSize({ width: 320, height: 720 });
  await expectNoHorizontalOverflow(page);

  // The App Portfolio's wizard by its URL: the reason, not a form that
  // fails when sent (plan Task 22), and the way back to Templates.
  await gotoReady(page, appPortfolioHref(ws));
  const states = (locale === "de" ? workspaceDe : workspaceEn).workspace
    .routeStates;
  await expect(
    page.getByRole("heading", { level: 1, name: states.noAccessTitle }),
  ).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(
    page.getByTestId("content").getByRole("link", { name: states.back }),
  ).toHaveAttribute("href", templatesHref(ws));
});

test("a workspace without a source: each card says what it needs and still opens its template, whose first step leads on to add one", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openTemplates(page, workspaceId);
  const $ = templates(page, locale);

  const stores = $.card($.titles.stores);
  await expect(stores).toContainText($.p.cards.needsSource);
  await expect(stores).toContainText($.p.cards.stores.connectFirst);
  await expect(stores).toHaveAttribute("href", appPortfolioHref(workspaceId));
  // Blank needs nothing and starts as ever.
  await expect($.card($.titles.blank)).not.toContainText($.p.cards.needsSource);
  // Nothing is installed: one line, no table.
  await expect(page.getByText($.p.empty)).toBeVisible();
  await expect($.table).toHaveCount(0);

  // The App Portfolio's wizard (plan Task 22): its first step says what
  // it needs, how to come back, and leads on to Add source.
  await hydrated(stores);
  await stores.click();
  await expect(page).toHaveURL(url(appPortfolioHref(workspaceId)));
  const i = t.storeInstall;
  await expect(page.getByText(i.sources.emptyTitle)).toBeVisible();
  await expect(page.getByText(i.sources.emptyText)).toBeVisible();
  // Nothing to continue with: no footer.
  await expect(
    page.getByRole("button", { name: i.footer.continue }),
  ).toHaveCount(0);
  const addSource = page.getByRole("link", { name: i.sources.addSource });
  await expect(addSource).toHaveAttribute("href", addSourceHref(workspaceId));
  await hydrated(addSource);
  await addSource.click();
  await expect(page).toHaveURL(url(addSourceHref(workspaceId)));

  // The Developer Portfolio's page (legacy until Task 23) likewise.
  await openTemplates(page, workspaceId);
  const developer = $.card($.titles.developer);
  await expect(developer).toContainText($.p.cards.needsSource);
  await hydrated(developer);
  await developer.click();
  await expect(page).toHaveURL(
    url(`/workspaces/${workspaceId}/dashboards/developer`),
  );
  await expect(page.getByText(t.developerTemplate.empty)).toBeVisible();
  await expect(
    page.getByRole("link", { name: t.developerTemplate.connect }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/sources`);

  // Overview opens the create flyout on its choice, which offers Add
  // source itself.
  await openTemplates(page, workspaceId);
  const overview = $.card($.titles.overview);
  await expect(overview).toContainText($.p.cards.needsSource);
  await hydrated(overview);
  await overview.click();
  await expect(page).toHaveURL(url(newDashboardHref(workspaceId, "overview")));
  await expect(
    page
      .getByRole("dialog", { name: t.dashboardsPage.newDashboard })
      .getByRole("link", { name: t.createDashboard.addSource }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/connections/new`);
});

test("Tab reaches each card, then each row link and its menu", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, {
    locale,
    installs: ["stores"],
  });
  await openTemplates(page, seed.workspaceId);
  const $ = templates(page, locale);
  const first = $.card($.titles.stores);
  await hydrated(first);
  await hydrated($.rowLink(seed.names.installStores!));
  await first.focus();
  for (const title of [
    $.titles.developer,
    $.titles.overview,
    $.titles.brand,
    $.titles.blank,
  ]) {
    await page.keyboard.press("Tab");
    await expect($.card(title)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect($.rowLink(seed.names.installStores!)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect($.rowMenu(seed.names.installStores!)).toBeFocused();

  // Dashboards' header no longer carries the portfolio links: its menu
  // leads here.
  await gotoReady(page, dashboardsHref(seed.workspaceId));
  const more = page
    .getByTestId("content")
    .getByRole("button", { name: text(locale).dashboardsPage.moreActions })
    .locator("visible=true");
  await more.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    text(locale).dashboardsPage.browseTemplates,
  ]);
  await page.getByRole("menuitem").click();
  await expect(page).toHaveURL(url(templatesHref(seed.workspaceId)));
});
