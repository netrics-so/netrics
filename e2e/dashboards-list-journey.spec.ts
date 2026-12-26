import { expect, test, type Page } from "@playwright/test";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { pauseClockSoon } from "./support/clock.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { clientRendered } from "./support/client-rendered.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { seedScreens } from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";
import { chooseProject } from "./support/switcher.ts";
import { becomeRole } from "./support/viewer.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The Dashboards list (stage 3, plan Task 13; spec "Dashboards", the card
 * grid page): the project's dashboards as cards under filter tiles, a
 * search and "Sort by", all kept in the URL; a search that matches
 * nothing offers Clear filters; Duplicate tells its result with Open; an
 * active project without dashboards names it (Review Focus 3); a viewer
 * sees New dashboard disabled with the reason and menus without
 * Duplicate and Delete (Review Focus 3); the keyboard reaches a card's
 * link, then its menu; an empty workspace offers New dashboard; at 320 px
 * nothing overflows, the long name included (Review Focus 5).
 */

const text = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn)
    .dashboardsPage as typeof dashboardsEn.dashboardsPage;

const LONG =
  "Quarterly revenue by country, region and sales channel for the lobby";

const dashboardsUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/dashboards${query}`;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The `other` branch of a `{count, plural, …}` message, `#` as `count`. */
const otherOf = (message: string, count: number) =>
  /other \{((?:[^{}]|\{[^{}]*\})*)\}/
    .exec(message)![1]!
    .replace("#", String(count));

async function createDashboard(
  page: Page,
  workspaceId: string,
  name: string,
  projectId?: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: { name, ...(projectId ? { projectId } : {}) },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/** Lobby (on two screens), Sales board (on none) and the long-named one. */
async function seed(page: Page, workspaceId: string) {
  await seedScreens(page, workspaceId);
  await createDashboard(page, workspaceId, "Sales board");
  await createDashboard(page, workspaceId, LONG);
}

/**
 * Opens the list and waits for its own render (its relative times follow
 * the browser's clock), not loading.tsx's skeleton that streams first.
 */
async function openList(page: Page, workspaceId: string, query = "") {
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards${query}`);
  await clientRendered(page.getByTestId("content").getByRole("list").last());
}

function list(page: Page, locale: Locale) {
  const t = text(locale);
  const grid = page.getByRole("list", { name: t.list });
  const group = page.getByRole("group", { name: t.tilesLabel });
  return {
    grid,
    cards: grid.getByRole("article"),
    card: (name: string) => grid.getByRole("article", { name, exact: true }),
    link: (name: string) => grid.getByRole("link", { name, exact: true }),
    menu: (name: string) =>
      grid
        .getByRole("article", { name, exact: true })
        .getByRole("button", { name: fill(t.menuLabel, { name }) }),
    tile: (label: string) =>
      group.getByRole("button", { name: new RegExp(`^${escape(label)}`) }),
    search: page.getByRole("searchbox", { name: t.searchLabel }),
    sort: page.getByRole("combobox", { name: t.sortLabel }),
    names: () =>
      grid
        .getByRole("article")
        .evaluateAll((cards) =>
          cards.map((card) => card.querySelector("h3")?.textContent ?? ""),
        ),
  };
}

test("the On screens tile, a search and a sort are in the URL and survive a reload", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await expect($.tile(t.tiles.all)).toHaveAttribute("aria-pressed", "true");
  await expect($.cards).toHaveCount(3);
  // Last changed first: the two made after Lobby.
  expect(await $.names()).toEqual([LONG, "Sales board", "Lobby"]);

  const entries = await page.evaluate(() => history.length);
  await $.tile(t.tiles.onscreens).click();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?show=onscreens"));
  await expect($.cards).toHaveCount(1);
  await expect($.card("Lobby")).toContainText(otherOf(t.card.onScreens, 2));
  // Written in place: no history entry of its own.
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await $.tile(t.tiles.all).click();
  await $.search.fill("board");
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?q=board"));
  await expect($.cards).toHaveCount(1);
  await expect(page.getByRole("search")).toContainText(
    fill(t.countOf, { shown: "1", total: "3" }),
  );
  await $.search.fill("");
  await $.sort.click();
  await page.getByRole("option", { name: t.sort.name }).click();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?sort=name"));
  // Retried: the URL may be written a moment before the grid re-renders.
  await expect.poll($.names).toEqual(["Lobby", LONG, "Sales board"]);

  await $.tile(t.tiles.notshown).click();
  await expect(page).toHaveURL(
    dashboardsUrl(workspaceId, "?sort=name&show=notshown"),
  );
  await page.reload();
  await expect($.tile(t.tiles.notshown)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect($.sort).toContainText(t.sort.name);
  expect(await $.names()).toEqual([LONG, "Sales board"]);
  // Back leaves the list in one press: tiles, search and sort replaced
  // the entry.
  expect(await page.evaluate(() => history.length)).toBe(entries);
});

test("a search with no match offers Clear filters", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await openList(page, workspaceId, "?show=nope");
  const $ = list(page, locale);
  // An unknown tile is All (Review Focus 4).
  await expect($.tile(t.tiles.all)).toHaveAttribute("aria-pressed", "true");
  await $.search.fill("zzz");
  // The unknown tile leaves the URL with the first write.
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?q=zzz"));
  const content = page.getByTestId("content");
  await expect(
    content.getByText(t.filteredTitle, { exact: true }),
  ).toBeVisible();
  await expect($.grid).toHaveCount(0);
  await content.getByRole("button", { name: t.clearFilters }).click();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId));
  await expect($.search).toHaveValue("");
  await expect($.cards).toHaveCount(3);
});

test('Duplicate tells "Duplicated" with Open and the grid has one more card', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await $.menu("Sales board").click();
  await page.getByRole("menuitem", { name: t.menu.duplicate }).click();
  const notice = page
    .getByTestId("notice")
    .filter({ hasText: fill(t.duplicated, { name: "Sales board" }) })
    .locator("visible=true");
  await expect(notice).toBeVisible();
  await expect($.cards).toHaveCount(4);
  await notice.getByRole("button", { name: t.open, exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );
});

test("a notice raised just before TV mode opens in the same tab does not show there", async ({
  page,
}, testInfo) => {
  // A wall screen never shows a notice (lib/screen-surface.ts): the
  // queue still holds "Duplicated" when TV mode opens by a client
  // navigation, and nothing draws it there.
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await page.clock.install();
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await $.menu("Sales board").click();
  await page.getByRole("menuitem", { name: t.menu.duplicate }).click();
  const duplicated = fill(t.duplicated, { name: "Sales board" });
  await expect(
    page.getByTestId("notice").filter({ hasText: duplicated }).first(),
  ).toBeVisible();
  await $.menu("Sales board").click();
  // Time stands still from here: the notice cannot run out on its own
  // while TV mode loads, so only the wall rule can keep it away.
  await pauseClockSoon(page, 100);
  await page.getByRole("menuitem", { name: t.menu.tv }).click();
  await expect(page).toHaveURL(/\/dashboards\/[0-9a-f-]{36}\/tv$/);
  // TV mode's own frame is there (its tiles wait for the clock).
  await expect(page.getByTestId("shell")).toHaveCount(0);
  await expect(page.getByText(duplicated)).toHaveCount(0);
  await expect(page.getByTestId("notice")).toHaveCount(0);
  // And with time running again, the dashboard draws and still no notice.
  await page.clock.resume();
  await expect(page.locator(".studio-header")).toBeVisible();
  await expect(page.getByTestId("notice")).toHaveCount(0);
});

test("an active project without dashboards names the project and offers New dashboard, while All projects lists the others", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const shell = (locale === "de" ? shellDe : shellEn).shell;
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  const project = await page.request.post(
    `/v1/workspaces/${workspaceId}/projects`,
    { headers: { origin: ORIGIN }, data: { name: "Mobile apps" } },
  );
  expect(project.status(), await project.text()).toBe(200);

  await openList(page, workspaceId);
  await chooseProject(page, "Mobile apps");
  const content = page.getByTestId("content");
  const empty = content.getByText(
    fill(t.emptyProject.title, { project: "Mobile apps" }),
    { exact: true },
  );
  await expect(empty).toBeVisible();
  await expect(content.getByText(t.emptyProject.text)).toBeVisible();
  // The header's and the empty state's New dashboard.
  await expect(content.getByRole("link", { name: t.newDashboard })).toHaveCount(
    2,
  );
  await expect(page.getByRole("list", { name: t.list })).toHaveCount(0);

  await chooseProject(page, shell.allProjects);
  await expect(empty).toHaveCount(0);
  await expect(list(page, locale).cards).toHaveCount(3);
});

test("a viewer sees New dashboard disabled with its reason and a menu without Duplicate and Delete", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const hint = (locale === "de" ? workspaceDe : workspaceEn).workspace
    .viewerHint;
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await becomeRole(workspaceId, "viewer");
  await openList(page, workspaceId, "?new=blank");
  const $ = list(page, locale);
  // `?new=blank` opens nothing a viewer may not use, and says why.
  await expect(
    page.getByRole("alert").filter({ hasText: hint.text }),
  ).toBeVisible();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const create = page.getByRole("button", { name: t.newDashboard });
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await create.focus();
  await expect(create).toBeFocused();
  await expect(create).toHaveAccessibleDescription(hint.text);

  await $.menu("Lobby").click();
  await expect(page.getByRole("menuitem")).toHaveText([t.menu.tv]);
  await expect(
    page.getByRole("menuitem", { name: t.menu.duplicate }),
  ).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: t.menu.delete })).toHaveCount(
    0,
  );
});

test("Tab reaches a card's link, then its menu", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await openList(page, workspaceId, "?sort=name");
  const $ = list(page, locale);
  const first = $.link("Lobby");
  // From the search, past "Sort by", to the first card.
  await $.search.focus();
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    if (await first.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(first).toBeFocused();
  await page.keyboard.press("Tab");
  await expect($.menu("Lobby")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect($.link(LONG)).toBeFocused();
  // Enter on a link opens the dashboard.
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );
  await expect(page.getByText(t.filteredTitle)).toHaveCount(0);
});

test("an empty workspace shows the empty state with New dashboard", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  const content = page.getByTestId("content");
  await expect(content.getByText(t.empty.title, { exact: true })).toHaveCount(
    2,
  );
  await expect(content.getByText(t.empty.text)).toBeVisible();
  await expect(page.getByRole("group", { name: t.tilesLabel })).toHaveCount(0);
  const creates = content.getByRole("link", { name: t.newDashboard });
  await expect(creates).toHaveCount(2);
  await hydrated(creates.last());
  // The empty state's opens the create flyout as URL state; Back closes it.
  await creates.last().click();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect(
    page.getByRole("dialog", { name: t.newDashboard }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The old hash is replaced by the flyout's URL.
  await page.goto(`/workspaces/${workspaceId}/dashboards#new-dashboard`);
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect(
    page.getByRole("dialog", { name: t.newDashboard }),
  ).toBeVisible();
});

test("at 320 px nothing overflows", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(page, workspaceId);
  await page.setViewportSize({ width: 320, height: 720 });
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await expect($.cards).toHaveCount(3);
  // The long name keeps one link, whole in its name.
  await expect($.link(LONG)).toHaveCount(1);
  await expect($.menu(LONG)).toBeVisible();
  await expect($.tile(t.tiles.all)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
