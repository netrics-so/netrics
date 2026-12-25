import { expect, test, type Page, type Request } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { onScreensHref } from "../apps/web/src/lib/build-links.ts";
import { clientRendered } from "./support/client-rendered.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import {
  SCREEN_NAMES,
  seedScreens,
  STORE_SCOPE,
  STORE_SCREEN_NAMES,
} from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";
import {
  addSlideButton,
  openStudio,
  showOnScreensButton,
  stateText,
} from "./support/studio.ts";

/**
 * "Show on screens" (stage 3, plan Task 15; spec "Show on screens"): a
 * dashboard card's menu opens the flyout as URL state (`?onscreens=<id>`);
 * a screen ticked there moves to the dashboard and both cards' chips
 * follow. A scoped screen says before the click that its limit goes, and
 * the move sends `scope: null` (Review Focus 2). An unknown dashboard
 * opens nothing (Review Focus 4); ticks then Back ask first (Review Focus
 * 1); a save that fails part-way says how many changed and keeps the rest
 * ticked (Review Focus 2). The Studio opens the same flyout from its bar
 * (stage 5, Task 19), with a line while its draft is unsaved.
 *
 * The seed (seedScreens with stores): Lobby on "Lobby TV", "Lobby
 * entrance" and "Reception kiosk"; Stores on "Store wall" (fixed to
 * Store 001); "Sales iPad" on none; "Old TV" revoked.
 */

const text = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const studio = (locale: Locale) =>
  (locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The `other` branch of a `{count, plural, …}` message, `#` as `count`. */
const otherOf = (message: string, count: number) =>
  /other \{((?:[^{}]|\{[^{}]*\})*)\}/
    .exec(message)![1]!
    .replace("#", String(count));

/** A row's sentence that a scoped screen's limit goes. */
const limitRemoved = (locale: Locale, limit: string) =>
  fill(text(locale).showOnScreens.limitRemoved, { limit });

async function setup(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const seeded = await seedScreens(page, workspaceId, { stores: true });
  return { workspaceId, ...seeded };
}

/** The list, hydrated: its relative times follow the browser's clock. */
async function openList(page: Page, workspaceId: string, query = "") {
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards${query}`);
  // Hidden from the accessibility tree while a flyout opened by `query`
  // is open, but rendered.
  await clientRendered(
    page
      .getByTestId("content")
      .getByRole("list", { includeHidden: true })
      .last(),
  );
}

function list(page: Page, locale: Locale) {
  const t = text(locale).dashboardsPage;
  const grid = page.getByRole("list", { name: t.list });
  return {
    card: (name: string) => grid.getByRole("article", { name, exact: true }),
    menu: (name: string) =>
      grid
        .getByRole("article", { name, exact: true })
        .getByRole("button", { name: fill(t.menuLabel, { name }) }),
    onScreens: (count: number) =>
      count === 1
        ? /one \{([^}]*)\}/.exec(t.card.onScreens)![1]!.replace("#", "1")
        : otherOf(t.card.onScreens, count),
  };
}

function flyout(page: Page, locale: Locale) {
  const t = text(locale).showOnScreens;
  const dialog = page.getByRole("dialog", { name: t.title });
  return {
    dialog,
    box: (name: string) =>
      dialog.getByRole("checkbox", { name: new RegExp(`^${escape(name)}`) }),
    row: (name: string) =>
      dialog
        .locator("label")
        .filter({ hasText: new RegExp(`^${escape(name)}`) }),
    save: dialog.getByTestId("show-on-screens-save"),
  };
}

/** The PATCH requests to the workspace's screens, as they are sent. */
function patches(page: Page): Request[] {
  const sent: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && /\/devices\/[^/]+$/.test(request.url()))
      sent.push(request);
  });
  return sent;
}

/** A screen as the API has it now. */
async function deviceOf(page: Page, workspaceId: string, id: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/devices`,
  );
  expect(response.status()).toBe(200);
  const { devices } = (await response.json()) as {
    devices: { id: string; dashboardId: string | null; scope: unknown }[];
  };
  return devices.find((device) => device.id === id)!;
}

test("from a card's menu a screen is moved here; both dashboards' chips change", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, storesId, ids } = await setup(page, locale);
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await expect($.card("Lobby")).toContainText($.onScreens(3));
  await expect($.card("Stores")).toContainText($.onScreens(1));

  await hydrated($.menu("Stores"));
  await $.menu("Stores").click();
  await page
    .getByRole("menuitem", { name: t.dashboardsPage.menu.screens })
    .click();
  await expect(page).toHaveURL(
    `${ORIGIN}${onScreensHref(workspaceId, storesId, "list")}`,
  );
  const f = flyout(page, locale);
  await expect(f.dialog).toBeVisible();
  // Active screens only; what each shows now; the revoked one absent.
  await expect(f.box(STORE_SCREEN_NAMES.scoped)).toBeChecked();
  await expect(f.box(SCREEN_NAMES.revoked)).toHaveCount(0);
  await expect(f.row(STORE_SCREEN_NAMES.kiosk)).toContainText(
    fill(t.showOnScreens.row.showsOther, {
      name: "Lobby",
    }),
  );
  await expect(f.row(SCREEN_NAMES.handheld)).toContainText(
    t.showOnScreens.row.showsNone,
  );
  // It opens on itself (its screens arrive after it opens): a screen
  // reader reads the title and which dashboard; Tab goes on from there.
  await expect(f.dialog).toBeFocused();
  await expect(f.save).toBeDisabled();

  const sent = patches(page);
  await f.box(STORE_SCREEN_NAMES.kiosk).click();
  await expect(f.save).toHaveText(otherOf(t.showOnScreens.saveCount, 2));
  await f.save.click();
  await expect(f.dialog).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({
      hasText: otherOf(t.showOnScreens.saved, 2).replace("{name}", "Stores"),
    }),
  ).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON()).toEqual({ dashboardId: storesId });
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
  // The chips are read again.
  await expect($.card("Stores")).toContainText($.onScreens(2));
  await expect($.card("Lobby")).toContainText($.onScreens(2));
  // Back on the control that opened it.
  await expect($.menu("Stores")).toBeFocused();
  expect((await deviceOf(page, workspaceId, ids.kiosk)).dashboardId).toBe(
    storesId,
  );
});

test("a scoped screen is moved: the row warns, the save succeeds and the screen has no scope", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, dashboardId, ids } = await setup(page, locale);
  await openList(page, workspaceId, `?onscreens=${dashboardId}`);
  const f = flyout(page, locale);
  await expect(f.dialog).toBeVisible();
  await hydrated(f.box(STORE_SCREEN_NAMES.scoped));
  const limit = STORE_SCOPE.store.values[0];
  await expect(f.row(STORE_SCREEN_NAMES.scoped)).not.toContainText(limit);
  await f.box(STORE_SCREEN_NAMES.scoped).click();
  // Said before the click on Save.
  await expect(f.row(STORE_SCREEN_NAMES.scoped)).toContainText(
    limitRemoved(locale, limit),
  );
  const sent = patches(page);
  await expect(f.save).toHaveText(otherOf(t.showOnScreens.saveCount, 4));
  await f.save.click();
  await expect(f.dialog).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON()).toEqual({ dashboardId, scope: null });
  const moved = await deviceOf(page, workspaceId, ids.scoped);
  expect(moved.dashboardId).toBe(dashboardId);
  expect(moved.scope).toBeNull();
  // Opened directly: closing wrote the parameter away in place.
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
});

test("?onscreens=<unknown id> opens nothing and drops the parameter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await setup(page, locale);
  await openList(
    page,
    workspaceId,
    "?onscreens=00000000-0000-4000-8000-000000000000",
  );
  await expect(
    page.getByRole("alert").or(page.getByRole("status")).filter({
      hasText: t.showOnScreens.notFound,
    }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
});

test("ticks changed, then Back: the leave question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = common(locale);
  const { workspaceId, storesId } = await setup(page, locale);
  await openList(page, workspaceId);
  const $ = list(page, locale);
  await hydrated($.menu("Stores"));
  await $.menu("Stores").click();
  await page
    .getByRole("menuitem", { name: text(locale).dashboardsPage.menu.screens })
    .click();
  const f = flyout(page, locale);
  await f.box(SCREEN_NAMES.handheld).click();
  await expect(f.box(SCREEN_NAMES.handheld)).toBeChecked();

  const questions = page.getByRole("alertdialog");
  await page.goBack();
  await expect(questions).toHaveCount(1);
  await expect(questions).toContainText(c.leaveUnsaved);
  await questions.getByRole("button", { name: c.stay }).click();
  await expect(questions).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}${onScreensHref(workspaceId, storesId, "list")}`,
  );
  await expect(f.box(SCREEN_NAMES.handheld)).toBeChecked();

  // Leave: the flyout closes in place, nothing sent.
  const sent = patches(page);
  await page.goBack();
  await questions.getByRole("button", { name: c.leave }).click();
  await expect(f.dialog).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
  expect(sent).toHaveLength(0);
});

test('the second of three PATCHes answered 500 (route stubbed): "1 of 3 screens changed", two stay ticked', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).showOnScreens;
  const { workspaceId, storesId, ids } = await setup(page, locale);
  let calls = 0;
  await page.route(
    /\/v1\/workspaces\/[^/]+\/devices\/[^/]+$/,
    async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      calls += 1;
      if (calls === 2)
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "internal_error" }),
        });
      return route.fallback();
    },
  );
  await openList(page, workspaceId, `?onscreens=${storesId}`);
  const f = flyout(page, locale);
  // In the rows' order: Lobby entrance, Lobby TV, Reception kiosk.
  const three = [
    SCREEN_NAMES.offline,
    SCREEN_NAMES.online,
    STORE_SCREEN_NAMES.kiosk,
  ] as const;
  await hydrated(f.box(three[0]));
  for (const name of three) await f.box(name).click();
  await f.save.click();
  const alert = f.dialog.getByRole("alert");
  await expect(alert).toContainText(
    t.partial
      .replace("{done}", "1")
      .replace(/\{total, plural, .* other \{# ([^}]*)\}\}/, "3 $1"),
  );
  // What each screen still waiting will show.
  await expect(alert).toContainText(
    fill(t.outstanding, {
      list: new Intl.ListFormat(locale, { type: "conjunction" }).format(
        [SCREEN_NAMES.online, STORE_SCREEN_NAMES.kiosk].map((screen) =>
          fill(t.willShow, { screen, dashboard: "Stores" }),
        ),
      ),
    }),
  );
  expect(calls).toBe(2);
  // Open, every box still ticked: the first moved, the other two to try.
  await expect(f.dialog).toBeVisible();
  for (const name of three) await expect(f.box(name)).toBeChecked();
  await expect(f.save).toHaveText(otherOf(t.saveCount, 4));
  expect((await deviceOf(page, workspaceId, ids.offline)).dashboardId).toBe(
    storesId,
  );
  expect((await deviceOf(page, workspaceId, ids.online)).dashboardId).not.toBe(
    storesId,
  );

  // Saved again: only the two left are sent, and it closes.
  await f.save.click();
  await expect(f.dialog).toHaveCount(0);
  expect(calls).toBe(4);
  expect((await deviceOf(page, workspaceId, ids.kiosk)).dashboardId).toBe(
    storesId,
  );
});

test("the Studio's Show on screens is this flyout: it says the draft is not shown, moves a scoped screen, and the bar's count follows", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const s = studio(locale);
  const { workspaceId, dashboardId, ids } = await setup(page, locale);
  await openStudio(page, workspaceId, dashboardId);
  // An unsaved change: screens show the saved version, and the flyout
  // says so under its description.
  await addSlideButton(page, locale).click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await showOnScreensButton(page, locale, 3).click();
  const f = flyout(page, locale);
  await expect(f.dialog).toBeVisible();
  await expect(f.dialog).toContainText(s.showOnScreens.unsaved);
  const sent = patches(page);
  await f.box(STORE_SCREEN_NAMES.scoped).check();
  // Said on its row before Save.
  await expect(f.row(STORE_SCREEN_NAMES.scoped)).toContainText(
    limitRemoved(locale, STORE_SCOPE.store.values[0]),
  );
  await f.save.click();
  await expect(f.dialog).toBeHidden();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON()).toEqual({ dashboardId, scope: null });
  const moved = await deviceOf(page, workspaceId, ids.scoped);
  expect(moved.dashboardId).toBe(dashboardId);
  expect(moved.scope).toBeNull();
  // The Studio read the screens again: four show this dashboard now; the
  // draft is untouched.
  await expect(showOnScreensButton(page, locale, 4)).toBeVisible();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
});
