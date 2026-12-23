import { expect, test, type Page, type Request } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import {
  SCREEN_NAMES,
  seedScreens,
  STORE_COUNT,
  STORE_SCREEN_NAMES,
  storeName,
} from "./support/screens.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * A screen's flyout (stage 3, plan Task 11; spec "Screens", screen
 * flyout): opened by a row as URL state (`?screen=<id>`), its settings
 * and fixed scope behind one Save that sends one PATCH with only what
 * changed. A new dashboard on a scoped screen removes the limit in the
 * same request (Review Focus 2); a filter of 250 values is searched on
 * the server, paged and takes a typed value (Review Focus 5); unsaved
 * work asks at Back (Review Focus 1); a save that meets a screen deleted
 * meanwhile keeps the input, one that meets a screen revoked in another
 * window says so and leaves nothing unsaved (#1271); Revoke asks and
 * closes with a notice; on a phone the flyout is a sheet.
 */

const text = (locale: Locale) =>
  (locale === "de" ? screensDe : screensEn).screens as typeof screensEn.screens;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const modes = (locale: Locale) =>
  ((locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn).devices
    .modes;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const screensUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/screens${query}`;

function screens(page: Page, locale: Locale) {
  const t = text(locale);
  const table = page.getByRole("table", { name: t.tableLabel });
  const link = (name: string) =>
    page.getByRole("link", { name: new RegExp(`^${escape(name)}`) });
  return {
    link: (name: string) => table.locator(link(name)),
    row: (name: string) => table.getByRole("row").filter({ has: link(name) }),
    flyout: (name: string) => page.getByRole("dialog", { name }),
  };
}

/** The flyout's fields, by their labels. */
function fields(flyout: ReturnType<Page["getByRole"]>, locale: Locale) {
  const t = text(locale).flyout;
  return {
    name: flyout.getByRole("textbox", { name: t.name, exact: true }),
    dashboard: flyout.getByRole("combobox", { name: t.dashboard, exact: true }),
    mode: flyout.getByRole("combobox", { name: t.mode, exact: true }),
    save: flyout.getByRole("button", {
      name: common(locale).save,
      exact: true,
    }),
    store: flyout.getByRole("combobox", {
      name: fill(t.scopeValues, { name: "Store" }),
    }),
  };
}

/** The PATCH requests to one screen, as they are sent. */
function patches(page: Page, deviceId: string): Request[] {
  const sent: Request[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      new URL(request.url()).pathname.endsWith(`/devices/${deviceId}`)
    )
      sent.push(request);
  });
  return sent;
}

async function setup(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const seed = await seedScreens(page, workspaceId, { stores: true });
  await gotoReady(page, `/workspaces/${workspaceId}/screens`);
  // The page's own client part too, not only the shell's (#1272): a click
  // or a key before it reaches nothing.
  await hydrated(page.getByTestId("pair-screen").first());
  return { workspaceId, ...seed };
}

test("a row opens the flyout and the URL has screen=<id>; reload opens it again; Back closes it; an unknown id shows the list with a notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, ids } = await setup(page, locale);
  const $ = screens(page, locale);

  await $.link(SCREEN_NAMES.offline).click();
  await expect(page).toHaveURL(
    screensUrl(workspaceId, `?screen=${ids.offline}`),
  );
  const flyout = $.flyout(SCREEN_NAMES.offline);
  await expect(flyout).toBeVisible();
  // What is wrong first: the status in the title's line and the notice.
  await expect(flyout).toContainText(t.flyout.offlineTitle);
  await expect(flyout).toContainText(t.flyout.offlineFix);

  await page.reload();
  await expect(flyout).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(screensUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Review Focus 4: a screen that no longer exists.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/screens?screen=00000000-0000-4000-8000-000000000000`,
  );
  await expect(
    page.getByRole("alert").filter({ hasText: t.notFound }),
  ).toBeVisible();
  await expect(page).toHaveURL(screensUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("name, dashboard and mode are saved by one PATCH, a double click sends once, and the row shows them", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { ids } = await setup(page, locale);
  const $ = screens(page, locale);
  const sent = patches(page, ids.kiosk);

  await $.link(STORE_SCREEN_NAMES.kiosk).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.kiosk);
  const f = fields(flyout, locale);
  await f.name.fill("Reception left");
  await choose(f.dashboard, "Stores");
  await choose(f.mode, modes(locale).scroll);
  await f.save.dblclick();

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: fill(t.flyout.saved, { name: "Reception left" }) }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON()).toEqual({
    name: "Reception left",
    dashboardId: expect.any(String),
    displayMode: "scroll",
    scope: null,
  });
  await expect($.row("Reception left")).toContainText("Stores");
});

test("a filter with 250 values: a search finds one on the server, Show 100 more lists more, a typed value is taken; the scope is saved with a new name in one request", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { ids } = await setup(page, locale);
  const $ = screens(page, locale);
  const sent = patches(page, ids.scoped);

  await $.link(STORE_SCREEN_NAMES.scoped).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.scoped);
  const f = fields(flyout, locale);
  await expect(
    flyout.getByRole("checkbox", { name: "Store", exact: true }),
  ).toBeChecked();
  await expect(f.store).toContainText(storeName(1));

  await f.store.click();
  // The popup's parts by their roles: its search, its list, its status
  // row ("100 of 250 values", or the loading words) and Show 100 more.
  const search = page.getByRole("combobox", { name: t.flyout.valuesSearch });
  const list = page.getByRole("listbox");
  const status = page.getByRole("status").filter({
    hasText: new RegExp(
      `^(${escape(fill(t.flyout.valuesShown, { shown: "#", total: "#" })).replace(/#/g, "[\\d.,]+")}|${escape(t.flyout.valuesLoading)})$`,
    ),
  });
  await expect(status).toHaveText(
    fill(t.flyout.valuesShown, { shown: 100, total: STORE_COUNT }),
  );
  await page.getByRole("button", { name: t.flyout.showMore }).click();
  await expect(status).toHaveText(
    fill(t.flyout.valuesShown, { shown: 200, total: STORE_COUNT }),
  );
  await expect(list.getByRole("option")).toHaveCount(200);

  await search.fill(storeName(137));
  await expect(status).toHaveText(
    fill(t.flyout.valuesShown, { shown: 1, total: 1 }),
  );
  await list.getByRole("option", { name: storeName(137), exact: true }).click();
  // A value the data does not have yet, typed.
  await search.fill("Store 999");
  await list
    .getByRole("option", {
      name: fill(t.flyout.useValue, { value: "Store 999" }),
    })
    .click();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(f.store).toContainText(storeName(137));
  await expect(f.store).toContainText(
    fill(t.flyout.notInData, { label: "Store 999" }),
  );

  await f.name.fill("Store wall north");
  await f.save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON()).toEqual({
    name: "Store wall north",
    scope: {
      values: {
        store: {
          kind: "values",
          values: [storeName(1), storeName(137), "Store 999"],
        },
      },
    },
  });

  // Saved and opened again: the typed value is still marked, not gone.
  await $.link("Store wall north").click();
  const again = fields($.flyout("Store wall north"), locale);
  await expect(again.store).toContainText(
    fill(t.flyout.notInData, { label: "Store 999" }),
  );
});

test("a new dashboard on a scoped screen says the limit is removed; a save answered 404 (the screen no longer exists) keeps the input; then the request carries scope null", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { ids } = await setup(page, locale);
  const $ = screens(page, locale);
  const sent = patches(page, ids.scoped);

  await $.link(STORE_SCREEN_NAMES.scoped).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.scoped);
  const f = fields(flyout, locale);
  await choose(f.dashboard, "Lobby");
  await expect(f.dashboard).toHaveAccessibleDescription(t.flyout.scopeRemoved);
  await expect(flyout).toContainText(t.flyout.scopeSaveDashboardFirst);
  await expect(flyout.getByRole("checkbox")).toHaveCount(0);

  // The screen no longer exists (deleted meanwhile): the server's 404 is
  // said, nothing typed is lost. Stubbed: no page deletes a screen (a
  // screen revoked elsewhere has its own case, unstubbed, below).
  const route = `**/devices/${ids.scoped}`;
  await page.route(route, (request) =>
    request.request().method() === "PATCH"
      ? request.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ error: "device_not_found" }),
        })
      : request.fallback(),
  );
  await f.save.click();
  await expect(flyout.getByRole("alert")).toContainText(t.flyout.gone);
  await expect(flyout).toBeVisible();
  await expect(f.dashboard).toContainText("Lobby");
  await page.unroute(route);

  await f.save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]!.postDataJSON()).toEqual({
    dashboardId: expect.any(String),
    scope: null,
  });
  await expect($.row(STORE_SCREEN_NAMES.scoped)).toContainText("Lobby");
});

test("a screen revoked in another window meanwhile: Save says so, nothing is left unsaved, and the list shows it revoked (#1271)", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, ids } = await setup(page, locale);
  const $ = screens(page, locale);
  const sent = patches(page, ids.kiosk);

  await $.link(STORE_SCREEN_NAMES.kiosk).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.kiosk);
  const f = fields(flyout, locale);
  await f.name.fill("Kiosk by the door");

  // Someone else, signed in to the same workspace in another window,
  // revokes the screen meanwhile: the real request, nothing stubbed.
  const elsewhere = await browser.newContext({
    storageState: await page.context().storageState(),
    locale: locale === "de" ? "de-DE" : "en-US",
  });
  try {
    const other = await elsewhere.newPage();
    await gotoReady(
      other,
      `/workspaces/${workspaceId}/screens?screen=${ids.kiosk}`,
    );
    const theirs = screens(other, locale).flyout(STORE_SCREEN_NAMES.kiosk);
    await hydrated(theirs);
    await theirs
      .getByRole("button", { name: t.flyout.revoke, exact: true })
      .click();
    await other
      .getByRole("alertdialog")
      .getByRole("button", { name: t.revokeConfirm })
      .click();
    await expect(
      other.getByRole("status").filter({
        hasText: fill(t.revoked, { name: STORE_SCREEN_NAMES.kiosk }),
      }),
    ).toBeVisible();
  } finally {
    await elsewhere.close();
  }

  // Here the flyout still shows the screen as it was; Save meets the
  // revocation (409 device_revoked) and says so.
  await f.save.click();
  await expect(flyout.getByRole("alert")).toContainText(
    t.flyout.revokedElsewhere,
  );
  expect(sent).toHaveLength(1);
  // Nothing is left to save: the settings are gone and the flyout's line
  // under the title says Revoked (the list behind is read again once the
  // flyout has closed, #1378); the one notice stays the alert (in place
  // of the revoked notice).
  await expect(f.name).toHaveCount(0);
  await expect(f.save).toHaveCount(0);
  await expect(
    flyout.getByText(new RegExp(`^${t.status.revoked}( ·|$)`)).first(),
  ).toBeVisible();
  await expect(flyout).not.toContainText(t.flyout.revokedTitle);
  await expect(flyout.getByRole("alert")).toContainText(
    t.flyout.revokedElsewhere,
  );

  // Nothing unsaved: Back leaves without a question, the row has left
  // All and is under Revoked.
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(screensUrl(workspaceId));
  await expect($.row(STORE_SCREEN_NAMES.kiosk)).toHaveCount(0);
  // The focus moved on to a row's link, not lost on the page.
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.activeElement?.getAttribute("data-screen-id"),
      ),
    )
    .not.toBeNull();
  await gotoReady(page, `/workspaces/${workspaceId}/screens?show=revoked`);
  await expect($.row(STORE_SCREEN_NAMES.kiosk)).toHaveCount(1);
  expect(sent).toHaveLength(1);
});

test("a changed name, then Back: the leave question; Stay keeps the input; Revoke asks, then closes with a notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const c = common(locale);
  const { workspaceId, ids } = await setup(page, locale);
  const $ = screens(page, locale);
  const questions = page.getByRole("alertdialog");

  await $.link(STORE_SCREEN_NAMES.kiosk).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.kiosk);
  const f = fields(flyout, locale);
  await f.name.fill("Half done");

  await page.goBack();
  await expect(questions).toHaveCount(1);
  await expect(questions).toContainText(c.leaveUnsaved);
  await questions.getByRole("button", { name: c.stay }).click();
  await expect(questions).toHaveCount(0);
  await expect(page).toHaveURL(screensUrl(workspaceId, `?screen=${ids.kiosk}`));
  await expect(f.name).toHaveValue("Half done");

  // Revoke: asked, then the flyout closes and the row leaves All.
  await flyout
    .getByRole("button", { name: t.flyout.revoke, exact: true })
    .click();
  const question = page.getByRole("alertdialog", {
    name: fill(t.revokeTitle, { name: STORE_SCREEN_NAMES.kiosk }),
  });
  await expect(question).toContainText(t.revokeText);
  await question.getByRole("button", { name: t.revokeConfirm }).click();
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.revoked, { name: STORE_SCREEN_NAMES.kiosk }),
    }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(questions).toHaveCount(0);
  await expect($.row(STORE_SCREEN_NAMES.kiosk)).toHaveCount(0);
  await expect(page).toHaveURL(screensUrl(workspaceId));
  // The focus moved on to a row's link, not lost on the page.
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.activeElement?.getAttribute("data-screen-id"),
      ),
    )
    .not.toBeNull();
});

test("at 375 px the flyout is a sheet, and in a window as short as the area above a keyboard the focused Name field is brought into sight", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page, locale);
  const $ = screens(page, locale);

  await $.link(STORE_SCREEN_NAMES.scoped).click();
  const flyout = $.flyout(STORE_SCREEN_NAMES.scoped);
  await expect(flyout).toBeVisible();
  // A bottom sheet: as wide as the window, its bottom on the window's.
  const box = (await flyout.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(370);
  expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(812 - 1);
  await expectNoHorizontalOverflow(page);

  // The window above an on-screen keyboard (about 55 % of a phone's
  // height): the sheet shrinks with it, and the focused Name field is
  // scrolled into sight inside it, not left under its lower edge.
  // (A real iPhone keeps its layout viewport under the keyboard: that
  // check is the milestone's, on a device.)
  await page.setViewportSize({ width: 375, height: 450 });
  const f = fields(flyout, locale);
  // From elsewhere in the sheet (on a touch screen it opens with the
  // focus on itself), as a tap on the field moves it.
  await flyout.getByRole("button", { name: common(locale).cancel }).focus();
  await f.name.evaluate((input) => input.focus());
  await expect(f.name).toBeFocused();
  await expect(f.name).toBeInViewport({ ratio: 1 });
  const sheet = (await flyout.boundingBox())!;
  const field = (await f.name.boundingBox())!;
  expect(field.y).toBeGreaterThanOrEqual(sheet.y);
  expect(field.y + field.height).toBeLessThanOrEqual(sheet.y + sheet.height);
  await expectNoHorizontalOverflow(page);
});

test("in a 1280 × 700 window an offline screen's flyout opens unscrolled with its notice in sight, and a key typed at once changes nothing", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 700 });
  const { workspaceId, ids } = await setup(page, locale);

  await gotoReady(
    page,
    `/workspaces/${workspaceId}/screens?screen=${ids.offline}`,
  );
  const flyout = screens(page, locale).flyout(SCREEN_NAMES.offline);
  await expect(flyout).toBeVisible();
  await hydrated(flyout);
  // The focus is on the flyout itself, not in a field.
  await expect(flyout).toBeFocused();
  const notice = flyout.getByText(t.flyout.offlineTitle, { exact: true });
  await expect(notice).toBeInViewport({ ratio: 1 });
  // Nothing in it was scrolled.
  expect(
    await flyout.evaluate((root) =>
      [root, ...root.querySelectorAll("*")].some(
        (element) => element.scrollTop > 0,
      ),
    ),
  ).toBe(false);

  const name = fields(flyout, locale).name;
  await page.keyboard.type("x");
  await expect(name).toHaveValue(SCREEN_NAMES.offline);
  // Tab reaches the close button first, then the body.
  await page.keyboard.press("Tab");
  await expect(
    flyout.getByRole("button", { name: common(locale).close }),
  ).toBeFocused();
});
