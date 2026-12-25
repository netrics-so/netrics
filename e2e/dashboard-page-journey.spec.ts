import { expect, test, type Locator, type Page } from "@playwright/test";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { axHeadings } from "./support/headings.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { SCREEN_NAMES, seedScreens } from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { openPage } from "./support/ready.ts";

/**
 * The dashboard page (stage 3, plan Task 16; spec "Dashboard"): the
 * chrome around the dashboard surface. Its header holds the page's one
 * level-1 heading in both views (the scroll view's own name announces
 * itself one level lower); Show on screens is URL state (`?onscreens=1`)
 * and the header's chip follows a save; Delete asks, counting the
 * screens, and leaves for Dashboards by replace; a viewer sees Open in
 * Studio disabled with the reason; an unknown id is not found with the
 * way back; the view switch is a per-browser choice, not URL state; and
 * on a phone the primary action pins while the others fold into the
 * overflow menu.
 */

const text = (locale: Locale) => ({
  list: (locale === "de" ? dashboardsDe : dashboardsEn)
    .dashboardsPage as typeof dashboardsEn.dashboardsPage,
  screens: (locale === "de" ? dashboardsDe : dashboardsEn)
    .showOnScreens as typeof dashboardsEn.showOnScreens,
  view: (locale === "de" ? studioDe : studioEn)
    .dashboard as typeof studioEn.dashboard,
  tabs: (locale === "de" ? dashboardsDe : dashboardsEn)
    .slideTabs as typeof dashboardsEn.slideTabs,
  workspace: (locale === "de" ? workspaceDe : workspaceEn)
    .workspace as typeof workspaceEn.workspace,
});

/** The `one` or `other` branch of a `{count, plural, …}` message. */
const plural = (message: string, count: number) =>
  (count === 1
    ? /one \{([^}]*)\}/.exec(message)![1]!
    : /other \{((?:[^{}]|\{[^{}]*\})*)\}/.exec(message)![1]!
  ).replace("#", String(count));

/** A dashboard of `slides` slides, each with one text widget. */
async function textDashboard(
  page: Page,
  workspaceId: string,
  name: string,
  slides = 1,
  /** The slides hidden from screens, by index. */
  hidden: readonly number[] = [],
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name,
        slides: Array.from({ length: slides }, (_, n) => ({
          name: `Part ${n + 1}`,
          ...(hidden.includes(n) ? { enabled: false } : {}),
          widgets: [
            {
              type: "text",
              x: 0,
              y: 0,
              w: 4,
              h: 2,
              title: null,
              text: `Hello ${n + 1}`,
              options: { size: "body", align: "start" },
            },
          ],
        })),
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/** The page's header (not the pinned bar's copy of its primary action). */
const header = (page: Page) =>
  page.getByTestId("content").locator("header").first();

/** The view switch's two choices. */
function views(page: Page, locale: Locale) {
  const t = text(locale).view;
  const group = page.getByRole("radiogroup", { name: t.displayMode });
  return {
    group,
    scroll: group.getByRole("radio", { name: t.scrollView, exact: true }),
    screen: group.getByRole("radio", { name: t.screenView, exact: true }),
  };
}

async function open(page: Page, path: string, ready: Locator) {
  await page.goto(path);
  await hydrated(ready);
}

test("the page has one level-1 heading in scroll view and in screen view", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall");
  const view = views(page, locale);
  await open(page, `/workspaces/${workspaceId}/dashboards/${id}`, view.scroll);

  const surface = page.getByTestId("dashboard-surface");
  const levelOne = async () =>
    (await axHeadings(page))
      .filter((heading) => heading.level === 1)
      .map((heading) => heading.name);
  await view.scroll.click();
  await expect(view.scroll).toBeChecked();
  await expect(
    surface.getByRole("heading", { name: "Lobby wall" }),
  ).toBeVisible();
  // The page's <h1> alone; the scroll view's own name is one level lower,
  // its sections one more.
  await expect.poll(levelOne).toEqual(["Lobby wall"]);
  const headings = await axHeadings(page);
  expect(headings.filter((h) => h.name === "Lobby wall")).toEqual([
    { name: "Lobby wall", level: 1 },
    { name: "Lobby wall", level: 2 },
  ]);
  expect(headings.find((h) => h.name === "Part 1")?.level).toBe(3);

  await view.screen.click();
  await expect(view.screen).toBeChecked();
  await expect(
    surface.getByRole("region", { name: text(locale).tabs.label, exact: true }),
  ).toBeVisible();
  await expect.poll(levelOne).toEqual(["Lobby wall"]);
});

test("Show on screens opens the flyout at ?onscreens=1 and the chip changes after a save", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await seedScreens(page, workspaceId);
  const path = `/workspaces/${workspaceId}/dashboards/${dashboardId}`;
  const show = header(page).getByRole("link", {
    name: t.list.menu.screens,
  });
  await open(page, path, show);
  await expect(header(page)).toContainText(plural(t.list.card.onScreens, 2));

  await show.click();
  await expect(page).toHaveURL(`${path}?onscreens=1`);
  const dialog = page.getByRole("dialog", { name: t.screens.title });
  await expect(dialog).toBeVisible();
  const ipad = dialog.getByRole("checkbox", {
    name: new RegExp(`^${SCREEN_NAMES.handheld}`),
  });
  await hydrated(ipad);
  await ipad.click();
  await dialog.getByTestId("show-on-screens-save").click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(path);
  await expect(header(page)).toContainText(plural(t.list.card.onScreens, 3));
});

test("the minute's refresh while Show on screens is open and dirty, then Back and Leave: ?onscreens opens again (#1378)", async ({
  page,
}, testInfo) => {
  // The page reads itself again every minute (useServerRefresh). Were it
  // read while the flyout's history entry is on top, Back would land on
  // an entry with the tree from before, and opening the flyout by URL
  // state would do nothing until a reload. useRouteRefresh skips the
  // tick while the flyout is open.
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await seedScreens(page, workspaceId);
  const path = `/workspaces/${workspaceId}/dashboards/${dashboardId}`;
  await page.clock.install();
  const show = header(page).getByRole("link", {
    name: t.list.menu.screens,
  });
  await open(page, path, show);

  await show.click();
  await expect(page).toHaveURL(`${path}?onscreens=1`);
  const dialog = page.getByRole("dialog", { name: t.screens.title });
  const ipad = dialog.getByRole("checkbox", {
    name: new RegExp(`^${SCREEN_NAMES.handheld}`),
  });
  await hydrated(ipad);
  await ipad.click();
  // A minute and more: the periodic refresh is due.
  await page.clock.runFor(61_000);
  await page.waitForLoadState("networkidle");

  await page.goBack();
  const leave = page.getByRole("alertdialog");
  await expect(leave).toContainText(common.leaveUnsaved);
  await leave.getByRole("button", { name: common.leave, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(path);

  // Opening by URL state works again, without a reload.
  await show.click();
  await expect(page).toHaveURL(`${path}?onscreens=1`);
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(path);
});

test("Delete asks, counts the screens that go dark and returns to Dashboards", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).list;
  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await seedScreens(page, workspaceId);
  const list = `/workspaces/${workspaceId}/dashboards`;
  await openPage(page, list);
  await page
    .getByRole("list", { name: t.list })
    .getByRole("link", { name: "Lobby", exact: true })
    .click();
  await expect(page).toHaveURL(`${list}/${dashboardId}`);

  const more = header(page).getByRole("button", { name: t.moreActions });
  await hydrated(more);
  await more.click();
  await page.getByRole("menuitem", { name: t.menu.delete }).click();
  const question = page.getByRole("alertdialog", {
    name: fill(t.deleteTitle, { name: "Lobby" }),
  });
  await expect(question).toContainText(plural(t.deleteOnScreens, 2));
  await question
    .getByRole("button", { name: t.deleteConfirm, exact: true })
    .click();
  await expect(page).toHaveURL(list);
  expect(
    (
      await page.request.get(
        `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
      )
    ).status(),
  ).toBe(404);
  // Replaced, not pushed: Back never lands on the deleted dashboard.
  await page.goBack();
  await expect(page).not.toHaveURL(new RegExp(dashboardId));
});

test("a viewer sees Open in Studio disabled with its reason", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall");
  await becomeViewer(workspaceId);
  const studio = header(page).getByRole("button", {
    name: t.list.menu.studio,
  });
  await open(page, `/workspaces/${workspaceId}/dashboards/${id}`, studio);
  await expect(studio).toHaveAttribute("aria-disabled", "true");
  await expect(studio).toHaveAccessibleDescription(t.workspace.viewerHint.text);
  // No screen chip (no devices:view), no Delete for a viewer, and the old
  // note is gone: the reason is on the action.
  await expect(header(page)).not.toContainText(t.list.card.notShown);
  await expect(page.getByRole("note")).toHaveCount(0);
  // TV mode stays open to every role.
  await expect(
    header(page).getByRole("link", { name: t.list.menu.tv }),
  ).toBeVisible();
});

test("an unknown id shows not-found with the way back", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).workspace.routeStates;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/00000000-0000-4000-8000-000000000999`,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: t.notFoundTitle }),
  ).toBeVisible();
  const back = page.getByRole("link", { name: t.back });
  await hydrated(back);
  await back.click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/dashboards`);
});

/**
 * The page's not-found state is its own (`(page)/not-found.tsx`): a
 * deleted dashboard opened at its TV mode address keeps the bare 404,
 * never the admin page state with its way back, so a wall screen shows no
 * admin chrome. At its Studio address it is the Studio's own not-found
 * (stage 5, Task 7: answered 404 inside the shell), not the page's.
 */
test("a deleted dashboard: TV mode shows no admin chrome, the Studio its own not-found", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).workspace.routeStates;
  const studioStates = (locale === "de" ? studioDe : studioEn).studio
    .states as (typeof studioEn)["studio"]["states"];
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall");
  const removed = await page.request.delete(
    `/v1/workspaces/${workspaceId}/dashboards/${id}`,
    { headers: { origin: ORIGIN } },
  );
  expect(removed.status(), await removed.text()).toBeLessThan(300);
  // TV mode: streamed after its loading boundary, so the status is
  // already sent and the page itself is checked.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${id}/tv`);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: t.notFoundTitle }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: t.back })).toHaveCount(0);
  await expect(page.getByTestId("content")).toHaveCount(0);
  // The Studio: its own not-found, inside the shell, with status 404.
  const studio = await page.goto(
    `/workspaces/${workspaceId}/dashboards/${id}/studio`,
  );
  expect(studio?.status()).toBe(404);
  await expect(
    page
      .getByTestId("content")
      .getByRole("heading", { level: 1, name: studioStates.notFoundTitle }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: t.notFoundTitle }),
  ).toHaveCount(0);
});

test("the view switch is remembered per browser and is not in the URL", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall");
  const path = `/workspaces/${workspaceId}/dashboards/${id}`;
  const view = views(page, locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, path, view.scroll);
  // A laptop starts in screen view.
  await expect(view.screen).toBeChecked();
  await view.scroll.click();
  await expect(view.scroll).toBeChecked();
  await expect(page).toHaveURL(path);
  await page.reload();
  await hydrated(view.scroll);
  await expect(view.scroll).toBeChecked();
  await expect(
    page
      .getByTestId("dashboard-surface")
      .getByRole("heading", { name: "Lobby wall" }),
  ).toBeVisible();
  await expect(page).toHaveURL(path);
});

test("at 375 px the primary action is in the pinned bar and the others in the overflow menu", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).list;
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall", 8);
  await page.setViewportSize({ width: 375, height: 740 });
  const more = page.getByTestId("page-more");
  await open(page, `/workspaces/${workspaceId}/dashboards/${id}`, more);
  // In the header: only the primary action and the overflow menu.
  await expect(
    header(page).getByRole("link", { name: t.menu.studio }),
  ).toBeVisible();
  await expect(
    header(page).getByRole("link", { name: t.menu.tv }),
  ).toBeHidden();
  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    t.menu.screens,
    t.menu.tv,
    t.menu.duplicate,
    t.menu.delete,
  ]);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // Scrolled past the header: the bar pins with Open in Studio.
  const bar = page.getByTestId("page-bar");
  await page.mouse.move(180, 500);
  await page.mouse.wheel(0, 3000);
  await expect(bar).toHaveAttribute("data-pinned", "true");
  await expect(bar.getByRole("link", { name: t.menu.studio })).toBeVisible();
});

test("screen view: a tab per slide, the arrows choose, a hidden slide says so; Full screen is a toggle", async ({
  page,
}, testInfo) => {
  // The slide tabs (spec "The slide tabs"; web UI redesign, stage 5, Task
  // 18): the package's Tabs, the hidden slide's "(hidden)" on its second
  // line, the full screen Button with aria-pressed.
  const locale = testInfo.project.name as Locale;
  const t = text(locale).tabs;
  const { workspaceId } = await startWorkspace(page, locale);
  // Three slides, the second hidden from screens.
  const id = await textDashboard(page, workspaceId, "Lobby wall", 3, [1]);
  await page.setViewportSize({ width: 1280, height: 800 });
  const view = views(page, locale);
  await open(page, `/workspaces/${workspaceId}/dashboards/${id}`, view.screen);
  await expect(view.screen).toBeChecked();
  const tabs = page
    .getByTestId("dashboard-surface")
    .getByRole("tablist", { name: t.label, exact: true })
    .getByRole("tab");
  await expect(tabs).toHaveText(["Part 1", `Part 2${t.hidden}`, "Part 3"]);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Hello 1")).toBeVisible();
  // The arrows move the choice and the slide follows.
  await tabs.nth(0).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(page.getByText("Hello 2")).toBeVisible();
  await page.keyboard.press("End");
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Hello 3")).toBeVisible();
  // Full screen: a button that says whether it is on.
  const full = page.getByRole("button", { name: t.fullScreen, exact: true });
  await expect(full).toHaveAttribute("aria-pressed", "false");
});

test("at 375 px the view switch takes the whole width (#1303)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await textDashboard(page, workspaceId, "Lobby wall");
  await page.setViewportSize({ width: 375, height: 740 });
  const view = views(page, locale);
  await open(page, `/workspaces/${workspaceId}/dashboards/${id}`, view.scroll);
  const surface = page.getByTestId("dashboard-surface");
  await expect(surface).toBeVisible();
  const track = await view.group.boundingBox();
  const content = await surface.boundingBox();
  expect(track).not.toBeNull();
  expect(Math.round(track!.x)).toBe(Math.round(content!.x));
  expect(Math.round(track!.width)).toBe(Math.round(content!.width));
  // The two choices share it.
  const scroll = (await view.scroll.boundingBox())!;
  const screen = (await view.screen.boundingBox())!;
  expect(Math.abs(scroll.width - screen.width)).toBeLessThanOrEqual(1);
});
