import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import {
  createAccount,
  nameWorkspace,
  newAccount,
  signInThroughPage,
  signUpThroughPage,
} from "./support/entry.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { pairInWorkspace, pendingPairing } from "./support/pairing.ts";
import { gotoReady } from "./support/ready.ts";

// The first run, as one path (stage 4 of milestone 18, spec "The first
// run, as one path" and "Testing"): sign up, name the workspace, and the
// Overview's "Get started" leads through a source, a dashboard and a
// screen. Today the first run is the welcome page's step rail, so each
// case is written now as `test.fixme` with the task that turns it on in
// its title (Task 17); Task 24 fails on any left.

const getStarted = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace.home.getStarted;

/** The "Get started" card on the Overview. */
const card = (page: Page, locale: Locale) =>
  page.getByRole("region", { name: getStarted(locale).title });

/** A source that is not the demo connector, as a row (a fixture source). */
async function addFixtureSource(workspaceId: string, name: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'http-check', ${name}, false)`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test.fixme("(Task 17) sign up, name the workspace, and finish the three steps of Get started", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  await signUpThroughPage(page, locale, newAccount(locale));
  const { workspaceId } = await nameWorkspace(page, locale, "First run");
  // Straight to the Overview, "Get started" first, nothing done.
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await expect(card(page, locale)).toBeVisible();
  await expect(card(page, locale).getByText(t.done)).toHaveCount(0);
  await expect(card(page, locale).getByText(t.next)).toBeVisible();

  // 1. Add a source: the step opens Add source.
  await card(page, locale)
    .getByRole("link", { name: new RegExp(t.steps.source.title) })
    .click();
  await expect(page).toHaveURL(new RegExp(`/connections/new`));
  await addFixtureSource(workspaceId, "Uptime");

  // 2. Create a dashboard: the step opens the new dashboard flyout.
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await card(page, locale)
    .getByRole("link", { name: new RegExp(t.steps.dashboard.title) })
    .click();
  await expect(page).toHaveURL(/\/dashboards\?new=/);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "First", projectId: null } },
  );
  expect(created.status(), await created.text()).toBe(200);

  // 3. Pair a screen: the step opens the pair flyout.
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await card(page, locale)
    .getByRole("link", { name: new RegExp(t.steps.screen.title) })
    .click();
  await expect(page).toHaveURL(/\/screens\?pair=1/);
  const pending = await pendingPairing(page);
  try {
    await pairInWorkspace(page, locale, {
      workspaceId,
      code: pending.code,
      name: "Lobby TV",
    });
  } finally {
    await pending.release();
  }

  // All three done. Task 17 settles whether the card then shows its three
  // "Done" steps or is gone (it shows "while one of its three steps is
  // open"), and asserts that one.
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await expect(
    card(page, locale).getByText(t.done, { exact: true }),
  ).toHaveCount(3);
});

test.fixme("(Task 17) …/welcome redirects", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Welcome",
  });
  await signInThroughPage(page, locale, account);
  // To the Overview; with ?step=screen and devices:manage to the pair flyout.
  await page.goto(`/workspaces/${workspaceId}/welcome`);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await page.goto(`/workspaces/${workspaceId}/welcome?step=screen`);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/screens?pair=1`,
  );
});

test.fixme("(Task 17) Explore with demo data on a workspace made without it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "No demo",
  });
  await signInThroughPage(page, locale, account);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  // Task 17: the card's quiet action "Explore with demo data" (its
  // catalog key) adds the demo source and opens the sample dashboard;
  // step 1 stays open with "Demo data added".
  await card(page, locale)
    .getByRole("button", { name: /Explore with demo data|Demodaten/ })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}`),
  );
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await expect(
    card(page, locale).getByRole("button", {
      name: /Explore with demo data|Demodaten/,
    }),
  ).toHaveCount(0);
});
