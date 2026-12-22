import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import {
  authText,
  createAccount,
  nameWorkspace,
  newAccount,
  newWorkspaceText,
  signInThroughPage,
  signUpThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { pairInWorkspace, pendingPairing } from "./support/pairing.ts";
import { gotoReady } from "./support/ready.ts";

// The first run, as one path (stage 4 of milestone 18, spec "The first
// run, as one path" and "Testing"): sign up, name the workspace, and the
// Overview's "Get started" leads through a source, a dashboard and a
// screen. "Name your workspace" (`/`, Task 16) is active; the cases of
// "Get started" are `test.fixme` with the task that turns them on in
// their title (Task 17); Task 24 fails on any left.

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

/** `/`'s name field, its button and the block's one Banner. */
function namePage(page: Page, locale: Locale) {
  const form = newWorkspaceText(locale);
  return {
    form,
    name: page.getByLabel(form.name, { exact: true }),
    demo: page.getByRole("checkbox", { name: form.demo }),
    create: page.getByRole("button", { name: form.create }),
    banner: page.getByTestId("entry-banner"),
  };
}

test("sign up, name the workspace, land on the Overview", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const home = authText(locale).home;
  const account = newAccount(locale);
  await signUpThroughPage(page, locale, account);
  const p = namePage(page, locale);
  await hydrated(p.create);
  await expect(
    page.getByRole("heading", { level: 1, name: home.title }),
  ).toBeVisible();
  await expect(page.getByText(home.description)).toBeVisible();
  await expect(page.getByText(home.next)).toBeVisible();
  // The focus on the name; a password manager knows it as an organization.
  await expect(p.name).toBeFocused();
  await expect(p.name).toHaveAttribute("autocomplete", "organization");
  await expect(p.name).toHaveAttribute("placeholder", p.form.namePlaceholder);
  await expect(p.name).toHaveAttribute("maxlength", "100");
  // The demo box starts ticked (owner decision 5).
  await expect(p.demo).toBeChecked();
  // No way back: there is no workspace yet.
  await expect(
    page.getByRole("link", { name: /Back to|Zurück zu/ }),
  ).toHaveCount(0);
  // The frame says who is signed in.
  await expect(page.getByTestId("entry-account")).toContainText(account.email);

  // A name of spaces is the field's error and sends nothing.
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/v1/workspaces"))
      requests.push(request.url());
  });
  await p.name.fill("   ");
  await p.create.click();
  await expect(page.getByText(p.form.nameRequired)).toBeVisible();
  await expect(p.name).toBeFocused();
  expect(requests).toEqual([]);

  // With the demo data: straight to the new workspace's Overview, by Enter.
  await p.name.fill("First run");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  expect(requests).toHaveLength(1);
  const workspaceId = /\/workspaces\/([0-9a-f-]{36})$/.exec(page.url())![1]!;
  const { connections } = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/connections`)
  ).json()) as { connections: { connectorId: string }[] };
  expect(connections.map((c) => c.connectorId)).toEqual(["demo"]);
  // `/` now goes on to it.
  await page.goto("/");
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
});

test('"Sign out" on the name page signs out', async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const frame = authText(locale).entryFrame;
  await signUpThroughPage(page, locale, newAccount(locale));
  const signOut = page
    .getByTestId("entry-account")
    .getByRole("button", { name: frame.signOut });
  await hydrated(signOut);
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  // Signed out: `/` asks to sign in.
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test('/?new=1 shows "New workspace" and "Back to …"', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const home = authText(locale).home;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Acme",
  });
  await signInThroughPage(page, locale, account);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await gotoReady(page, "/?new=1", namePage(page, locale).create);
  await expect(
    page.getByRole("heading", { level: 1, name: home.newTitle }),
  ).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(`^${home.newTitle} · netrics`));
  const back = page.getByRole("link", {
    name: home.backTo.replace("{workspace}", "Acme"),
  });
  await back.click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  // A second one from there: its Overview, and the first stays.
  await page.goto("/?new");
  const { workspaceId: second } = await nameWorkspace(page, locale, "Beta");
  expect(second).not.toBe(workspaceId);
});

test("a refused creation on / is the block's Banner, with the focus and the name kept", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await signUpThroughPage(page, locale, newAccount(locale));
  const p = namePage(page, locale);
  await hydrated(p.create);
  let calls = 0;
  await page.route("**/v1/workspaces", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    calls += 1;
    // Slow enough for a second click to land while the first runs.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "too_many_requests" }),
    });
  });
  await p.name.fill("Refused");
  await p.create.dblclick();
  await expect(p.banner).toHaveText(p.form.tooMany);
  await expect(p.banner).toBeFocused();
  await expect(p.name).toHaveValue("Refused");
  await expect(p.demo).toBeChecked();
  expect(calls).toBe(1);
  // The network gone: its own words.
  await page.unroute("**/v1/workspaces");
  await page.route("**/v1/workspaces", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await p.create.click();
  await expect(p.banner).toHaveText(p.form.unreachable);
  await expect(p.banner).toBeFocused();
  await expect(page).toHaveURL(`${ORIGIN}/`);
});

test("an OAuth outcome without a workspace is the Banner; with one it is carried on", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const home = authText(locale).home;
  const account = newAccount(locale);
  await signUpThroughPage(page, locale, account);
  await page.goto("/?oauth=failed");
  await expect(page.getByTestId("entry-banner")).toHaveText(home.oauthFailed);
  await page.goto("/?oauth=nonsense");
  await expect(page.getByTestId("entry-banner")).toHaveCount(0);
  const { workspaceId } = await nameWorkspace(page, locale, "Carried");
  // The redirect itself (the workspace's page then tells the outcome and
  // drops the parameter): the outcome carried, nothing else of the query.
  const response = await page.request.get(
    "/?oauth=denied&next=//evil.example",
    { maxRedirects: 0 },
  );
  expect(response.status()).toBe(307);
  expect(response.headers()["location"]).toBe(
    `/workspaces/${workspaceId}?oauth=denied`,
  );
});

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
