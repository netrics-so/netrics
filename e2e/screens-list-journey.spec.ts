import { expect, test, type Page } from "@playwright/test";

import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { SCREEN_NAMES, seedScreens } from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeRole } from "./support/viewer.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The Screens list (stage 3, plan Task 10; spec "Screens"): the
 * workspace's screens under filter tiles (All, Online, Offline, Revoked)
 * and a search, both kept in the URL. An unknown `?show=` is All (Review
 * Focus 4); a search that matches nothing offers Clear filters; a member
 * without `devices:manage` sees Pair screen disabled with its reason and
 * no Revoke, one without `devices:view` the no-access state (Review Focus
 * 3); without screens the empty state offers Pair screen; the keyboard
 * reaches a row's link, then its menu; a phone row is name and menu with
 * the status under the name.
 */

const text = (locale: Locale) =>
  (locale === "de" ? screensDe : screensEn).screens as typeof screensEn.screens;
const workspace = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;

const screensUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/screens${query}`;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function list(page: Page, locale: Locale) {
  const t = text(locale);
  const table = page.getByRole("table", { name: t.tableLabel });
  const group = page.getByRole("group", { name: t.tilesLabel });
  const link = (name: string) =>
    page.getByRole("link", { name: new RegExp(`^${escape(name)}`) });
  return {
    table,
    rows: table.getByRole("row").filter({ has: page.getByRole("link") }),
    row: (name: string) => table.getByRole("row").filter({ has: link(name) }),
    link: (name: string) =>
      table.getByRole("link", { name: new RegExp(`^${escape(name)}`) }),
    tile: (label: string) =>
      group.getByRole("button", { name: new RegExp(`^${escape(label)}`) }),
    search: page.getByRole("searchbox", { name: t.searchLabel }),
  };
}

async function openScreens(page: Page, workspaceId: string, query = "") {
  await gotoReady(page, `/workspaces/${workspaceId}/screens${query}`);
  // The page's own client part too, not only the shell's (#1272): typed
  // into before it, the search is wiped, and Pair screen is still the
  // server's disabled button.
  await hydrated(page.getByTestId("pair-screen").first());
}

test("the Offline tile filters, is pressed, and the URL has show=offline; reload keeps it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await openScreens(page, workspaceId);
  const $ = list(page, locale);
  await expect($.tile(t.tiles.all)).toHaveAttribute("aria-pressed", "true");
  await expect($.rows).toHaveCount(3);
  await expect($.row(SCREEN_NAMES.revoked)).toHaveCount(0);

  await $.tile(t.tiles.offline).click();
  await expect(page).toHaveURL(screensUrl(workspaceId, "?show=offline"));
  await expect($.tile(t.tiles.offline)).toHaveAttribute("aria-pressed", "true");
  await expect($.tile(t.tiles.all)).toHaveAttribute("aria-pressed", "false");
  // The TV not seen for days and the iPad not open now.
  await expect($.rows).toHaveCount(2);
  await expect($.row(SCREEN_NAMES.offline)).toContainText(t.status.offline);
  await expect($.row(SCREEN_NAMES.handheld)).toContainText(
    fill(t.status.lastOpened, { time: "" }).trim(),
  );

  await page.reload();
  await expect($.tile(t.tiles.offline)).toHaveAttribute("aria-pressed", "true");
  await expect($.rows).toHaveCount(2);

  // A row's link opens its flyout as URL state; Back closes it.
  await $.link(SCREEN_NAMES.offline).click();
  const id = new URL(page.url()).searchParams.get("screen");
  expect(id).not.toBeNull();
  await expect(
    page.getByRole("dialog", { name: SCREEN_NAMES.offline }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(screensUrl(workspaceId, "?show=offline"));
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("?show=nope shows All", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await openScreens(page, workspaceId, "?show=nope");
  const $ = list(page, locale);
  await expect($.tile(t.tiles.all)).toHaveAttribute("aria-pressed", "true");
  await expect($.rows).toHaveCount(3);
  // An unknown screen: the list, an error notice, the parameter gone.
  await openScreens(
    page,
    workspaceId,
    "?screen=00000000-0000-4000-8000-000000000000",
  );
  await expect(
    page.getByRole("alert").filter({ hasText: t.notFound }),
  ).toBeVisible();
  await expect(page).toHaveURL(screensUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a search with no match offers Clear filters", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await openScreens(page, workspaceId);
  const $ = list(page, locale);

  // Name and dashboard both match.
  await $.search.fill("lobby");
  await expect($.rows).toHaveCount(2);
  await $.search.fill("zzz");
  await expect(page).toHaveURL(screensUrl(workspaceId, "?q=zzz"));
  const content = page.getByTestId("content");
  await expect(
    content.getByText(t.filteredTitle, { exact: true }),
  ).toBeVisible();
  await expect($.rows).toHaveCount(0);
  await content.getByRole("button", { name: t.clearFilters }).click();
  await expect(page).toHaveURL(screensUrl(workspaceId));
  await expect($.search).toHaveValue("");
  await expect($.rows).toHaveCount(3);
});

test("a member without devices:manage sees a disabled Pair screen with its reason on focus and no Revoke", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await becomeRole(workspaceId, "editor");
  await openScreens(page, workspaceId);
  const $ = list(page, locale);
  // The header's (its copy in the pinned bar is hidden while it shows).
  const pair = page.getByRole("button", { name: t.pairScreen });
  await expect(pair).toBeVisible();
  await expect(page.getByRole("link", { name: t.pairScreen })).toHaveCount(0);
  await pair.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(pair).toBeFocused();
  await expect(pair).toHaveAccessibleDescription(t.cannotManage);
  await expect(
    page.getByText(t.cannotManage, { exact: true }).locator("visible=true"),
  ).toBeVisible();
  await pair.press("Enter");
  await expect(page).toHaveURL(screensUrl(workspaceId));

  // The row menu views and opens; nothing revokes.
  const name = SCREEN_NAMES.online;
  const row = $.row(name);
  await row.hover();
  await row.getByRole("button", { name: fill(t.menuLabel, { name }) }).click();
  await expect(page.getByRole("menuitem")).toHaveText([
    t.menu.view,
    t.menu.openDashboard,
  ]);
  await expect(page.getByRole("menuitem", { name: t.menu.revoke })).toHaveCount(
    0,
  );
});

test("a role without devices:view gets the no-access state", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const states = workspace(locale).workspace.routeStates;
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await becomeRole(workspaceId, "viewer");
  for (const query of ["", "?show=offline", "?screen=x"]) {
    await page.goto(`/workspaces/${workspaceId}/screens${query}`);
    await expect(
      page.getByRole("heading", { level: 1, name: states.noAccessTitle }),
    ).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByText(SCREEN_NAMES.online)).toHaveCount(0);
  }
});

test("no screens: the empty state with Pair screen", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openScreens(page, workspaceId);
  const content = page.getByTestId("content");
  await expect(content.getByText(t.emptyTitle, { exact: true })).toBeVisible();
  await expect(content.getByText(t.emptyDescription)).toBeVisible();
  await expect(page.getByRole("group", { name: t.tilesLabel })).toHaveCount(0);
  // The header's and the empty state's: both open the pairing flyout
  // here (`?pair=1`).
  const pairs = content.getByRole("link", { name: t.pairScreen });
  await expect(pairs).toHaveCount(2);
  for (const pair of await pairs.all())
    await expect(pair).toHaveAttribute(
      "href",
      `/workspaces/${workspaceId}/screens?pair=1`,
    );
  await expect(
    content.getByText(t.descriptionNone, { exact: true }),
  ).toBeVisible();
});

test("Tab reaches the row link, then its menu", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await openScreens(page, workspaceId);
  const $ = list(page, locale);
  const first = $.link(SCREEN_NAMES.offline);
  const second = $.link(SCREEN_NAMES.online);
  // From the search, on through the table's header (its sort buttons).
  await $.search.focus();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    if (await first.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(first).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    $.row(SCREEN_NAMES.offline).getByRole("button", {
      name: fill(t.menuLabel, { name: SCREEN_NAMES.offline }),
    }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(second).toBeFocused();
  // Enter on a link opens its screen's flyout.
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: SCREEN_NAMES.online }),
  ).toBeVisible();
});

test("at 375 px a row shows name, menu, and the status below the name", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  await page.setViewportSize({ width: 375, height: 812 });
  await openScreens(page, workspaceId);
  const $ = list(page, locale);
  const name = SCREEN_NAMES.online;
  const row = $.row(name);
  const link = $.link(name);
  const status = row.getByText(t.status.online, { exact: true });
  const menu = row.getByRole("button", { name: fill(t.menuLabel, { name }) });
  for (const part of [link, status, menu]) await expect(part).toBeVisible();
  const [a, b, c] = await Promise.all(
    [link, status, menu].map(async (part) => (await part.boundingBox())!),
  );
  // Name and menu on one line, the chip under the name, where it starts
  // (#1180: "Last opened …" is too long beside a name on a phone).
  expect(middle(c!)).toBeGreaterThan(a!.y);
  expect(c!.y).toBeLessThan(a!.y + 20);
  expect(b!.y).toBeGreaterThanOrEqual(a!.y + 16);
  expect(b!.x - a!.x).toBeLessThan(32);
  expect(a!.x).toBeLessThan(c!.x);
  // The dashboard is on the row's second line.
  await expect(row).toContainText("Lobby");
  // With every chip under its name, the Status column is no column: its
  // header gives way (still a header for assistive technology), and the
  // Sort by control offers it.
  const header = $.table.getByRole("columnheader", { name: t.columns.status });
  await expect(header).toHaveCount(1);
  expect((await header.boundingBox())?.width ?? 0).toBeLessThanOrEqual(2);
  const sortBy = page.getByRole("combobox", { name: t.sortBy.label });
  await sortBy.click();
  await expect(
    page.getByRole("option", {
      name: `${t.columns.status}, ${t.sortBy.ascending}`,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expectNoHorizontalOverflow(page);
});

const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
