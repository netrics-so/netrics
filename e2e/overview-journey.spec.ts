import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { hydrated } from "./support/hydrated.ts";
import { seedFailingSource } from "./support/failing-source.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { pairingLabels } from "./support/pairing.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { expectNoA11yViolations } from "./visual/variants.ts";

/*
 * The Overview (plan Task 17, spec "Overview"): the active project's
 * dashboards, the screens that show them and its sources, at a glance;
 * "Get started" for a project without dashboards; the viewer's hint; a
 * sign-in's outcome told once; and every entry point opening the real
 * thing (the pair flyout, a screen's flyout), with Back returning here.
 */

const home = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace.home;
const hint = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace.viewerHint;
const screens = (locale: Locale) =>
  (locale === "de" ? screensDe : screensEn).screens as typeof screensEn.screens;

const content = (page: Page) => page.getByTestId("content");
const overviewUrl = (workspaceId: string) =>
  new RegExp(`/workspaces/${workspaceId}$`);

async function send<T>(
  page: Page,
  method: "POST" | "PATCH",
  path: string,
  data: unknown,
): Promise<T> {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

/**
 * A project "Mobile apps", active, with seven dashboards made one after
 * the other ("App 1" the oldest, "App 7" the newest), "Elsewhere" outside
 * it, and screens written into the database: "Lobby TV" (online) and
 * "Lobby entrance" (offline for 3 days) on App 7, "Elsewhere TV" (online)
 * on Elsewhere, "Spare TV" (online, nothing shown) and "Old TV"
 * (revoked, App 7). With `empty`, the project gets no dashboard.
 */
async function seed(
  page: Page,
  locale: Locale,
  options: { empty?: boolean } = {},
) {
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;
  const projectId = (
    await send<{ project: { id: string } }>(page, "POST", `${ws}/projects`, {
      name: "Mobile apps",
    })
  ).project.id;
  const create = async (name: string, inProject: boolean) =>
    (
      await send<{ dashboard: { id: string } }>(
        page,
        "POST",
        `${ws}/dashboards`,
        { name, projectId: inProject ? projectId : null },
      )
    ).dashboard.id;
  const apps: string[] = [];
  if (!options.empty)
    for (let number = 1; number <= 7; number += 1)
      apps.push(await create(`App ${number}`, true));
  const elsewhere = await create("Elsewhere", false);
  await send(page, "PATCH", `${ws}/active-project`, { projectId });

  const newest = apps.at(-1) ?? null;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  const ids: Record<string, string> = {};
  try {
    const insert = async (
      name: string,
      dashboardId: string | null,
      seenMinutesAgo: number,
      revoked = false,
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into devices
          (workspace_id, name, platform, dashboard_id, last_seen_at, revoked_at)
        values (${workspaceId}, ${name}, 'tvos', ${dashboardId},
          ${new Date(Date.now() - seenMinutesAgo * 60_000)},
          ${revoked ? new Date() : null})
        returning id`;
      ids[name] = row!.id;
    };
    await insert("Lobby TV", newest, 1);
    await insert("Lobby entrance", newest, 3 * 24 * 60);
    await insert("Elsewhere TV", elsewhere, 1);
    await insert("Spare TV", null, 1);
    await insert("Old TV", newest, 60, true);
  } finally {
    await sql.end({ timeout: 5 });
  }
  return { workspaceId, projectId, ids };
}

test("a project with dashboards shows its counts, its six newest dashboards and only the screens that show them", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await seed(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(
    content(page).getByText(
      fill(t.description, {
        project: "Mobile apps",
        role: locale === "de" ? "Inhaber" : "owner",
      }),
    ),
  ).toBeVisible();

  // The three cards: the project's figures, each a link to the list it
  // counts, on the tile of what needs a person.
  const dashboards = page.getByTestId("overview-dashboards");
  await expect(dashboards).toContainText("7");
  await expect(dashboards).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/dashboards`,
  );
  const screensCard = page.getByTestId("overview-screens");
  await expect(screensCard).toContainText(
    fill(t.screens.title, { online: "1", total: "2" }),
  );
  await expect(screensCard).toContainText(
    fill(t.screens.offline, { count: "1" }),
  );
  await expect(screensCard).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/screens?show=offline`,
  );
  await expect(page.getByTestId("overview-sources")).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/sources`,
  );

  // Recently changed: the six newest, newest first; not App 1, not
  // Elsewhere.
  const recent = page.getByRole("region", { name: t.recent.title });
  const cards = recent.getByTestId("dashboard-card");
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText("App 7");
  await expect(cards.last()).toContainText("App 2");
  await expect(recent).not.toContainText("App 1");
  await expect(recent).not.toContainText("Elsewhere");
  // The card is the same as on Dashboards, without a menu.
  await expect(recent.getByRole("button")).toHaveCount(0);

  // Screens: only those showing the project's dashboards, what is wrong
  // first; nothing of another project, nothing empty, nothing revoked.
  const table = page.getByRole("table", { name: t.screenList.tableLabel });
  const links = table.getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toContainText("Lobby entrance");
  await expect(links.last()).toContainText("Lobby TV");
  for (const name of ["Elsewhere TV", "Spare TV", "Old TV"])
    await expect(table).not.toContainText(name);

  // The offline figure is the Screens page's Offline tile.
  await screensCard.click();
  await expect(page).toHaveURL(/\/screens\?show=offline$/);
  const s = screens(locale);
  await expect(
    page.getByRole("table", { name: s.tableLabel }).getByRole("link"),
  ).toHaveCount(1);
});

test("a project without dashboards shows Get started while the workspace has dashboards in another project", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await seed(page, locale, { empty: true });
  await gotoReady(page, `/workspaces/${workspaceId}`);

  const start = page.getByRole("region", { name: t.getStarted.title });
  await expect(start).toBeVisible();
  await expect(
    start.getByText(
      fill(t.getStarted.descriptionInProject, { project: "Mobile apps" }),
    ),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: t.recent.title })).toHaveCount(
    0,
  );
  // Nothing in the project yet: no row of zeros, Get started leads.
  await expect(page.getByTestId("overview-dashboards")).toHaveCount(0);
  const steps = start.getByRole("link");
  await expect(steps).toHaveCount(3);
  await expect(
    start.getByRole("link", {
      name: new RegExp(t.getStarted.steps.source.title),
    }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/connections/new`);
  await expect(
    start.getByRole("link", {
      name: new RegExp(t.getStarted.steps.dashboard.title),
    }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/dashboards?new=blank`);
  await expect(
    start.getByRole("link", {
      name: new RegExp(t.getStarted.steps.screen.title),
    }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/screens?pair=1`);
});

test("All projects counts the workspace", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await seed(page, locale);
  await send(page, "PATCH", `/v1/workspaces/${workspaceId}/active-project`, {
    projectId: null,
  });
  await gotoReady(page, `/workspaces/${workspaceId}`);

  await expect(page.getByTestId("overview-dashboards")).toContainText("8");
  // Every screen that is not revoked, as the Screens page's header.
  const card = page.getByTestId("overview-screens");
  await expect(card).toContainText(
    fill(t.screens.title, { online: "3", total: "4" }),
  );
  await expect(card).toContainText(t.screens.inWorkspace);
  const table = page.getByRole("table", { name: t.screenList.tableLabel });
  await expect(table.getByRole("link")).toHaveCount(4);
  await expect(table).not.toContainText("Old TV");
  await page.goto(`/workspaces/${workspaceId}/screens`);
  await expect(
    page.getByText(
      fill(screens(locale).description, { online: "3", total: "4" }),
    ),
  ).toBeVisible();
});

test("a viewer has no actions and reads the hint with its Team link", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await seed(page, locale);
  await becomeViewer(workspaceId);
  await gotoReady(page, `/workspaces/${workspaceId}`);

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    content(page).getByRole("link", { name: t.newDashboard }),
  ).toHaveCount(0);
  await expect(
    content(page).getByRole("button", { name: t.moreActions }),
  ).toHaveCount(0);
  // Viewers cannot see screens: no card, no section, no link to them.
  await expect(page.getByTestId("overview-screens")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: t.screenList.title }),
  ).toHaveCount(0);
  const note = page.getByRole("note").filter({ hasText: hint(locale).text });
  await expect(note).toBeVisible();
  await note.getByRole("link", { name: hint(locale).team }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}/team$`));
});

test("?oauth=error shows the alert and the parameter is gone after it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // A source that needs attention: its Banner would show, but the OAuth
  // outcome comes first (one Banner per page).
  await seedFailingSource(workspaceId, null);
  await gotoReady(page, `/workspaces/${workspaceId}?oauth=denied`);
  const alert = page.getByRole("alert").filter({ hasText: t.oauth.failed });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText(t.oauth.outcome.denied);
  await expect(page).toHaveURL(overviewUrl(workspaceId));
  // The one banner: no second one beside it.
  await expect(page.getByTestId("overview-attention")).toHaveCount(0);
  // Without the outcome, the attention Banner is the one.
  await page.reload();
  await expect(page.getByTestId("overview-attention")).toBeVisible();
});

test("Pair a screen opens the Screens flyout", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId } = await seed(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  // The header's menu (its pinned bar's copy is hidden at the top).
  const more = content(page)
    .getByRole("button", { name: t.moreActions })
    .filter({ visible: true });
  await hydrated(more);
  await more.click();
  await page.getByRole("menuitem", { name: t.pairScreen }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/screens\\?pair=1$`),
  );
  await expect(
    page.getByRole("dialog", { name: pairingLabels(locale).flyoutTitle }),
  ).toBeVisible();
  // Back returns to the Overview.
  await page.goBack();
  await expect(page).toHaveURL(overviewUrl(workspaceId));
  await expect(page.getByTestId("overview-screens")).toBeVisible();
});

test("a screen row opens that screen's flyout", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = home(locale);
  const { workspaceId, ids } = await seed(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const row = page
    .getByRole("table", { name: t.screenList.tableLabel })
    .getByRole("link", { name: /^Lobby TV/ });
  await hydrated(row);
  await row.click();
  await expect(page).toHaveURL(
    new RegExp(
      `/workspaces/${workspaceId}/screens\\?screen=${ids["Lobby TV"]}$`,
    ),
  );
  await expect(page.getByRole("dialog", { name: /Lobby TV/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(overviewUrl(workspaceId));
});

test("…/?disconnected=revoked&provider=google ends on Sources with its notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const notices = (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectedList.notices;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(
    `/workspaces/${workspaceId}?disconnected=revoked&provider=google`,
  );
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources`),
  );
  await expect(
    page.getByText(fill(notices.disconnected, { name: "Google" })).first(),
  ).toBeVisible();
});

test("dark theme: every action is readable", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await seed(page, locale);
  await page
    .context()
    .addCookies([{ name: THEME_COOKIE, value: "dark", url: ORIGIN }]);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await hydrated(page.getByTestId("new-dashboard").first());
  await expectNoA11yViolations(page, [], ['[data-testid="content"]']);
});
