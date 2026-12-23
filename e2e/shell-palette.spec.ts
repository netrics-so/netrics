import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { newWorkspaceText } from "./support/entry.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { pairingLabels } from "./support/pairing.ts";
import { startWorkspace } from "./support/session.ts";
import { gotoReady } from "./support/ready.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import {
  openStudio,
  stateText,
  studioBar,
  studioRail,
} from "./support/studio.ts";
import { installWithConnections, ownerUrl } from "./support/store-template.ts";
import { becomeViewer } from "./support/viewer.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The command palette (spec "Command palette"): Cmd/Ctrl+K
 * and the search pill open it; typing filters pages, actions and the
 * workspace's named things; arrows and Enter open one; ">" keeps the
 * actions; what was opened comes back under Recent; actions run; it opens
 * above a flyout or a menu and Escape returns there (Review Focus 3), and
 * from inside a field; a restricted member sees no action they may not
 * perform (Review Focus 2); a failing list leaves pages and actions; a
 * page's own command shows on that page only.
 */

const text = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;
const commonText = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const studioText = (locale: Locale) =>
  (locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const storeText = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn)
    .installedPortfolio as typeof dashboardsEn.installedPortfolio;
const actionsText = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).connections
    .actions as typeof workspaceEn.connections.actions;

const palette = (page: Page) => page.getByTestId("command-palette");
const field = (page: Page) => palette(page).getByRole("combobox");
const option = (page: Page, name: string) =>
  palette(page).getByRole("option", {
    // The label, then its hint, if any.
    name: new RegExp(`^${escape(name)}( |$)`),
  });
const group = (page: Page, name: string) =>
  palette(page).getByRole("group", { name, exact: true });

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Open, its enter transition done, the field focused. */
async function expectOpen(page: Page) {
  await expect(palette(page)).toBeVisible();
  await expect(palette(page)).not.toHaveAttribute("data-starting-style");
  await expect(field(page)).toBeFocused();
}

async function openByKey(page: Page) {
  // On a freshly loaded page the key is heard only once the shell listens.
  await shortcutReady(page, "palette");
  await page.keyboard.press("ControlOrMeta+k");
  await expectOpen(page);
}

/** The group headings shown, in order. */
const headings = (page: Page) =>
  palette(page).locator("[cmdk-group-heading]").allTextContents();

async function post<T>(page: Page, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

async function createDashboard(page: Page, workspaceId: string, name: string) {
  const body = await post<{ dashboard: { id: string } }>(
    page,
    `/v1/workspaces/${workspaceId}/dashboards`,
    { name },
  );
  return body.dashboard.id;
}

/** A Railway connection (never due); its page offers "Sync now". */
async function seedSource(workspaceId: string, name: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'railway', ${name}, false,
        ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
      returning id`;
    await sql`
      insert into connection_state
        (connection_id, workspace_id, next_due_at, auth_state)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years',
        'auth_failed')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function start(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  // Its tests click the magnifier first: wait for its handlers.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}`,
    page.getByTestId("search-open"),
  );
  return workspaceId;
}

test("Cmd/Ctrl+K opens and closes it, and the focus comes back", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  await start(page, testInfo.project.name as Locale);
  const opener = page.getByTestId("search-open");
  await opener.focus();
  await openByKey(page);
  await expect(field(page)).toHaveAttribute(
    "placeholder",
    t.palette.placeholder,
  );
  // Recent is empty on a new browser: pages, then actions.
  expect(await headings(page)).toEqual([
    t.palette.groups.pages,
    t.palette.groups.actions,
  ]);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  // The pill opens it too; Escape and the close control close it.
  await page.getByTestId("search-pill").click();
  await expectOpen(page);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await opener.click();
  await expectOpen(page);
  await palette(page).getByRole("button", { name: t.palette.close }).click();
  await expect(palette(page)).toHaveCount(0);
});

test("typing filters; arrows and Enter open a page", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  const workspaceId = await start(page, testInfo.project.name as Locale);
  await openByKey(page);
  await field(page).fill(t.items.goals.slice(0, 3));
  await expect(option(page, t.items.goals)).toBeVisible();
  await expect(option(page, t.items.dashboards)).toHaveCount(0);
  // The first row is selected; Down moves on and wraps, Up comes back.
  await field(page).fill("");
  const first = palette(page).getByRole("option").first();
  await expect(first).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(first).toHaveAttribute("aria-selected", "false");
  await page.keyboard.press("ArrowDown");
  await expect(first).toHaveAttribute("aria-selected", "true");
  // Down to Goals (Overview, Dashboards, Templates, Goals) and open it.
  await expect(first).toHaveAccessibleName(new RegExp(`^${t.items.overview}`));
  for (let n = 0; n < 3; n++) await page.keyboard.press("ArrowDown");
  await expect(option(page, t.items.goals)).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/goals`);
  await expect(page.getByTestId("nav-goals")).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("> lists only the actions; no result shows the empty text", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  await start(page, testInfo.project.name as Locale);
  await openByKey(page);
  await field(page).fill(">");
  expect(await headings(page)).toEqual([t.palette.groups.actions]);
  await expect(option(page, t.palette.actions.addSource)).toBeVisible();
  await expect(option(page, t.palette.actions.signOut)).toBeVisible();
  await field(page).fill(`>${t.items.goals}`);
  await expect(palette(page).getByRole("option")).toHaveCount(0);
  await expect(palette(page).getByText(t.palette.empty)).toBeVisible();
  await field(page).fill("qqqqzzzz");
  await expect(palette(page).getByText(t.palette.empty)).toBeVisible();
});

test("a dashboard and a source are found by name and open; then they are recent", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  const dashboardId = await createDashboard(page, workspaceId, "Revenue board");
  const sourceId = await seedSource(workspaceId, "Railway apps");
  await gotoReady(page, `/workspaces/${workspaceId}`);

  // The lists are read on every opening (two here), the screens' too.
  const lists: string[] = [];
  page.on("request", (request) => {
    if (
      /\/v1\/workspaces\/[^/]+\/(dashboards|connections|devices|goals|members)$/.test(
        new URL(request.url()).pathname,
      )
    ) {
      lists.push(new URL(request.url()).pathname);
    }
  });
  await openByKey(page);
  await field(page).fill("revenue b");
  await expect(group(page, t.palette.groups.dashboards)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}`,
  );

  await openByKey(page);
  await field(page).fill("railw");
  await expect(option(page, "Railway apps")).toBeVisible();
  await option(page, "Railway apps").click();
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/connections/${sourceId}`,
  );
  const each = [
    `/v1/workspaces/${workspaceId}/connections`,
    `/v1/workspaces/${workspaceId}/dashboards`,
    `/v1/workspaces/${workspaceId}/devices`,
    `/v1/workspaces/${workspaceId}/goals`,
    `/v1/workspaces/${workspaceId}/members`,
  ];
  await expect
    .poll(() => lists.toSorted())
    .toEqual([...each, ...each].toSorted());

  // Recent, newest first, before the pages; and after a reload too
  // (named ones once the lists are in: they are read on opening).
  await page.reload();
  await openByKey(page);
  await expect(
    palette(page).locator("[cmdk-group-heading]").first(),
  ).toHaveText(t.palette.groups.recent);
  const recent = group(page, t.palette.groups.recent).getByRole("option");
  await expect(recent).toHaveCount(2);
  await expect(recent.nth(0)).toHaveAccessibleName(/^Railway apps/);
  await expect(recent.nth(1)).toHaveAccessibleName(/^Revenue board/);
  // They came in after the palette opened (the lists load on opening):
  // the selection stayed on the row it was on, the first page.
  await expect(
    palette(page).getByRole("option", { selected: true }),
  ).toHaveAccessibleName(new RegExp(`^${escape(t.items.overview)} `));
});

test("the action Minimize menu minimizes it, and Expand menu brings it back", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  await start(page, testInfo.project.name as Locale);
  const shell = page.getByTestId("shell");
  await expect(shell).toHaveAttribute("data-menu", "full");
  await openByKey(page);
  await field(page).fill(t.palette.actions.minimizeMenu);
  await page.keyboard.press("Enter");
  await expect(shell).toHaveAttribute("data-menu", "minimized");
  await openByKey(page);
  await field(page).fill(`>${t.palette.actions.expandMenu}`);
  await expect(option(page, t.palette.actions.minimizeMenu)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(shell).toHaveAttribute("data-menu", "full");
});

test("switching theme from the palette", async ({ page }, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  await start(page, testInfo.project.name as Locale);
  await openByKey(page);
  await field(page).fill(t.palette.actions.themeDark);
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await openByKey(page);
  await field(page).fill(">");
  await expect(option(page, t.palette.actions.themeDark)).toHaveCount(0);
  await expect(option(page, t.palette.actions.themeLight)).toBeVisible();
});

test("above an open menu: Cmd/Ctrl+K opens the palette, Escape returns to the menu", async ({
  page,
}, testInfo) => {
  await start(page, testInfo.project.name as Locale);
  await page.getByTestId("account-menu").click();
  const menu = page.getByTestId("account-menu-popover");
  await expect(menu).toBeVisible();
  const row = menu.getByRole("link").first();
  await row.focus();
  const menuBox = (await menu.boundingBox())!;
  await openByKey(page);
  // Opened later, the palette paints above the menu: where the menu is,
  // the pointer meets the palette's backdrop or card, not the menu.
  const menuOnTop = await page.evaluate(
    ([x, y]) =>
      document
        .elementFromPoint(x!, y!)
        ?.closest('[data-testid="account-menu-popover"]') != null,
    [menuBox.x + menuBox.width / 2, menuBox.y + menuBox.height / 2],
  );
  expect(menuOnTop, "the menu stays under the palette").toBe(false);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await expect(menu).toBeVisible();
  await expect(row).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("above an open flyout: Cmd/Ctrl+K opens the palette above it, Escape returns to the flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  await page.getByTestId("gallery-layers-edit").click();
  const sheet = page.locator('[data-slot="flyout"]');
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toHaveAttribute("data-starting-style");
  const inside = sheet.getByRole("textbox").first();
  await inside.focus();
  // From inside the flyout's field.
  await openByKey(page);
  // Above it: the palette is the top layer and takes the pointer.
  const box = (await palette(page).boundingBox())!;
  const top = await page.evaluate(
    ([x, y]) =>
      document
        .elementFromPoint(x!, y!)
        ?.closest('[data-testid="command-palette"]') !== null,
    [box.x + box.width / 2, box.y + 20],
  );
  expect(top).toBe(true);
  await page.keyboard.type("dash");
  await expect(field(page)).toHaveValue("dash");
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(inside).toBeFocused();
  // What was typed in the palette did not land in the flyout's field.
  await expect(inside).not.toHaveValue(/dash/);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("named things are read again on every opening: a new dashboard is found", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  const workspaceId = await start(page, testInfo.project.name as Locale);
  const name = "Quarter review board";
  await openByKey(page);
  await field(page).fill(name);
  await expect(
    palette(page).locator('[data-slot="command-empty"]'),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);

  // Created elsewhere (another tab, a teammate) while this page stays.
  await createDashboard(page, workspaceId, name);
  const reread = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
      `/v1/workspaces/${workspaceId}/dashboards`,
  );
  await openByKey(page);
  await reread;
  await field(page).fill(name);
  await expect(option(page, name)).toBeVisible();
  await expect(group(page, t.palette.groups.dashboards)).toBeVisible();
});

test("a dirty flyout asks before the palette leaves the page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const common = commonText(locale);
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  await page.getByTestId("gallery-layers-create").click();
  const sheet = page.locator('[data-slot="flyout"]');
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toHaveAttribute("data-starting-style");
  const name = sheet.locator('input[data-slot="input"]').first();
  await name.fill("Stripe EU");

  // Cmd/Ctrl+K above the flyout, then a page: the leave question.
  await openByKey(page);
  await field(page).fill(t.items.goals);
  await expect(option(page, t.items.goals)).toBeVisible();
  await page.keyboard.press("Enter");
  const question = page.locator('[data-slot="modal"]', {
    hasText: common.leaveUnsaved,
  });
  await expect(question).toHaveCount(1);
  await question
    .locator("button", { hasText: new RegExp(`^${escape(common.stay)}$`) })
    .click();
  await expect(question).toHaveCount(0);
  // Stayed: nothing ran, the flyout and what was typed are still there.
  await expect(sheet).toBeVisible();
  await expect(name).toHaveValue("Stripe EU");
});

test("Cmd/Ctrl+K inside a text field opens the palette", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const workspaceId = await start(page, locale);
  // The Team page's invite flyout, its Email field.
  await gotoReady(page, `/workspaces/${workspaceId}/team?invite=1`);
  const email = page.getByLabel(
    (locale === "de" ? workspaceDe : workspaceEn).workspace.team.inviteFlyout
      .email,
    { exact: true },
  );
  await expect(email).toBeFocused();
  await email.fill("someone@example.com");
  await email.focus();
  await openByKey(page);
  await page.keyboard.press("Escape");
  await expect(email).toBeFocused();
  await expect(email).toHaveValue("someone@example.com");
});

test("Pair a screen opens the Screens flyout", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const p = pairingLabels(locale);
  const workspaceId = await start(page, locale);
  await openByKey(page);
  await field(page).fill(`>${t.palette.actions.pairScreen}`);
  await option(page, t.palette.actions.pairScreen).click();
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/screens\\?pair=1$`),
  );
  const flyout = page.getByRole("dialog", { name: p.flyoutTitle });
  await expect(flyout).toBeVisible();
  await expect(flyout.getByLabel(p.code, { exact: true })).toBeFocused();
});

test("Create dashboard opens the flyout", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const dashboards = (locale === "de" ? dashboardsDe : dashboardsEn)
    .dashboardsPage as typeof dashboardsEn.dashboardsPage;
  const workspaceId = await start(page, locale);
  await openByKey(page);
  await field(page).fill(`>${t.palette.actions.createDashboard}`);
  await option(page, t.palette.actions.createDashboard).click();
  await expect(palette(page)).toHaveCount(0);
  // The Dashboards list with the create flyout open (plan Task 14).
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards\\?new=blank$`),
  );
  await expect(
    page.getByRole("dialog", { name: dashboards.newDashboard }),
  ).toBeVisible();
});

test('"Create workspace" opens the same flyout', async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const form = newWorkspaceText(locale);
  const workspaceId = await start(page, locale);
  await openByKey(page);
  await field(page).fill(`>${t.palette.actions.createWorkspace}`);
  await option(page, t.palette.actions.createWorkspace).click();
  await expect(palette(page)).toHaveCount(0);
  // The shell's own flyout, not URL state.
  const flyout = page.getByTestId("new-workspace-flyout");
  await expect(flyout).toBeVisible();
  await expect(flyout).toHaveAccessibleName(t.newWorkspace.title);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await expect(flyout.getByLabel(form.name, { exact: true })).toBeFocused();
  // Escape with nothing typed closes it, and the page stays.
  await page.keyboard.press("Escape");
  await expect(flyout).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
});

test('"Invite a teammate" opens the flyout', async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const team = (locale === "de" ? workspaceDe : workspaceEn).workspace.team;
  const workspaceId = await start(page, locale);
  await openByKey(page);
  await field(page).fill(`>${t.palette.actions.invite}`);
  await option(page, t.palette.actions.invite).click();
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/team?invite=1`,
  );
  const flyout = page.getByRole("dialog", { name: team.invite, exact: true });
  await expect(flyout).toBeVisible();
  await expect(
    flyout.getByLabel(team.inviteFlyout.email, { exact: true }),
  ).toBeFocused();
});

test("Templates opens the Templates index, marked in the menu", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const workspaceId = await start(page, locale);
  await openByKey(page);
  await field(page).fill(t.items.templates);
  await option(page, t.items.templates).click();
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/templates`);
  await expect(page.getByTestId("nav-templates")).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("a restricted member does not see what they may not do", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  await becomeViewer(workspaceId);
  const devices: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/devices")) devices.push(request.url());
  });
  await gotoReady(page, `/workspaces/${workspaceId}`);
  // The palette reads its lists when it opens: the last of them answered,
  // a request for screens would have been sent by then.
  const listsRead = page.waitForResponse((response) =>
    /\/v1\/workspaces\/[^/]+\/members$/.test(new URL(response.url()).pathname),
  );
  await openByKey(page);
  await listsRead;
  await field(page).fill(">");
  await expect(option(page, t.palette.actions.signOut)).toBeVisible();
  for (const forbidden of [
    t.palette.actions.addSource,
    t.palette.actions.createDashboard,
    t.palette.actions.pairScreen,
    t.palette.actions.invite,
  ]) {
    await expect(option(page, forbidden)).toHaveCount(0);
  }
  await field(page).fill(t.items.screens);
  await expect(option(page, t.items.screens)).toHaveCount(0);
  await field(page).fill(t.items.addSource);
  await expect(option(page, t.items.addSource)).toHaveCount(0);
  // Not even asked for: screens are not the viewer's to see.
  expect(devices).toEqual([]);
});

test("with the lists failing, pages and actions still show, with a note", async ({
  page,
}, testInfo) => {
  const t = text(testInfo.project.name as Locale);
  const workspaceId = await start(page, testInfo.project.name as Locale);
  await page.route(
    /\/v1\/workspaces\/[^/]+\/(dashboards|connections|devices|goals|members)$/,
    (route) => route.abort("failed"),
  );
  await openByKey(page);
  await expect(palette(page).getByText(t.palette.failed)).toBeVisible();
  await expect(option(page, t.items.dashboards)).toBeVisible();
  await field(page).fill(">");
  await expect(option(page, t.palette.actions.signOut)).toBeVisible();
  // The palette still opens a page.
  await field(page).fill(t.items.team);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/team`);
});

test("a page's own command appears only on that page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const sourceId = await seedSource(workspaceId, "Railway apps");
  const label = fill(actionsText(locale).paletteSyncNow, {
    name: "Railway apps",
  });
  await gotoReady(page, `/workspaces/${workspaceId}/connections/${sourceId}`);
  await openByKey(page);
  await field(page).fill(">");
  await expect(option(page, label)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByTestId("nav-sources").click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/sources`);
  await openByKey(page);
  await field(page).fill(">");
  await expect(
    option(page, text(locale).palette.actions.signOut),
  ).toBeVisible();
  await expect(option(page, label)).toHaveCount(0);
});

for (const width of [375, 320]) {
  test(`usable on a ${width} px phone`, async ({ page }, testInfo) => {
    const t = text(testInfo.project.name as Locale);
    await page.setViewportSize({ width, height: 700 });
    const workspaceId = await start(page, testInfo.project.name as Locale);
    await page.getByTestId("search-open").click();
    await expectOpen(page);
    const box = (await palette(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
    await expectNoHorizontalOverflow(page);
    await field(page).fill(t.items.team);
    await option(page, t.items.team).click();
    await expect(page).toHaveURL(`/workspaces/${workspaceId}/team`);
    // Closed by its close button too (no Escape key on a phone).
    await page.getByTestId("search-open").click();
    await expectOpen(page);
    await palette(page).getByRole("button", { name: t.palette.close }).click();
    await expect(palette(page)).toHaveCount(0);
  });
}

/**
 * A Studio with an unsaved change: a new dashboard, one slide added. The
 * page's "unsaved changes" label is returned to check the edits are kept.
 */
async function dirtyStudio(page: Page, locale: Locale) {
  const studio = studioText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createDashboard(page, workspaceId, "Sales board");
  const url = `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`;
  await openStudio(page, workspaceId, dashboardId);
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  const unsaved = stateText(page, locale, "unsaved");
  await expect(unsaved).toBeVisible();
  return { workspaceId, url, unsaved };
}

test.describe("leaving from the palette with unsaved changes", () => {
  test("the Studio asks first: Stay keeps the edits and the page, Leave goes", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const common = commonText(locale);
    const { workspaceId, url, unsaved } = await dirtyStudio(page, locale);
    const question = page.getByRole("alertdialog", {
      name: studioText(locale).editor.leaveConfirm,
    });

    // Opened from its trigger: after Stay the focus is back there, and
    // nothing asks a second time (plan Task 16).
    const trigger = page.getByTestId("search-open");
    await trigger.focus();
    await openByKey(page);
    await field(page).fill(t.items.goals);
    await page.keyboard.press("Enter");
    await expect(question).toBeVisible();
    await question
      .getByRole("button", { name: common.stay, exact: true })
      .click();
    await expect(question).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.waitForTimeout(500);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await expect(unsaved).toBeVisible();

    // A named thing (another workspace's page would do the same): Leave.
    await openByKey(page);
    await field(page).fill(t.items.goals);
    await page.keyboard.press("Enter");
    await question
      .getByRole("button", { name: common.leave, exact: true })
      .click();
    await expect(page).toHaveURL(`/workspaces/${workspaceId}/goals`);
  });

  test("signing out from the palette asks first", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const common = commonText(locale);
    const { url, unsaved } = await dirtyStudio(page, locale);
    const question = page.getByRole("alertdialog", {
      name: studioText(locale).editor.leaveConfirm,
    });
    const signOut = async () => {
      await openByKey(page);
      await field(page).fill(`>${t.palette.actions.signOut}`);
      await page.keyboard.press("Enter");
      await expect(question).toBeVisible();
    };

    await signOut();
    await question
      .getByRole("button", { name: common.stay, exact: true })
      .click();
    await expect(page).toHaveURL(url);
    await expect(unsaved).toBeVisible();
    // Still signed in.
    expect((await page.request.get("/v1/me")).status()).toBe(200);

    await signOut();
    await question
      .getByRole("button", { name: common.leave, exact: true })
      .click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("the store dashboard editor asks first too", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const common = commonText(locale);
    const s = storeText(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const { requestId } = await installWithConnections(page, workspaceId);
    const url = `/workspaces/${workspaceId}/dashboards/stores?install=${requestId}`;
    await gotoReady(page, url);
    const scope = page.getByRole("checkbox", { name: /Second Play/ });
    await scope.check();
    const question = page.getByRole("alertdialog", { name: s.unsaved });

    await openByKey(page);
    await field(page).fill(t.items.team);
    await page.keyboard.press("Enter");
    await expect(question).toBeVisible();
    await question
      .getByRole("button", { name: common.stay, exact: true })
      .click();
    await expect(page).toHaveURL(url);
    await expect(scope).toBeChecked();

    await openByKey(page);
    await field(page).fill(t.items.team);
    await page.keyboard.press("Enter");
    await question
      .getByRole("button", { name: common.leave, exact: true })
      .click();
    await expect(page).toHaveURL(`/workspaces/${workspaceId}/team`);
  });

  test("without unsaved changes nothing asks", async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const dashboardId = await createDashboard(page, workspaceId, "Sales board");
    await openStudio(page, workspaceId, dashboardId);
    await openByKey(page);
    await field(page).fill(t.items.goals);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/workspaces/${workspaceId}/goals`);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });
});

test("Cmd/Ctrl+K while a confirmation is open opens the palette above it; Escape returns to it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = studioText(locale);
  const common = commonText(locale);
  const { unsaved } = await dirtyStudio(page, locale);
  // The Studio's discard question: a Modal (alertdialog) of @netrics/ui.
  await studioBar(page)
    .getByRole("button", { name: studio.editor.discard, exact: true })
    .click();
  const question = page.getByRole("alertdialog", {
    name: studio.editor.discardConfirm,
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    exact: true,
  });
  await expect(cancel).toBeFocused();

  await openByKey(page);
  // Typing goes to the palette, not to the question behind it.
  await page.keyboard.type("go");
  await expect(field(page)).toHaveValue("go");
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  // Escape closed the palette only; the question keeps the focus.
  await expect(question).toBeVisible();
  await expect(cancel).toBeFocused();
  // Cmd/Ctrl+K toggles it there too.
  await openByKey(page);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette(page)).toHaveCount(0);
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(question).toHaveCount(0);
  await expect(unsaved).toBeVisible();
});
