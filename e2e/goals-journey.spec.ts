import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { goalsDe } from "../apps/web/src/messages/goals/de.ts";
import { goalsEn } from "../apps/web/src/messages/goals/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { fill, type Locale } from "./support/labels.ts";
import { flyout, opened } from "./support/layers.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import {
  canvasGroup,
  goalButton,
  goalField,
  goalFlyout,
  openStudio,
  reviewNote,
  saveButton,
  stateText,
  studioHeading,
  widgetTypeField,
} from "./support/studio.ts";
import { bodyRows } from "./support/table.ts";
import { becomeViewer } from "./support/viewer.ts";
import { openPage } from "./support/ready.ts";

/**
 * The Goals page (stage 3 of the web UI redesign, spec "Goals"): a list
 * page with filter tiles, a search and a table, and the goal flyout as URL
 * state (`?goal=new|<id>`). Review Focus 1 (unsaved work behind a flyout
 * that is URL state), 3 (a viewer), 4 (a goal that is gone) and 5 (an
 * amount metric without a currency).
 */

const text = (locale: Locale) => {
  const de = locale === "de";
  const goals = (de ? goalsDe : goalsEn).goals as (typeof goalsEn)["goals"];
  return {
    list: goals.list,
    flyout: goals.flyout,
    common: (de ? commonDe : commonEn).common as (typeof commonEn)["common"],
    shell: (de ? shellDe : shellEn).shell as (typeof shellEn)["shell"],
  };
};

const DAY = 86_400_000;

type Seeded = {
  workspaceId: string;
  goals: { visitors: string; stretch: string; signups: string };
  names: { visitors: string; stretch: string; signups: string };
  lobbyId: string;
  /** The Apple Ads source (ad spend in Germany, campaign c-1). */
  ads: string;
};

async function send<T>(
  page: Page,
  method: "POST" | "PUT",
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
 * A workspace with a demo source (1,200 visitors a day), an Apple Ads
 * source (€620 of ad spend today, in Germany) and three goals: "Visitors"
 * (1,000: reached), "Visitor stretch" (3,000: in progress) and "Signups"
 * (no data). "Lobby" shows Visitors on a gauge.
 */
async function seedGoals(page: Page, locale: Locale): Promise<Seeded> {
  const { workspaceId } = await startWorkspace(page, locale);
  const de = locale === "de";
  const names = {
    visitors: de ? "Besucher" : "Visitors",
    stretch: de ? "Besucher-Ziel" : "Visitor stretch",
    signups: de ? "Anmeldungen" : "Signups",
  };
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  let demo: string;
  let ads: string;
  try {
    const source = async (connector: string, name: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, ${connector}, ${name}, false)
        returning id`;
      await sql`
        insert into connection_state (connection_id, workspace_id,
          backfilled_datasets, last_success_at, poll_interval_seconds,
          next_due_at)
        values (${row!.id}, ${workspaceId}, '{}'::jsonb, now(), 31536000,
          now() + interval '10 years')`;
      return row!.id;
    };
    demo = await source("demo", "Demo sites");
    ads = await source("apple-ads", "Search ads");
    const today = Math.floor(Date.now() / DAY) * DAY;
    for (let offset = 0; offset <= 3; offset += 1)
      await sql`
        insert into observations
          (workspace_id, connection_id, metric_definition_id, dimensions,
           source_timestamp, value)
        select ${workspaceId}, ${demo}, m.id,
          ${sql.json({ resource: "site-1" })},
          ${new Date(today - offset * DAY)}, 1200
        from metric_definitions m
        where m.connector_id = 'demo' and m.key = 'demo.visitors'`;
    await sql`
      insert into observations
        (workspace_id, connection_id, metric_definition_id, dimensions,
         source_timestamp, value)
      select ${workspaceId}, ${ads}, m.id,
        ${sql.json({ resource: "app-1", campaign: "c-1", country: "DE", currency: "EUR" })},
        ${new Date(today)}, 62000
      from metric_definitions m
      where m.connector_id = 'apple-ads' and m.key = 'apple_ads.spend'`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const ws = `/v1/workspaces/${workspaceId}`;
  const goal = async (
    name: string,
    metricKey: string,
    aggregation: "last" | "sum",
    target: number,
  ) =>
    (
      await send<{ goal: { id: string } }>(page, "POST", `${ws}/goals`, {
        name,
        connectionId: demo,
        metricKey,
        aggregation,
        period: "this_month",
        target,
      })
    ).goal.id;
  const goals = {
    visitors: await goal(names.visitors, "demo.visitors", "last", 1_000),
    stretch: await goal(names.stretch, "demo.visitors", "last", 3_000),
    signups: await goal(names.signups, "demo.signups", "sum", 500),
  };
  const lobbyId = (
    await send<{ dashboard: { id: string } }>(
      page,
      "POST",
      `${ws}/dashboards`,
      {
        name: "Lobby",
        slides: [
          {
            widgets: [
              { type: "gauge", x: 0, y: 0, w: 4, h: 3, goalId: goals.visitors },
            ],
          },
        ],
      },
    )
  ).dashboard.id;
  return { workspaceId, goals, names, lobbyId, ads };
}

const goalsPath = (workspaceId: string, query = "") =>
  `/workspaces/${workspaceId}/goals${query}`;

const table = (page: Page, locale: Locale) =>
  page.getByRole("table", { name: text(locale).list.tableLabel });

const rowLink = (page: Page, locale: Locale, name: string) =>
  bodyRows(table(page, locale)).getByRole("link", {
    // The name, then its line ("Visitors Visitors · …"), not a longer name.
    name: new RegExp(`^${name}( |$)`),
  });

const question = (page: Page) => page.getByRole("alertdialog");

/** Chooses the one option of an open Select or Combobox that matches. */
async function chooseMatching(page: Page, control: Locator, name: RegExp) {
  await control.click();
  const popup = page.getByRole("listbox");
  await popup.getByRole("option", { name }).click();
  await expect(popup).toHaveCount(0);
}

/** The goals page, loaded and hydrated (the shell and the page). */
async function openGoals(page: Page, locale: Locale, path: string) {
  await openPage(page, path);
  await expect(table(page, locale)).toBeVisible();
}

test("New goal for a revenue metric needs a currency; with one it is created and its row shows the value of the target", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId));
  // The header's copy: the pinned bar's is out of reach until it pins.
  await page.getByRole("button", { name: t.list.newGoal, exact: true }).click();
  const sheet = flyout(page);
  await opened(sheet);
  await expect(page).toHaveURL(/[?&]goal=new/);
  await sheet.getByRole("textbox", { name: t.flyout.name }).fill("Ad budget");
  await choose(
    sheet.getByRole("combobox", { name: t.flyout.source }),
    "Search ads",
  );
  // Ad spend by campaign / country (Apple Ads' own dimensions).
  const metric = sheet.getByRole("combobox", { name: t.flyout.metric });
  // "Ad spend (per Campaign / Country / Currency)", in the connector's
  // words for the language.
  await chooseMatching(
    page,
    metric,
    locale === "de" ? /^Werbeausgaben \(/ : /^Ad spend \(/,
  );
  await expect(metric).toContainText(
    locale === "de" ? "Werbeausgaben" : "Ad spend",
  );
  const currency = sheet.getByRole("combobox", { name: t.flyout.currency });
  await expect(currency).toBeVisible();
  await sheet.getByRole("textbox", { name: t.flyout.target }).fill("1000");
  await sheet.getByRole("button", { name: t.flyout.create }).click();
  // Refused at the currency, nothing sent: the flyout stays.
  await expect(sheet).toContainText(t.flyout.errors.currencyRequired);
  await expect(currency).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/[?&]goal=new/);

  // Exactly EUR, the one currency this period ("EUR · €620.00").
  await chooseMatching(page, currency, /^EUR/);
  await expect(
    sheet.getByRole("textbox", {
      name: fill(t.flyout.targetIn, { unit: "EUR" }),
    }),
  ).toHaveValue("1000");
  await sheet.getByRole("button", { name: t.flyout.create }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  const row = bodyRows(table(page, locale)).filter({ hasText: "Ad budget" });
  await expect(row).toHaveCount(1);
  const target = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
  }).format(1000);
  await expect(row).toContainText(target);
  await expect(row.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "62",
  );
});

test("a row opens the flyout at ?goal=<id>; reload opens it; Back closes it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId, goals, names } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId));
  await rowLink(page, locale, names.stretch).click();
  const sheet = flyout(page);
  await opened(sheet);
  await expect(page).toHaveURL(new RegExp(`[?&]goal=${goals.stretch}`));
  await expect(
    sheet.getByRole("heading", { name: names.stretch }),
  ).toBeVisible();

  await page.reload();
  await opened(sheet);
  await expect(
    sheet.getByRole("heading", { name: names.stretch }),
  ).toBeVisible();
  // A direct load: closing writes the parameter away in place.
  await sheet.getByRole("button", { name: text(locale).common.cancel }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);

  await rowLink(page, locale, names.stretch).click();
  await opened(sheet);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(question(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
});

test("?goal=<deleted id> shows the list and an error notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await seedGoals(page, locale);
  await openGoals(
    page,
    locale,
    goalsPath(
      workspaceId,
      "?goal=00000000-0000-4000-8000-00000000dead&show=reached",
    ),
  );
  await expect(page.getByText(t.list.goalGone).first()).toBeVisible();
  await expect(flyout(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  // The rest of the URL stays.
  await expect(page).toHaveURL(/[?&]show=reached/);
  await expect(bodyRows(table(page, locale))).toHaveCount(1);
});

test("a viewer opens ?goal=new and gets nothing; a row opens read-only", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, names } = await seedGoals(page, locale);
  await becomeViewer(workspaceId);
  await openGoals(page, locale, goalsPath(workspaceId, "?goal=new"));
  await expect(flyout(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  const newGoal = page.getByRole("button", {
    name: t.list.newGoal,
    exact: true,
  });
  await expect(newGoal).toHaveAttribute("aria-disabled", "true");
  // No row menu: nothing to edit or delete.
  await expect(
    table(page, locale).getByRole("button", {
      name: fill(t.list.menuLabel, { name: names.visitors }),
      exact: true,
    }),
  ).toHaveCount(0);

  await rowLink(page, locale, names.visitors).click();
  const sheet = flyout(page);
  await opened(sheet);
  await expect(
    sheet.getByRole("textbox", { name: t.flyout.name }),
  ).toHaveAttribute("readonly", "");
  await expect(sheet.getByRole("button", { name: t.flyout.save })).toHaveCount(
    0,
  );
  await expect(
    sheet.getByRole("button", { name: t.flyout.delete }),
  ).toHaveCount(0);
  await sheet.getByRole("button", { name: t.common.close }).last().click();
  await expect(sheet).toHaveCount(0);
});

test("?show=reached, then a row opens its flyout; a changed target, then browser Back: the question; Leave closes the flyout and the URL keeps show=reached; then the palette with a changed target: the question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, goals, names } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId, "?show=reached"));
  await expect(bodyRows(table(page, locale))).toHaveCount(1);
  await rowLink(page, locale, names.visitors).click();
  const sheet = flyout(page);
  await opened(sheet);
  await expect(page).toHaveURL(new RegExp(`[?&]goal=${goals.visitors}`));
  await expect(page).toHaveURL(/[?&]show=reached/);
  const target = sheet.getByRole("textbox", { name: t.flyout.target });
  await target.fill("1500");

  await page.goBack();
  await expect(question(page)).toHaveCount(1);
  await expect(question(page)).toContainText(t.common.leaveUnsaved);
  await expect(sheet).toBeVisible();
  await question(page).getByRole("button", { name: t.common.leave }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  await expect(page).toHaveURL(/[?&]show=reached/);
  await expect(bodyRows(table(page, locale))).toHaveCount(1);

  // Again, and this time the palette.
  await rowLink(page, locale, names.visitors).click();
  await opened(sheet);
  await target.fill("2000");
  await shortcutReady(page, "palette");
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByTestId("command-palette");
  await expect(palette.getByRole("combobox")).toBeFocused();
  await palette.getByRole("combobox").fill(t.shell.items.dashboards);
  await page.keyboard.press("Enter");
  await expect(question(page)).toBeVisible();
  await question(page).getByRole("button", { name: t.common.stay }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(target).toHaveValue("2000");
  await expect(page).toHaveURL(/\/goals\?/);
});

test("Delete names the dashboards whose gauges use it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, names } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId));
  await table(page, locale)
    .getByRole("button", {
      name: fill(t.list.menuLabel, { name: names.visitors }),
      exact: true,
    })
    .click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  const confirm = question(page);
  await expect(confirm).toContainText(
    fill(t.list.deleteTitle, { name: names.visitors }),
  );
  await expect(confirm).toContainText(
    fill(t.list.deleteUsedOn, { names: "Lobby" }),
  );
  await confirm.getByRole("button", { name: t.list.deleteConfirm }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(rowLink(page, locale, names.visitors)).toHaveCount(0);
  await expect(bodyRows(table(page, locale))).toHaveCount(2);
  // The focus goes on to the row that took its place (Visitors was last
  // in English, before "Besucher-Ziel" in German: the stretch either way).
  await expect(rowLink(page, locale, names.stretch)).toBeFocused();

  // A goal no gauge shows says so.
  await table(page, locale)
    .getByRole("button", {
      name: fill(t.list.menuLabel, { name: names.signups }),
      exact: true,
    })
    .click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  await expect(question(page)).toContainText(t.list.deleteNotUsed);
  await question(page).getByRole("button", { name: t.common.cancel }).click();
  await expect(bodyRows(table(page, locale))).toHaveCount(2);

  // From its flyout: the focus goes to the row after it too.
  await rowLink(page, locale, names.signups).click();
  const sheet = flyout(page);
  await opened(sheet);
  await sheet.getByRole("button", { name: t.flyout.delete }).click();
  await question(page)
    .getByRole("button", { name: t.list.deleteConfirm })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(bodyRows(table(page, locale))).toHaveCount(1);
  await expect(rowLink(page, locale, names.stretch)).toBeFocused();
  // The flyout closed by Back (it was opened from the list, not edited):
  // one Back more leaves Goals, no second list entry is left behind.
  await expect(page).not.toHaveURL(/goal=/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/goals/);
});

test("a goal deleted from its flyout, then Forward onto the flyout's entry: the goal is gone, said once, and no flyout opens", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, goals, names } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId));
  await rowLink(page, locale, names.signups).click();
  const sheet = flyout(page);
  await opened(sheet);
  await sheet.getByRole("button", { name: t.flyout.delete }).click();
  await question(page)
    .getByRole("button", { name: t.list.deleteConfirm })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(rowLink(page, locale, names.signups)).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  await expect(page.getByText(t.list.goalGone)).toHaveCount(0);

  // The flyout closed by Back: its entry is ahead, with the deleted id.
  await page.goForward();
  await expect(page.getByText(t.list.goalGone).first()).toBeVisible();
  await expect(flyout(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(new RegExp(`goal=${goals.signups}`));
});

test("?goal=new opened directly, a goal created, then another saved: Back never brings the empty New goal back", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seeded = await seedGoals(page, locale);
  const { workspaceId } = seeded;
  const goal = await adSpendGoal(page, seeded, "Ad budget DE");
  // The flyout is modal: the list behind it is out of reach meanwhile.
  await openPage(page, goalsPath(workspaceId, "?goal=new"));
  const sheet = flyout(page);
  await opened(sheet);
  await sheet.getByRole("textbox", { name: t.flyout.name }).fill("Ad budget");
  await choose(
    sheet.getByRole("combobox", { name: t.flyout.source }),
    "Search ads",
  );
  await chooseMatching(
    page,
    sheet.getByRole("combobox", { name: t.flyout.metric }),
    locale === "de" ? /^Werbeausgaben \(/ : /^Ad spend \(/,
  );
  await chooseMatching(
    page,
    sheet.getByRole("combobox", { name: t.flyout.currency }),
    /^EUR/,
  );
  await sheet
    .getByRole("textbox", { name: fill(t.flyout.targetIn, { unit: "EUR" }) })
    .fill("1000");
  await sheet.getByRole("button", { name: t.flyout.create }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  await expect(
    bodyRows(table(page, locale)).filter({ hasText: "Ad budget" }),
  ).toHaveCount(2);

  // Another goal edited and saved: its flyout closes by Back.
  await rowLink(page, locale, "Ad budget DE").click();
  await opened(sheet);
  await sheet
    .getByRole("textbox", { name: fill(t.flyout.targetIn, { unit: "EUR" }) })
    .fill("2000");
  await sheet.getByRole("button", { name: t.flyout.save }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(new RegExp(`goal=${goal.id}`));

  // Back: never the empty New goal flyout the page was opened with.
  await page.goBack();
  await expect(page).not.toHaveURL(/goal=new/);
  await expect(flyout(page)).toHaveCount(0);
});

type GoalRecord = {
  id: string;
  version: number;
  target: number;
  dimensions: Record<string, string>;
};

/** An amount goal with filters: ad spend for app-1 in EUR, in Germany. */
async function adSpendGoal(page: Page, seeded: Seeded, name: string) {
  return (
    await send<{ goal: GoalRecord }>(
      page,
      "POST",
      `/v1/workspaces/${seeded.workspaceId}/goals`,
      {
        name,
        connectionId: seeded.ads,
        metricKey: "apple_ads.spend",
        aggregation: "sum",
        period: "this_month",
        dimensions: { resource: "app-1", currency: "EUR", country: "DE" },
        target: 100_000,
      },
    )
  ).goal;
}

/** Germany as the filter shows a country, in the language. */
const germany = (locale: Locale) =>
  new Intl.DisplayNames(locale, { type: "region" }).of("DE")!;

async function readGoal(page: Page, workspaceId: string, id: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/goals/${id}`,
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as { goal: GoalRecord }).goal;
}

test("an edited goal is saved with its version and keeps its filters; the flyout closes by Back and leaves no entry", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seeded = await seedGoals(page, locale);
  const { workspaceId } = seeded;
  const goal = await adSpendGoal(page, seeded, "Ad budget DE");
  await openGoals(page, locale, goalsPath(workspaceId));
  const before = page.url();
  await rowLink(page, locale, "Ad budget DE").click();
  const sheet = flyout(page);
  await opened(sheet);
  await expect(page).toHaveURL(new RegExp(`[?&]goal=${goal.id}`));
  // Nothing changed yet: Save says so and sends nothing.
  const save = sheet.getByRole("button", { name: t.flyout.save });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toHaveAccessibleDescription(t.common.nothingToSave);
  // Its filter shows (Country: Germany).
  await expect(
    sheet.getByRole("combobox", {
      name: fill(t.flyout.filterValue, { number: 1 }),
    }),
  ).toContainText(germany(locale));

  const target = sheet.getByRole("textbox", {
    name: fill(t.flyout.targetIn, { unit: "EUR" }),
  });
  await expect(target).toHaveValue("1000");
  await target.fill("2000");
  const put = page.waitForRequest(
    (request) =>
      request.method() === "PUT" && request.url().endsWith(`/goals/${goal.id}`),
  );
  await save.click();
  const body = (await put).postDataJSON() as GoalRecord;
  expect(body.version).toBe(goal.version);
  expect(body.target).toBe(200_000);
  expect(body.dimensions).toEqual({
    resource: "app-1",
    currency: "EUR",
    country: "DE",
  });
  await expect(sheet).toHaveCount(0);
  await expect(page).not.toHaveURL(/goal=/);
  const saved = await readGoal(page, workspaceId, goal.id);
  expect(saved.version).toBe(goal.version + 1);
  expect(saved.target).toBe(200_000);
  expect(saved.dimensions).toEqual(body.dimensions);
  const row = bodyRows(table(page, locale)).filter({
    hasText: "Ad budget DE",
  });
  await expect(row).toContainText(
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 0,
    }).format(2000),
  );
  // Closed by Back: the list's entry is the one before the flyout, and one
  // Back more leaves Goals (no second list entry).
  expect(page.url()).toBe(before);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/goals/);
});

test("Add filter on a goal: the new filter is saved and the ones not touched are kept", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const seeded = await seedGoals(page, locale);
  const goal = await adSpendGoal(page, seeded, "Ad budget DE");
  await openGoals(page, locale, goalsPath(seeded.workspaceId));
  await rowLink(page, locale, "Ad budget DE").click();
  const sheet = flyout(page);
  await opened(sheet);
  await sheet.getByRole("button", { name: t.flyout.addFilter }).click();
  const value = sheet.getByRole("combobox", {
    name: fill(t.flyout.filterValue, { number: 2 }),
  });
  await expect(value).toBeVisible();
  // The campaign's one value in the data.
  await chooseMatching(page, value, /^c-1$/);
  await sheet.getByRole("button", { name: t.flyout.save }).click();
  await expect(sheet).toHaveCount(0);
  const saved = await readGoal(page, seeded.workspaceId, goal.id);
  expect(saved.dimensions).toEqual({
    resource: "app-1",
    currency: "EUR",
    country: "DE",
    campaign: "c-1",
  });
  // Opened again: both filters.
  await rowLink(page, locale, "Ad budget DE").click();
  await opened(sheet);
  const values = sheet.getByRole("combobox", {
    name: new RegExp(
      `^${fill(t.flyout.filterValue, { number: 0 }).replace("0", "\\d")}$`,
    ),
  });
  await expect(values).toHaveCount(2);
  await expect(values.filter({ hasText: germany(locale) })).toHaveCount(1);
  await expect(values.filter({ hasText: "c-1" })).toHaveCount(1);
});

test("the Reached tile and a search are in the URL", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, names } = await seedGoals(page, locale);
  await openGoals(page, locale, goalsPath(workspaceId));
  await expect(bodyRows(table(page, locale))).toHaveCount(3);
  const reached = page.getByRole("button", {
    name: new RegExp(`^${t.list.tiles.reached}`),
  });
  await reached.click();
  await expect(reached).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/[?&]show=reached/);
  await expect(bodyRows(table(page, locale))).toHaveCount(1);

  const all = page.getByRole("button", {
    name: new RegExp(`^${t.list.tiles.all}`),
  });
  await all.click();
  await page
    .getByRole("searchbox", { name: t.list.searchLabel })
    .fill(names.stretch);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("q"))
    .toBe(names.stretch);
  await expect(bodyRows(table(page, locale))).toHaveCount(1);
  await page.reload();
  await expect(bodyRows(table(page, locale))).toHaveCount(1);
  await expect(
    page.getByRole("searchbox", { name: t.list.searchLabel }),
  ).toHaveValue(names.stretch);
  await expect(
    page.getByRole("search", { name: t.list.toolbarLabel }),
  ).toContainText(fill(t.list.countOf, { shown: "1", total: "3" }));
});

/**
 * The Studio's gauge (web UI redesign, stage 5, Task 17): its Data tab by
 * keyboard only, with the focus checked at each step (the Goal combobox,
 * New goal and Edit goal opening the Goals page's flyout in place, Escape
 * giving the focus back), then a goal made from it binds the gauge.
 */
test("the Studio's gauge: the Goal, New goal and Edit goal by keyboard; a goal made there binds it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, lobbyId, names } = await seedGoals(page, locale);
  // Straight to the Studio: Goals is never visited in this page load.
  await openStudio(page, workspaceId, lobbyId);
  await canvasGroup(page, locale).getByRole("button").click();
  const goal = goalField(page, locale);
  await expect(goal).toContainText(names.visitors);

  // From the Type field, Tab reaches the Goal; Enter opens it, typing
  // searches, Enter chooses: the focus stays on the field.
  await widgetTypeField(page, locale).focus();
  await page.keyboard.press("Tab");
  await expect(goal).toBeFocused();
  await page.keyboard.press("Enter");
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  await page.keyboard.type(names.stretch);
  await expect(list.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(goal).toBeFocused();
  await expect(goal).toContainText(names.stretch);
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // New goal: the flyout takes the focus; Escape (nothing typed) closes
  // it and gives the focus back.
  const newGoal = goalButton(page, locale, "newGoal");
  await page.keyboard.press("Tab");
  await expect(newGoal).toBeFocused();
  await page.keyboard.press("Enter");
  const created = goalFlyout(page, t.flyout.newTitle);
  await opened(created);
  // The focus on its first field, the Name.
  await expect(
    created.getByRole("textbox", { name: t.flyout.name }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(created).toHaveCount(0);
  await expect(newGoal).toBeFocused();

  // Edit goal: the bound goal's flyout, in place, without Delete.
  const editGoal = goalButton(page, locale, "editGoal");
  await page.keyboard.press("Tab");
  await expect(editGoal).toBeFocused();
  await page.keyboard.press("Enter");
  const edited = goalFlyout(page, names.stretch);
  await opened(edited);
  const editedName = edited.getByRole("textbox", { name: t.flyout.name });
  await expect(editedName).toBeFocused();
  await expect(editedName).toHaveValue(names.stretch);
  await expect(
    edited.getByRole("button", { name: t.flyout.delete }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(edited).toHaveCount(0);
  await expect(editGoal).toBeFocused();

  // Opened by the mouse, something typed: Escape asks first. "Keep
  // editing" keeps it; Discard closes it and the focus is on New goal.
  await newGoal.click();
  await opened(created);
  await created
    .getByRole("textbox", { name: t.flyout.name })
    .fill("Half typed");
  await page.keyboard.press("Escape");
  const discard = question(page);
  await expect(discard).toBeVisible();
  await discard
    .getByRole("button", { name: t.common.keepEditing, exact: true })
    .click();
  await expect(discard).toHaveCount(0);
  await expect(
    created.getByRole("textbox", { name: t.flyout.name }),
  ).toHaveValue("Half typed");
  await page.keyboard.press("Escape");
  await question(page)
    .getByRole("button", { name: t.common.discard, exact: true })
    .click();
  await expect(created).toHaveCount(0);
  await expect(newGoal).toBeFocused();

  // A goal made here joins the list and binds the gauge.
  await newGoal.click();
  await opened(created);
  await created
    .getByRole("textbox", { name: t.flyout.name })
    .fill("Lobby goal");
  await choose(
    created.getByRole("combobox", { name: t.flyout.source }),
    "Demo sites",
  );
  await chooseMatching(
    page,
    created.getByRole("combobox", { name: t.flyout.metric }),
    locale === "de" ? /^Besucher/ : /^Visitors/,
  );
  await created
    .getByRole("textbox", { name: new RegExp(`^${t.flyout.target}`) })
    .fill("2000");
  await created.getByRole("button", { name: t.flyout.create }).click();
  await expect(created).toHaveCount(0);
  await expect(goal).toContainText("Lobby goal");
  // The focus on Edit goal, which the new binding brought.
  await expect(editGoal).toBeFocused();
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${lobbyId}`) &&
      response.request().method() === "PUT",
  );
  await saveButton(page, locale).click();
  expect((await saved).status()).toBe(200);
  await expect(stateText(page, locale, "saved")).toBeVisible();
  // Listed with the others in the Goal field.
  await goal.click();
  await expect(
    page.getByRole("listbox").getByRole("option", { name: /^Lobby goal/ }),
  ).toHaveCount(1);
});

/**
 * The goal flyout with typed work holds the Studio when the window turns
 * phone-narrow (Task 20's hold; Task 17, fix round 3): the flyout and its
 * text stay; once it is closed by its discard question or saved, review
 * mode comes without another resize, the focus on its heading.
 */
test("a dirty goal flyout holds the Studio at phone width; after Discard or Save review mode comes by itself", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, lobbyId, names } = await seedGoals(page, locale);
  await openStudio(page, workspaceId, lobbyId);
  await canvasGroup(page, locale).getByRole("button").click();
  const editGoal = goalButton(page, locale, "editGoal");

  // Discard: typed, narrowed, held; the question answered, review mode.
  await editGoal.click();
  const flyout = goalFlyout(page, names.visitors);
  await opened(flyout);
  const name = flyout.getByRole("textbox", { name: t.flyout.name });
  await name.fill("Visitors, typed");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(flyout).toBeVisible();
  await expect(name).toHaveValue("Visitors, typed");
  await expect(reviewNote(page, locale)).toHaveCount(0);
  await flyout.getByRole("button", { name: t.common.cancel }).click();
  await question(page)
    .getByRole("button", { name: t.common.discard, exact: true })
    .click();
  await expect(flyout).toHaveCount(0);
  await expect(reviewNote(page, locale)).toBeVisible();
  await expect(studioHeading(page)).toBeFocused();

  // Save: back to the editor, typed, narrowed, held; saved, review mode.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(reviewNote(page, locale)).toHaveCount(0);
  await canvasGroup(page, locale).getByRole("button").click();
  await editGoal.click();
  await opened(flyout);
  await name.fill(`${names.visitors} 2`);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(flyout).toBeVisible();
  await expect(reviewNote(page, locale)).toHaveCount(0);
  await flyout.getByRole("button", { name: t.flyout.save }).click();
  await expect(flyout).toHaveCount(0);
  await expect(reviewNote(page, locale)).toBeVisible();
  await expect(studioHeading(page)).toBeFocused();
});

test("at 375 px a row shows name, status below it, the bar and the value", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId, names } = await seedGoals(page, locale);
  await page.setViewportSize({ width: 375, height: 800 });
  await openGoals(page, locale, goalsPath(workspaceId));
  const row = bodyRows(table(page, locale)).filter({ hasText: names.stretch });
  const name = row.getByRole("link", { name: new RegExp(`^${names.stretch}`) });
  const status = row.getByText(
    formatMessage(locale, t.list.status.toGo, {
      amount: new Intl.NumberFormat(locale).format(1_800),
    }),
  );
  // The row's second line, seen only (the Progress and Value cells, given
  // way, tell assistive technology).
  const detail = row.getByTestId("goal-row-detail");
  const bar = detail.getByRole("progressbar", { includeHidden: true });
  const value = detail
    .getByText(
      formatMessage(locale, t.list.valueOfTarget, {
        value: new Intl.NumberFormat(locale).format(1_200),
        target: new Intl.NumberFormat(locale).format(3_000),
      }),
    )
    .filter({ visible: true });
  for (const part of [name, status, bar, value])
    await expect(part).toBeVisible();
  const box = async (part: typeof name) => (await part.boundingBox())!;
  const [n, s, b, v] = [
    await box(name),
    await box(status),
    await box(bar),
    await box(value),
  ];
  // The status under the name, then the bar and the value.
  expect(s.y).toBeGreaterThanOrEqual(n.y + 8);
  expect(b.y).toBeGreaterThan(s.y);
  expect(v.y + v.height).toBeGreaterThan(b.y);
  // The bar takes the row's whole line, so its percent ends at the row's
  // end, not part-way across it.
  const d = await box(detail);
  expect(Math.abs(b.x + b.width - (d.x + d.width))).toBeLessThanOrEqual(1);
  // Nothing sideways.
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
});
