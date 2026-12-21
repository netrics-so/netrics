import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady, openPage } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import { becomeRole } from "./support/viewer.ts";
import { seedBuildWorkspace } from "./visual/build-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * Create dashboard (stage 3, plan Task 14; spec "Create dashboard"): New
 * dashboard opens the flyout as URL state (`?new=blank`), a name and
 * Create land in the new dashboard's Studio, and Back from there opens
 * the flyout again, empty. The old `#new-dashboard` ends on `?new=blank`;
 * `?new=nope` opens nothing (Review Focus 4); a viewer's `?new=blank`
 * opens nothing (Review Focus 3). A typed name is asked about before the
 * palette leaves; a failed request keeps the input and moves the focus
 * to its banner; a double click creates one dashboard (Review Focus 1).
 * Brand in German on a phone: nothing overflows.
 */

const text = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

const dashboardsUrl = (workspaceId: string, query = "") =>
  `${ORIGIN}/workspaces/${workspaceId}/dashboards${query}`;
const studioUrl = (workspaceId: string) =>
  new RegExp(
    `^${ORIGIN}/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}/studio$`,
  );

/** The flyout and the parts a journey uses. */
function flyout$(page: Page, locale: Locale) {
  const t = text(locale);
  const c = t.createDashboard;
  const flyout = page.getByRole("dialog", {
    name: t.dashboardsPage.newDashboard,
  });
  return {
    flyout,
    // The header's New dashboard (its copy in the pinned bar is not
    // reachable while the header shows).
    newDashboard: page
      .getByTestId("content")
      .getByRole("link", { name: t.dashboardsPage.newDashboard })
      .first(),
    name: flyout.getByRole("textbox", { name: c.name }),
    create: page.getByRole("button", { name: c.create }),
    choice: (name: string) =>
      flyout.getByRole("radio", { name: new RegExp(`^${name}`) }),
  };
}

async function openList(page: Page, workspaceId: string, query = "") {
  await openPage(page, `/workspaces/${workspaceId}/dashboards${query}`);
}

async function readDashboards(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboards`,
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as { dashboards: { name: string }[] })
    .dashboards;
}

test("New dashboard opens the flyout and the URL has new=blank; a name and Create land in the Studio", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).createDashboard;
  const { workspaceId } = await startWorkspace(page, locale);
  await openList(page, workspaceId);
  const $ = flyout$(page, locale);

  await hydrated($.newDashboard);
  await $.newDashboard.click();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect($.flyout).toBeVisible();
  await expect($.choice(t.choices.blank.title)).toBeChecked();
  // No name: refused at the field, nothing sent.
  await $.create.click();
  await expect($.name).toHaveAccessibleDescription(t.nameRequired);
  await expect($.name).toBeFocused();

  await $.name.fill("  Lobby wall  ");
  await $.flyout.getByRole("radio", { name: /, 9:16$/ }).click();
  await $.create.click();
  await expect(page).toHaveURL(studioUrl(workspaceId));
  // The name trimmed.
  expect((await readDashboards(page, workspaceId)).map((d) => d.name)).toEqual([
    "Lobby wall",
  ]);

  // Back from the Studio opens the flyout again, empty: a create never
  // steps back (leave-guard rule 3), and each opening is a new form.
  await page.goBack();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect($.flyout).toBeVisible();
  await expect($.name).toHaveValue("");
  await expect($.choice(t.choices.blank.title)).toBeChecked();
});

test("…/dashboards#new-dashboard ends on ?new=blank with the flyout open, and ?new=nope opens nothing and drops the parameter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const $ = flyout$(page, locale);

  await page.goto(`/workspaces/${workspaceId}/dashboards#new-dashboard`);
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect($.flyout).toBeVisible();

  await openList(page, workspaceId, "?new=nope");
  await expect(
    page.getByRole("alert").filter({ hasText: t.dashboardsPage.newGone }),
  ).toBeVisible();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The Overview's quick action links to the flyout's URL itself.
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const quick = page.getByRole("link", {
    name: (locale === "de" ? workspaceDe : workspaceEn).workspace.home
      .newDashboard,
  });
  await expect(quick).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/dashboards?new=blank`,
  );
});

test("a viewer who opens ?new=blank gets no flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const hint = (locale === "de" ? workspaceDe : workspaceEn).workspace
    .viewerHint;
  const { workspaceId } = await startWorkspace(page, locale);
  await becomeRole(workspaceId, "viewer");
  await openList(page, workspaceId, "?new=blank");
  await expect(
    page.getByRole("alert").filter({ hasText: hint.text }),
  ).toBeVisible();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId));
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a typed name, then the palette's Go to Screens: the leave question; Stay keeps the name", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = common(locale);
  const s = shell(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openList(page, workspaceId, "?new=blank");
  const $ = flyout$(page, locale);
  await expect($.flyout).toBeVisible();
  await hydrated($.name);
  await $.name.fill("Half done");

  await shortcutReady(page, "palette");
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByTestId("command-palette");
  await expect(palette).toBeVisible();
  await palette.getByRole("combobox").fill(s.items.screens);
  await expect(
    palette.getByRole("option", { name: new RegExp(`^${s.items.screens}`) }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  const question = page
    .getByRole("alertdialog")
    .filter({ hasText: c.leaveUnsaved });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: c.stay }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
  await expect($.flyout).toBeVisible();
  await expect($.name).toHaveValue("Half done");
});

test("a failed request shows the banner, keeps the input and takes the focus", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale).createDashboard;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.route(`**/v1/workspaces/${workspaceId}/dashboards`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "internal_error" }),
        })
      : route.fallback(),
  );
  await openList(page, workspaceId, "?new=blank");
  const $ = flyout$(page, locale);
  await hydrated($.name);
  await $.name.fill("Lobby wall");
  const classic = $.flyout.getByRole("radio", { name: /, 4:3$/ });
  await classic.click();
  await $.create.click();

  const banner = $.flyout.getByRole("alert").filter({ hasText: t.failed });
  await expect(banner).toBeVisible();
  await expect(banner).toBeFocused();
  await expect($.name).toHaveValue("Lobby wall");
  await expect(classic).toBeChecked();
  await expect(page).toHaveURL(dashboardsUrl(workspaceId, "?new=blank"));
});

test("Create clicked twice creates one dashboard", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  // The request takes a while: the second click lands while it runs.
  // Every POST is counted as it is sent: one still on its way when the
  // page has left for the Studio counts too.
  let posts = 0;
  await page.route(
    `**/v1/workspaces/${workspaceId}/dashboards`,
    async (route) => {
      if (route.request().method() === "POST") {
        posts += 1;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      await route.fallback();
    },
  );
  await openList(page, workspaceId, "?new=blank");
  const $ = flyout$(page, locale);
  await hydrated($.name);
  await $.name.fill("Lobby wall");
  await $.create.dblclick();
  await expect(page).toHaveURL(studioUrl(workspaceId));
  expect(posts).toBe(1);
  expect((await readDashboards(page, workspaceId)).map((d) => d.name)).toEqual([
    "Lobby wall",
  ]);
});

test("Brand at 375 px in German: nothing overflows", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "de",
    "the German words are the long ones",
  );
  const t = text("de").createDashboard;
  await page.setViewportSize({ width: 375, height: 812 });
  const seed = await seedBuildWorkspace(page, {
    locale: "de",
    brandApp: true,
  });
  await openList(page, seed.workspaceId, "?new=brand");
  const $ = flyout$(page, "de");
  await expect($.flyout).toBeVisible();
  await expect($.choice(t.choices.brand.title)).toBeChecked();
  const app = $.flyout.getByRole("combobox", { name: t.appOrSite });
  await hydrated(app);
  await app.click();
  await page.getByRole("option", { name: seed.names.brandApp }).click();
  await expect($.name).toHaveValue(seed.names.brandApp!);
  // The stored icon, its colour read: Create is free.
  // The icon decoded (not only its box): its natural width.
  await expect
    .poll(() =>
      $.flyout
        .locator("img")
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect($.create).not.toHaveAttribute("aria-disabled", "true");
  await expect(
    $.flyout.getByRole("textbox", { name: t.accent, exact: true }),
  ).toHaveAccessibleDescription(/:1/);
  await expectNoHorizontalOverflow(page);
  // Nor inside the flyout: every part fits its width.
  expect(
    await $.flyout.evaluate((sheet) =>
      [sheet, ...sheet.querySelectorAll("*")]
        .filter(
          (element) =>
            element.getBoundingClientRect().right >
            sheet.getBoundingClientRect().right + 1,
        )
        .map((element) => element.outerHTML.slice(0, 80)),
    ),
  ).toEqual([]);

  await $.create.click();
  await expect(page).toHaveURL(studioUrl(seed.workspaceId));
});
