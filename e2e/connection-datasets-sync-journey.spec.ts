import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import { choose } from "./support/select.ts";
import { bodyRows } from "./support/table.ts";
import { becomeViewer } from "./support/viewer.ts";
import {
  DATA_RUNS,
  OUTAGE_ERROR,
  seedDataWorkspace,
  UNBROKEN_ERROR,
} from "./visual/data-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * A source's Datasets and Sync tabs (plan Task 14), in English and
 * German, on the seeded Data workspace: the datasets table with its
 * switches, rows and retention; the schedule, the history and every run,
 * 25 to a page on the server (`?tab=sync&page=N`), a page past the end
 * going to the last; a viewer and an unfinished setup see the controls
 * read-only with the reason; a long provider error is cut with its whole
 * words as title and never widens the page; and both tabs work by the
 * keyboard alone, with Back and Forward across tabs and pages.
 */

const text = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectionPage as typeof sourcesEn.sources.connectionPage;
const health = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .syncHealth as typeof sourcesEn.sources.syncHealth;
const commonText = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const connections = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn)
    .connections as typeof workspaceEn.connections;

/** Runs the seed wrote for a source. */
const runsOf = (source: "healthy" | "failing") =>
  DATA_RUNS.filter((run) => run.source === source).length;

function tabs(page: Page, locale: Locale) {
  const t = text(locale);
  const nav = page.getByRole("navigation", { name: t.tabsLabel });
  return {
    nav,
    link: (tab: "overview" | "datasets" | "sync" | "settings") =>
      nav.getByRole("link", { name: t.tabs[tab] }),
    current: nav.locator('[aria-current="page"]'),
  };
}

function datasetsTable(page: Page, locale: Locale) {
  return page.getByRole("table", { name: text(locale).datasets.tableLabel });
}

function runsTable(page: Page, locale: Locale) {
  return page.getByRole("table", { name: text(locale).sync.runsTableLabel });
}

/** Presses Tab (or Shift+Tab) until `target` has the focus. */
async function tabTo(page: Page, target: Locator, backwards = false) {
  for (let i = 0; i < 80; i += 1) {
    if (await target.evaluate((element) => element === document.activeElement))
      return;
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");
  }
  throw new Error("tabTo: never reached the target by the keyboard");
}

async function sql<T>(run: (db: postgres.Sql) => Promise<T>): Promise<T> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    return await run(db);
  } finally {
    await db.end({ timeout: 5 });
  }
}

test("Datasets: a row per dataset with its state and retention; the retention changes in a flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  await gotoReady(page, `${base}?tab=datasets`);
  await expect(tabs(page, locale).current).toHaveText(t.tabs.datasets);

  // Railway's three data tables: always synced, so read-only switches.
  const table = datasetsTable(page, locale);
  const rows = bodyRows(table);
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    // The seed stores no rows: required tables say they are not
    // collected yet.
    await expect(row).toContainText(t.datasets.notCollected);
    await expect(row.getByRole("switch")).toBeChecked();
    await expect(row.getByRole("switch")).toHaveAttribute(
      "aria-readonly",
      "true",
    );
  }
  // How long each keeps its data is in its line, at every width.
  for (const row of await rows.all())
    await expect(row).toContainText(
      new RegExp(
        `${formatMessage(locale, t.datasets.keptFor, { days: 999 }).split("999")[0]}|${t.datasets.keptForever}`,
      ),
    );

  // Its retention, in a flyout from the row menu.
  const first = rows.first();
  const menuButton = first.getByRole("button");
  const datasetName = ((await menuButton.getAttribute("aria-label")) ?? "")
    .replace(fill(t.datasets.menuLabel, { name: "" }), "")
    .trim();
  expect(datasetName).not.toBe("");
  await menuButton.click();
  await page
    .getByRole("menuitem", { name: t.datasets.changeRetention })
    .click();
  const flyout = page.getByRole("dialog", {
    name: fill(t.datasets.retentionTitle, { name: datasetName }),
  });
  await expect(flyout).toBeVisible();
  const keep = flyout.getByRole("combobox", {
    name: connections(locale).retention.keepData,
  });
  await choose(keep, connections(locale).retention.days);
  await flyout.getByLabel(connections(locale).retention.daysLabel).fill("45");
  await flyout
    .getByRole("button", { name: connections(locale).retention.save })
    .click();
  await expect(flyout).toHaveCount(0);
  await expect(page.getByTestId("notice-announcer-polite")).toHaveText(
    connections(locale).retention.saved,
  );
  await expect(first).toContainText(
    formatMessage(locale, t.datasets.keptFor, { days: 45 }),
  );

  // Closing the flyout gives the focus back to the row's menu button.
  const trigger = first.getByRole("button", {
    name: fill(t.datasets.menuLabel, { name: datasetName }),
  });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("menuitem", { name: t.datasets.changeRetention })
    .press("Enter");
  await expect(flyout).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(flyout).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("Datasets: a viewer sees the switches read-only with the reason, no rows and no values", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  await becomeViewer(seed.workspaceId);
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  await gotoReady(page, `${base}?tab=datasets`);
  const table = datasetsTable(page, locale);
  await expect(bodyRows(table)).toHaveCount(3);
  // The reason, in words above the table.
  await expect(
    page
      .getByRole("region", { name: t.datasets.title })
      .getByText(t.reasons.cannotUpdate),
  ).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: t.datasets.columns.rows }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      name: connections(locale).detail.latestObservations,
    }),
  ).toHaveCount(0);
  // The menu's action says why it cannot be used.
  await bodyRows(table).first().getByRole("button").click();
  const change = page.getByRole("menuitem", {
    name: t.datasets.changeRetention,
  });
  await expect(change).toHaveAttribute("aria-disabled", "true");
});

test("Datasets: a source without data tables says so, with its latest values below", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, `${base}?tab=datasets`);
  await expect(page.getByText(t.datasets.emptyTitle)).toBeVisible();
  const latest = page.getByRole("region", {
    name: connections(locale).detail.latestObservations,
  });
  await expect(
    latest.getByText(connections(locale).detail.noObservations),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
});

test("Sync: the schedule, the history and every run, 25 to a page; Back and Forward go through pages and tabs", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const h = health(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  const total = runsOf("failing");
  expect(total).toBeGreaterThan(25);
  await gotoReady(page, base);

  // Overview's "All runs" leads to the Sync tab's table.
  await page.getByRole("link", { name: t.runs.allRuns }).click();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  const table = runsTable(page, locale);
  await expect(bodyRows(table)).toHaveCount(25);
  await expect(
    page.getByText(formatMessage(locale, h.count, { count: total }), {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: t.sync.scheduleTitle }),
  ).toBeVisible();
  await expect(page.getByTestId("sync-interval-value")).toBeVisible();
  await expect(
    page.getByRole("region", { name: t.sync.historyTitle }),
  ).toBeVisible();

  // Page 2: ?page= beside ?tab=sync.
  const pages = page.getByRole("navigation", { name: h.pagesLabel });
  await pages.getByRole("link", { name: h.next }).click();
  await expect(page).toHaveURL(`${base}?tab=sync&page=2`);
  await expect(bodyRows(table)).toHaveCount(total - 25);
  await expect(
    pages.getByText(fill(h.range, { from: 26, to: total, total })),
  ).toBeVisible();

  // Back: page 1, then Overview; Forward: page 1, page 2.
  await page.goBack();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(bodyRows(table)).toHaveCount(25);
  await page.goBack();
  await expect(page).toHaveURL(base);
  await expect(tabs(page, locale).current).toHaveText(t.tabs.overview);
  await page.goForward();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await page.goForward();
  await expect(page).toHaveURL(`${base}?tab=sync&page=2`);
  await expect(bodyRows(table)).toHaveCount(total - 25);

  // A page past the end, typed by hand, goes to the last page.
  await page.goto(`${base}?tab=sync&page=99`);
  await expect(page).toHaveURL(`${base}?tab=sync&page=2`);
  await expect(bodyRows(table)).toHaveCount(total - 25);
  for (const query of ["0", "-1", "abc"]) {
    await page.goto(`${base}?tab=sync&page=${query}`);
    await expect(bodyRows(table)).toHaveCount(25);
  }
});

test("Sync: a run's long unbroken provider error is whole in its row, the English marked; nothing scrolls sideways at 320 px", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `${base}?tab=sync`);
  const table = runsTable(page, locale);
  const row = bodyRows(table).filter({ hasText: UNBROKEN_ERROR });
  await expect(row).toHaveCount(1);
  await expect(row.getByText(UNBROKEN_ERROR)).toBeVisible();
  if (locale === "de")
    await expect(table.locator('[lang="en"]').first()).toBeAttached();
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
});

/**
 * Whether the text of `locator` is shown whole: its nearest box with a
 * layout of its own (an inline span, such as the German UI's
 * `lang="en"` words, has none) holds the whole error, is not clipped
 * (nothing scrolls or is clamped inside it) and lies within the page's
 * width.
 */
async function shownWhole(locator: Locator, text: string): Promise<boolean> {
  return locator.evaluate((element, whole) => {
    let box: Element | null = element;
    while (box && getComputedStyle(box).display === "inline")
      box = box.parentElement;
    if (!box || !(box.textContent ?? "").includes(whole)) return false;
    const rect = box.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      box.scrollHeight <= box.clientHeight + 1 &&
      box.scrollWidth <= box.clientWidth + 1 &&
      rect.left >= 0 &&
      rect.right <= document.documentElement.clientWidth + 1
    );
  }, text);
}

test("a failed run's 300-character error reads whole under its row at 375, 768, 1024 and 1330 px, on Sync and Overview", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connected!.ids.outage}`;
  expect(OUTAGE_ERROR.length).toBe(300);
  for (const path of [`${base}?tab=sync`, base]) {
    await gotoReady(page, path);
    for (const width of [375, 768, 1024, 1330]) {
      await page.setViewportSize({ width, height: 900 });
      const row = bodyRows(page.getByRole("table")).first();
      const error = row.getByText(OUTAGE_ERROR);
      await expect(error).toBeVisible();
      // Whole, wrapping under the row: no control, nothing measured.
      await expect.poll(() => shownWhole(error, OUTAGE_ERROR)).toBe(true);
    }
  }
});

test("an outage: one banner on every tab says what fails, since when, the last error, that netrics keeps trying, and what to do", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connected!.ids.outage}`;
  for (const path of [base, `${base}?tab=datasets`, `${base}?tab=sync`]) {
    await gotoReady(page, path);
    const banner = page
      .getByTestId("content")
      .locator('[data-slot="banner"]:visible');
    await expect(banner).toHaveCount(1);
    await expect(banner).toContainText(
      formatMessage(locale, t.problems.outageTitle, { count: 4 }),
    );
    await expect(banner).toContainText(t.problems.outageLastError);
    await expect(banner).toContainText(OUTAGE_ERROR.slice(0, 60));
    await expect(banner).toContainText(
      fill(t.problems.outageRetry, { time: "" }).split(".")[0]!,
    );
    await expect(banner).toHaveAttribute("data-tone", "error");
    // A quiet Try again in the banner; the header keeps the primary
    // Sync now (#1190).
    const again = banner.getByRole("button", {
      name: connections(locale).actions.tryAgain,
    });
    await expect(again).toBeVisible();
    await expect(again).toHaveAttribute("data-variant", "secondary");
    await expect(
      banner.getByRole("button", { name: connections(locale).actions.syncNow }),
    ).toHaveCount(0);
    await expect(
      page
        .locator('[data-slot="page-header"]')
        .getByRole("button", { name: connections(locale).actions.syncNow }),
    ).toHaveAttribute("data-variant", "primary");
  }
  // "See the runs" leads to the Sync tab's runs.
  await gotoReady(page, base);
  await page.getByRole("link", { name: t.problems.seeRuns }).click();
  await expect(page).toHaveURL(`${base}?tab=sync#sync-runs`);
  await expect(bodyRows(runsTable(page, locale))).toHaveCount(5);
  // Overview's account: an outage is a status, not a sign-in state.
  await gotoReady(page, base);
  const account = page.getByRole("region", { name: t.account.title });
  const d = connections(locale).detail;
  await expect(
    account.getByRole("definition").filter({ hasText: d.signInStates.ok }),
  ).toBeVisible();
  await expect(account).toContainText(d.status);
  await expect(account).toContainText(d.signIn);
});

test("one failed sync, its retries included, is a warning, not an outage; the second sync in a row makes it one, a success clears it (#1193)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const states = (locale === "de" ? workspaceDe : workspaceEn).health.states;
  const seed = await seedDataWorkspace(page, { locale, connected: true });
  const id = seed.connected!.ids.outage;
  const base = `/workspaces/${seed.workspaceId}/connections/${id}`;
  /** Failed syncs in a row, each with two failed retries (as the engine counts). */
  const failures = (count: number, state = "outage") =>
    sql(
      (db) => db`
        update connection_state set auth_state = ${state},
          consecutive_failures = ${count * 3}, failed_syncs = ${count}
        where connection_id = ${id}`,
    );
  const header = page.locator('[data-slot="page-header"]');
  const banner = page
    .getByTestId("content")
    .locator('[data-slot="banner"]:visible');

  await failures(1);
  await gotoReady(page, base);
  await expect(header.locator('[data-slot="status-chip"]').first()).toHaveText(
    states.sync_failed,
  );
  await expect(banner).toHaveCount(1);
  await expect(banner).toHaveAttribute("data-tone", "warning");
  await expect(banner).toContainText(
    formatMessage(locale, t.problems.outageTitle, { count: 1 }),
  );
  await expect(
    banner.getByRole("button", { name: connections(locale).actions.tryAgain }),
  ).toBeVisible();

  // The Connected list says the same, under Needs attention.
  await gotoReady(page, `/workspaces/${seed.workspaceId}/sources`);
  const row = page
    .getByRole("table", {
      name: (locale === "de" ? sourcesDe : sourcesEn).sources.connectedList
        .tableLabel,
    })
    .getByRole("row")
    .filter({ hasText: seed.connected!.names.outage });
  await expect(row).toContainText(states.sync_failed);

  await failures(2);
  await gotoReady(page, base);
  await expect(header.locator('[data-slot="status-chip"]').first()).toHaveText(
    states.outage,
  );
  await expect(banner).toHaveAttribute("data-tone", "error");
  await expect(banner).toContainText(
    formatMessage(locale, t.problems.outageTitle, { count: 2 }),
  );

  // A success stores "ok" and no failures: no banner, healthy.
  await failures(0, "ok");
  await gotoReady(page, base);
  await expect(header.locator('[data-slot="status-chip"]').first()).toHaveText(
    states.ok,
  );
  await expect(banner).toHaveCount(0);
});

test("a typed interval is not lost on a tab click without asking", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const i = connections(locale).syncInterval;
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.healthy}`;
  await gotoReady(page, `${base}?tab=sync`);
  await choose(page.getByRole("combobox", { name: i.label }), i.customOption);
  await page.getByLabel(i.minutes).fill("45");
  await tabs(page, locale).link("settings").click();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: commonText(locale).stay }).click();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await expect(page.getByLabel(i.minutes)).toHaveValue("45");
  await tabs(page, locale).link("settings").click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: commonText(locale).leave })
    .click();
  await expect(page).toHaveURL(`${base}?tab=settings`);
});

test("one dataset: one row with its switch, read-only as the connector needs it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedDataWorkspace(page, { locale, runs: false });
  const id = await sql(async (db) => {
    const [row] = await db<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, config)
      values (${seed.workspaceId}, 'http-check', 'Status page', '{}'::jsonb)
      returning id`;
    await db`
      insert into connection_state (connection_id, workspace_id, next_due_at)
      values (${row!.id}, ${seed.workspaceId}, now() + interval '10 years')`;
    return row!.id;
  });
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/connections/${id}?tab=datasets`,
  );
  const rows = bodyRows(datasetsTable(page, locale));
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByRole("switch")).toBeChecked();
  await expect(rows.first()).toContainText(text(locale).datasets.notCollected);
});

test("Sync: a source that is setting up has nothing to list, and its interval waits for the setup with the reason", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.pending}`;
  await gotoReady(page, `${base}?tab=sync`);
  await expect(
    page.getByText(connections(locale).detail.nothingSyncs),
  ).toBeVisible();
  await expect(bodyRows(runsTable(page, locale))).toHaveCount(0);
  const every = page.getByRole("combobox", {
    name: connections(locale).syncInterval.label,
  });
  await expect(every).toHaveAttribute("aria-readonly", "true");
  // The reason, in words under the control.
  await expect(
    page
      .getByRole("region", { name: t.sync.scheduleTitle })
      .getByText(t.reasons.finishSetupFirst)
      .first(),
  ).toBeVisible();
});

test("Sync: a source that needs re-authorisation keeps Reload history disabled, with the header's reason", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const id = seed.connectionIds!.failing;
  await sql(
    (db) =>
      db`update connection_state set auth_state = 'needs_reauthorization'
         where connection_id = ${id}`,
  );
  await gotoReady(
    page,
    `/workspaces/${seed.workspaceId}/connections/${id}?tab=sync`,
  );
  const reload = page
    .getByRole("region", { name: t.sync.historyTitle })
    .getByRole("button", { name: connections(locale).history.reload });
  await expect(reload).toHaveAttribute("aria-disabled", "true");
  // The reason describes it (and shows as its tooltip on keyboard focus).
  await expect(reload).toHaveAccessibleDescription(t.reasons.repairSignInFirst);
});

test("both tabs by the keyboard alone: tab links, a row's menu, the pages", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const h = health(locale);
  const seed = await seedDataWorkspace(page, { locale });
  const base = `/workspaces/${seed.workspaceId}/connections/${seed.connectionIds!.failing}`;
  await gotoReady(page, base);
  const nav = tabs(page, locale);

  // Datasets, by Tab and Enter.
  await tabTo(page, nav.link("datasets"));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}?tab=datasets`);
  await expect(nav.current).toHaveText(t.tabs.datasets);
  // A row's menu opens with Enter and closes with Escape, the focus back
  // on its button.
  const menu = bodyRows(datasetsTable(page, locale))
    .first()
    .getByRole("button");
  await tabTo(page, menu);
  await expect(menu).toBeFocused();
  expect(
    await menu.evaluate((element) => element.matches(":focus-visible")),
  ).toBe(true);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitem", { name: t.datasets.changeRetention }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();

  // Back up to the tabs, then Sync.
  await tabTo(page, nav.link("sync"), true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}?tab=sync`);
  // The interval's control and the next page, by the keyboard.
  await tabTo(
    page,
    page.getByRole("combobox", {
      name: connections(locale).syncInterval.label,
    }),
  );
  const next = page
    .getByRole("navigation", { name: h.pagesLabel })
    .getByRole("link", { name: h.next });
  await tabTo(page, next);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${base}?tab=sync&page=2`);

  // Back and Forward between pages and tabs.
  await page.goBack();
  await expect(page).toHaveURL(`${base}?tab=sync`);
  await page.goBack();
  await expect(page).toHaveURL(`${base}?tab=datasets`);
  await expect(nav.current).toHaveText(t.tabs.datasets);
  await page.goForward();
  await expect(nav.current).toHaveText(t.tabs.sync);
});
