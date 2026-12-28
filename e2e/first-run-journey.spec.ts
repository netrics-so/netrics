import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import {
  GET_STARTED_COOKIE,
  THEME_COOKIE,
} from "../apps/web/src/lib/preference-cookies.ts";
import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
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
import {
  createAccountAndJoin,
  expectInWorkspace,
  openInvitation,
} from "./support/invitation.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import {
  pairInWorkspace,
  pairingLabels,
  pendingPairing,
} from "./support/pairing.ts";
import { gotoReady } from "./support/ready.ts";
import { inviteMember } from "./support/team.ts";
import { becomeViewer } from "./support/viewer.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The first run, as one path (stage 4 of milestone 18, spec "The first
// run, as one path" and "Testing"): sign up, name the workspace (`/`,
// Task 16), and the Overview's "Get started" (Task 17) leads through a
// source, a dashboard and a screen; the old `…/welcome` redirects.

const getStarted = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace.home.getStarted;

/** The "Get started" card on the Overview. */
const card = (page: Page, locale: Locale) =>
  page.getByRole("region", { name: getStarted(locale).title });

/** One step of the card, by its title (a link while the role may take it). */
const step = (start: Locator, title: string) =>
  start.getByRole("link", { name: new RegExp(title) });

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

test("an answer lost after the server made the workspace: Create again goes on to it, never a second one (#1363)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await signUpThroughPage(page, locale, newAccount(locale));
  const p = namePage(page, locale);
  await hydrated(p.create);
  const keys: (string | undefined)[] = [];
  let lose = true;
  await page.route("**/v1/workspaces", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    keys.push(route.request().headers()["idempotency-key"]);
    if (!lose) return route.fallback();
    // The request reaches the server, which makes the workspace; its
    // answer never reaches the page.
    lose = false;
    await route.fetch();
    await route.abort();
  });
  await p.name.fill("Lost answer");
  await p.create.click();
  await expect(p.banner).toHaveText(p.form.unreachable);
  await p.create.click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  // One form, one key, sent with both requests.
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  const workspaceId = /\/workspaces\/([0-9a-f-]{36})$/.exec(page.url())![1]!;
  const { workspaces } = (await (
    await page.request.get("/v1/workspaces")
  ).json()) as { workspaces: { id: string; name: string }[] };
  expect(workspaces).toEqual([
    expect.objectContaining({ id: workspaceId, name: "Lost answer" }),
  ]);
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

test('the Overview shows "Get started" first, with "Connect a source" as the next step', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  await signUpThroughPage(page, locale, newAccount(locale));
  // With the demo data (the box's default): a sample dashboard at once.
  const { workspaceId } = await nameWorkspace(page, locale, "First run", {
    demo: true,
  });
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  const start = card(page, locale);
  const source = step(start, t.steps.source.title);
  await hydrated(source);
  await expect(start.getByText(t.description)).toBeVisible();
  // First on the page: above the link cards.
  const cardTop = (await start.boundingBox())!.y;
  const cardsTop = (await page
    .getByTestId("overview-dashboards")
    .boundingBox())!.y;
  expect(cardTop).toBeLessThan(cardsTop);
  // Demo data does not finish step 1: it leads, and says the demo is in.
  await expect(source).toContainText(t.next);
  await expect(source).toContainText(t.demo);
  await expect(source).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/connections/new`,
  );
  // The sample dashboard finishes step 2; step 3 waits.
  await expect(step(start, t.steps.dashboard.title)).toContainText(t.done);
  const screen = step(start, t.steps.screen.title);
  await expect(screen).not.toContainText(t.done);
  await expect(screen).not.toContainText(t.next);
  await expect(start.getByText(t.next, { exact: true })).toHaveCount(1);
  // The demo is in: no "Explore with demo data".
  await expect(start.getByRole("button", { name: t.explore })).toHaveCount(0);
  // Keyboard: the first step is reached with Tab and opens Add source.
  await source.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/connections/new`,
  );
});

test("a source, a dashboard and a paired kiosk (the pairing helper) turn all three done", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  await signUpThroughPage(page, locale, newAccount(locale));
  const { workspaceId } = await nameWorkspace(page, locale, "First run");
  // Straight to the Overview, "Get started" alone, nothing done.
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  const start = card(page, locale);
  await hydrated(step(start, t.steps.source.title));
  await expect(start.getByText(t.done, { exact: true })).toHaveCount(0);
  await expect(step(start, t.steps.source.title)).toContainText(t.next);

  // 1. Connect a source: the step opens Add source.
  await step(start, t.steps.source.title).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/new$`),
  );
  await addFixtureSource(workspaceId, "Uptime");

  // 2. Create a dashboard: with a real source, "One slide per connected
  //    source" in the New dashboard flyout.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}`,
    step(start, t.steps.dashboard.title),
  );
  await expect(step(start, t.steps.source.title)).toContainText(t.done);
  await expect(step(start, t.steps.dashboard.title)).toContainText(t.next);
  await step(start, t.steps.dashboard.title).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards\\?new=overview$`),
  );
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "First", projectId: null } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;

  // 3. Pair a screen: above the cards now, the pair flyout with the new
  //    dashboard chosen.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}`,
    step(start, t.steps.screen.title),
  );
  await expect(start.getByText(t.done, { exact: true })).toHaveCount(2);
  const screen = step(start, t.steps.screen.title);
  await expect(screen).toContainText(t.next);
  await expect(screen).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/screens?pair=1&dashboard=${dashboardId}`,
  );
  await screen.click();
  await expect(page).toHaveURL(
    new RegExp(`/screens\\?pair=1&dashboard=${dashboardId}$`),
  );
  await expect(
    page.getByRole("dialog", { name: pairingLabels(locale).flyoutTitle }),
  ).toBeVisible();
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

  // All three done: the card shows "while one of its steps is open", so
  // it is gone, and the Overview shows what was made.
  await gotoReady(
    page,
    `/workspaces/${workspaceId}`,
    page.getByTestId("new-dashboard").first(),
  );
  await expect(page.getByTestId("overview-screens")).toBeVisible();
  await expect(page.getByTestId("dashboard-card")).toHaveCount(1);
  await expect(card(page, locale)).toHaveCount(0);
});

// The pairing step above failed now and then in CI with the new screen's
// row named "Apple TVLobby TV": the form looks the code up and puts the
// platform's name ("Apple TV") into a Name nobody typed in. When that
// answer landed while the helper's fill was under way (after it had
// selected the empty field, before it inserted the text), the suggestion
// filled the field and "Lobby TV" was typed after it. Forced here: the
// server's answer for the code (asked beforehand) reaches the form only
// once the Name field takes the focus, or after 2 s (a slow lookup), so
// it lands exactly as a helper that does not wait for it starts typing.
test("the pairing helper names the screen as asked when the code's suggestion lands as the Name is typed into", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Lookup",
  });
  await signInThroughPage(page, locale, account);
  const pending = await pendingPairing(page);
  // The server's own answer for this code, given to the form when forced.
  const lookedUp = await page.request.post("/v1/device-pairings/lookup", {
    headers: { origin: ORIGIN },
    data: { code: pending.code },
  });
  expect(lookedUp.status(), await lookedUp.text()).toBe(200);
  const answer: unknown = await lookedUp.json();
  await page.addInitScript(
    ({ nameLabel, answer }) => {
      const isName = (target: EventTarget | null) =>
        target instanceof HTMLInputElement &&
        [...(target.labels ?? [])].some(
          (label) => label.textContent?.trim() === nameLabel,
        );
      // A fill selects the field's text and focuses it, then inserts the
      // new text: the answer is given between the two.
      const waiting: (() => void)[] = [];
      document.addEventListener("focusin", (event) => {
        if (isName(event.target)) waiting.splice(0).forEach((go) => go());
      });
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!url.endsWith("/v1/device-pairings/lookup"))
          return original(input, init);
        return new Promise<Response>((resolve) => {
          const give = () => {
            clearTimeout(timer);
            const response = new Response(JSON.stringify(answer), {
              headers: { "content-type": "application/json" },
            });
            // Read at once: the suggestion is set before the next task.
            response.json = () => Promise.resolve(answer);
            resolve(response);
          };
          const timer = setTimeout(give, 2_000);
          waiting.push(give);
        });
      };
    },
    { nameLabel: pairingLabels(locale).name, answer },
  );
  try {
    await pairInWorkspace(page, locale, {
      workspaceId: workspaceId!,
      code: pending.code,
      name: "Lobby TV",
    });
  } finally {
    await pending.release();
  }
});

test("…/welcome redirects to the Overview and …/welcome?step=screen opens the pair flyout", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Welcome",
  });
  // Signed out: to sign in, nothing of the old page.
  await page.goto(`/workspaces/${workspaceId}/welcome?step=screen`);
  await expect(page).toHaveURL(`${ORIGIN}/login`);

  await signInThroughPage(page, locale, account);
  await page.goto(`/workspaces/${workspaceId}/welcome`);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await expect(card(page, locale)).toBeVisible();
  await page.goto(`/workspaces/${workspaceId}/welcome?step=screen`);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/screens?pair=1`,
  );
  await expect(
    page.getByRole("dialog", { name: pairingLabels(locale).flyoutTitle }),
  ).toBeVisible();
  // A temporary redirect (it depends on the role); nothing of the query
  // is carried on.
  for (const [query, location] of [
    ["", `/workspaces/${workspaceId}`],
    [
      "?step=screen&next=//evil.example",
      `/workspaces/${workspaceId}/screens?pair=1`,
    ],
    ["?step=nope", `/workspaces/${workspaceId}`],
    ["?step=screen&step=screen", `/workspaces/${workspaceId}`],
  ] as const) {
    const response = await page.request.get(
      `/workspaces/${workspaceId}/welcome${query}`,
      { maxRedirects: 0 },
    );
    expect(response.status(), query).toBe(307);
    expect(response.headers()["location"], query).toBe(location);
  }
  // A role that may not pair: the Overview.
  await becomeViewer(workspaceId!);
  await page.goto(`/workspaces/${workspaceId}/welcome?step=screen`);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
});

test('"Explore with demo data" on a workspace made without it opens the sample dashboard', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "No demo",
  });
  await signInThroughPage(page, locale, account);
  const explore = card(page, locale).getByRole("button", { name: t.explore });
  await gotoReady(page, `/workspaces/${workspaceId}`, explore);

  // A failure: a notice with its sentence, and the page stays.
  await page.route(`**/v1/workspaces/${workspaceId}/demo`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ demoDashboardId: null }),
    }),
  );
  await explore.click();
  await expect(page.getByTestId("notice-announcer-assertive")).toHaveText(
    t.demoFailed.temporary,
  );
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
  await page.unroute(`**/v1/workspaces/${workspaceId}/demo`);

  // By the keyboard, pressed twice while the first request runs: one
  // request, one copy of the demo; its dashboard opens.
  const posts: string[] = [];
  await page.route(`**/v1/workspaces/${workspaceId}/demo`, async (route) => {
    posts.push(route.request().method());
    // Slow enough for the second press to land while the first runs.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await explore.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );
  expect(posts).toEqual(["POST"]);
  const { connections } = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/connections`)
  ).json()) as { connections: { connectorId: string }[] };
  expect(connections.filter((c) => c.connectorId === "demo")).toHaveLength(1);
  // Back on the Overview: step 1 stays open with "Demo data added", the
  // sample dashboard finishes step 2, and the action is gone.
  const start = card(page, locale);
  await gotoReady(
    page,
    `/workspaces/${workspaceId}`,
    step(start, t.steps.source.title),
  );
  await expect(step(start, t.steps.source.title)).toContainText(t.demo);
  await expect(step(start, t.steps.dashboard.title)).toContainText(t.done);
  await expect(start.getByRole("button", { name: t.explore })).toHaveCount(0);
});

test('"Hide" removes the card and a reload keeps it hidden', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  await signUpThroughPage(page, locale, newAccount(locale));
  const { workspaceId } = await nameWorkspace(page, locale, "Phones only", {
    demo: true,
  });
  const menu = card(page, locale).getByRole("button", { name: t.menuLabel });
  await hydrated(menu);
  // By the keyboard: open the card's menu, choose Hide.
  await menu.focus();
  await page.keyboard.press("Enter");
  const hide = page.getByRole("menuitem", { name: t.hide });
  await expect(hide).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(hide).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card(page, locale)).toHaveCount(0);
  // The focus is where the card was: on the first link card, which moved
  // up; a polite notice says the card is hidden.
  await expect(page.getByTestId("overview-dashboards")).toBeFocused();
  await expect(page.getByTestId("notice-announcer-polite")).toHaveText(
    t.hidden,
  );
  await page.reload();
  await expect(page.getByTestId("overview-dashboards")).toBeVisible();
  await expect(card(page, locale)).toHaveCount(0);
  // Only in this browser and for this workspace: the cookie names it.
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === GET_STARTED_COOKIE)?.value).toBe(
    workspaceId,
  );
});

test("an invited viewer sees the steps dimmed with their reasons", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  const owner = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, owner, {
    workspace: "Shared",
  });
  // Invited as a person is: the owner invites from Team, the invitee
  // opens the link signed out and joins with a new account.
  await signInThroughPage(page, locale, owner);
  const invitee = { ...newAccount(locale), name: `Viewer ${locale}` };
  const { link } = await inviteMember(page, locale, {
    workspaceId: workspaceId!,
    email: invitee.email,
    role: "viewer",
  });
  expect(link, "the invitation's link, shown once").not.toBeNull();
  await page.context().clearCookies();
  await openInvitation(page, link!);
  await createAccountAndJoin(page, locale, invitee);
  await expectInWorkspace(page, workspaceId!);
  const start = card(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`, start);
  const ws = (locale === "de" ? workspaceDe : workspaceEn).workspace;
  const s = (locale === "de" ? screensDe : screensEn)
    .screens as typeof screensEn.screens;
  // Each step says why, inside its card; none leads, nothing to explore.
  await expect(start.getByText(ws.viewerHint.text)).toHaveCount(2);
  await expect(start.getByText(s.cannotManage)).toHaveCount(1);
  await expect(start.getByText(t.next, { exact: true })).toHaveCount(0);
  await expect(start.getByRole("button", { name: t.explore })).toHaveCount(0);
  // Dimmed: no link to follow, each card with its reason.
  for (const [title, reason] of [
    [t.steps.source.title, ws.viewerHint.text],
    [t.steps.dashboard.title, ws.viewerHint.text],
    [t.steps.screen.title, s.cannotManage],
  ] as const) {
    const one = step(start, title);
    await expect(one).toHaveAttribute("aria-disabled", "true");
    await expect(one).not.toHaveAttribute("href");
    await expect(one).toContainText(reason);
  }
});

// The states without a baseline (plan "Global Constraints"): the failure
// notice of "Explore with demo data", the card's open menu and a viewer's
// dimmed card, each checked by axe in the light and the dark theme, and
// at 320 px.
test("axe: the failure notice, the open menu and a viewer's card, light and dark", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = getStarted(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Checked",
  });
  await signInThroughPage(page, locale, account);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const overview = `/workspaces/${workspaceId}`;
  const useTheme = async (theme: "light" | "dark") => {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  const at320 = async () => {
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
  };

  // The failure notice (the card alone: no dashboard yet).
  await page.route(`**/v1/workspaces/${workspaceId}/demo`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ demoDashboardId: null }),
    }),
  );
  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    const explore = card(page, locale).getByRole("button", {
      name: t.explore,
    });
    await gotoReady(page, overview, explore);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await explore.click();
    await expect(page.getByTestId("notice-announcer-assertive")).toHaveText(
      t.demoFailed.temporary,
    );
    await expectNoA11yViolations(page);
    await at320();
  }
  await page.unroute(`**/v1/workspaces/${workspaceId}/demo`);

  // The card's open menu (above a dashboard).
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Wall", projectId: null } },
  );
  expect(created.status(), await created.text()).toBe(200);
  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    const menu = card(page, locale).getByRole("button", { name: t.menuLabel });
    await gotoReady(page, overview, menu);
    await menu.click();
    await expect(page.getByRole("menuitem", { name: t.hide })).toBeVisible();
    await expectNoA11yViolations(page);
    await at320();
    await page.keyboard.press("Escape");
  }

  // A viewer's card: every step dimmed with its reason.
  await becomeViewer(workspaceId!);
  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    const start = card(page, locale);
    await gotoReady(page, overview, start);
    await expect(step(start, t.steps.source.title)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expectNoA11yViolations(page);
    await at320();
  }
});
