import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Response } from "@playwright/test";
import postgres from "postgres";
import { authDe } from "../apps/web/src/messages/auth/de.ts";
import { authEn } from "../apps/web/src/messages/auth/en.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { screenDe } from "../apps/web/src/messages/screen/de.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { API, ORIGIN } from "./support/origin.ts";
import {
  approvePairing,
  pairingLabels,
  pendingPairing,
  watchPairings,
} from "./support/pairing.ts";
import { gotoReady } from "./support/ready.ts";
import { choose, optionsOf } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import {
  installWithUpdate,
  OLD_MEASURE_NAME,
  ownerUrl,
  publishedMeasureName,
} from "./support/store-template.ts";
import { becomeRole } from "./support/viewer.ts";

const catalogs = (locale: Locale) => ({
  update: (locale === "de" ? dashboardsDe : dashboardsEn)
    .storeUpdate as (typeof dashboardsEn)["storeUpdate"],
  kiosk: (locale === "de" ? screenDe : screenEn).screen
    .kiosk as (typeof screenEn)["screen"]["kiosk"],
  approval: pairingLabels(locale),
  data: labels(locale),
});

const screensText = (locale: Locale) =>
  (locale === "de" ? screensDe : screensEn).screens as typeof screensEn.screens;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A dashboard named `name` (no project, so every picker offers it). */
async function createDashboard(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name } },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/**
 * The notice the shell shows (its search pill), by its text: the one in
 * sight (the pill is drawn twice, one copy hidden at any size).
 */
const notice = (page: Page, text: string) =>
  page
    .getByTestId("notice")
    .filter({ hasText: text })
    .locator("visible=true")
    .first();

const isDashboardPoll = (response: Response) =>
  response.url().includes("/v1/device/dashboard");

/**
 * The browser kiosk (/kiosk) as a paired screen, end to end (milestone 11):
 *
 * 1. It pairs with a code approved on /devices/approve and plays the
 *    dashboard; cut off, it keeps the dashboard with an offline marker,
 *    also across a reload, and resyncs when the API answers again.
 * 2. Template-update drafts, their preview and the updated copy change
 *    nothing it is served (schemas 1–3, byte for byte); the swap moves it
 *    to the copy, the swap back returns it.
 * 3. Archiving the dashboard's project keeps it playing byte for byte and
 *    takes the dashboard out of the approval picker.
 *
 * The kiosk's page clock is installed so its 60 s poll runs on demand
 * (`clock.fastForward`) instead of in real time.
 *
 * Pairing is limited per IP (PAIRING_RATE_LIMIT: 10 per 10 minutes), and
 * every journey pairs from the same address: this journey pairs only once
 * and dates its pairing back out of the limit's window when done
 * (support/pairing.ts), so runs in a row are not refused.
 */
test("a paired browser screen plays offline and changes only on publish or swap", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { update: u, kiosk: k, approval: a, data } = catalogs(locale);

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, dashboardId, modelId } = await installWithUpdate(
    page,
    workspaceId,
  );
  // The dashboard lives in a project (archived in step 3).
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/projects`,
    { headers: { origin: ORIGIN }, data: { name: "Mobile apps" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const projectId = ((await created.json()) as { project: { id: string } })
    .project.id;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update dashboards set project_id = ${projectId}
      where workspace_id = ${workspaceId} and id = ${dashboardId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  // ── 1. Pair, play, go offline, come back ─────────────────────────────
  const kioskContext = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  // Its pairing is dated back once done (support/pairing.ts).
  const pairings = watchPairings(kioskContext);
  try {
    const kiosk = await kioskContext.newPage();
    await kiosk.clock.install();
    // This journey drives the plain poll: its requests go without `wait`,
    // as from a client that does not ask for live updates (#789; the live
    // path is live-screen-journey), so the API answers them at once.
    await kiosk.route("**/v1/device/dashboard*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.delete("wait");
      return route.continue({ url: url.toString() });
    });
    await kiosk.goto("/kiosk");
    const code = (await kiosk.getByLabel(k.pairingCode).textContent())!.trim();

    // The TV's QR code lands on /devices/approve?code= (spec "Pair a
    // screen"): the app's dashboard is offered there.
    await approvePairing(page, locale, {
      code,
      dashboardName: "App portfolio",
      name: "Lobby",
    });

    const original = kiosk.getByText("My downloads").first();
    await expect(original).toBeVisible();

    /** What the screen is served in schemas 1–3, read with its own token. */
    const token = () =>
      kiosk.evaluate(
        () =>
          (
            JSON.parse(
              window.localStorage.getItem("netrics.kiosk.credentials")!,
            ) as { accessToken: string }
          ).accessToken,
      );
    const served = async () => {
      const authorization = `Bearer ${await token()}`;
      const bodies: string[] = [];
      for (const schema of [1, 2, 3]) {
        const response = await page.request.get(
          `${API}/v1/device/dashboard?schema=${schema}`,
          { headers: { authorization } },
        );
        expect(response.status(), await response.text()).toBe(200);
        bodies.push(await response.text());
      }
      return bodies;
    };
    const servedId = async () =>
      (JSON.parse((await served())[2]!) as { dashboard: { id: string } })
        .dashboard.id;
    const refreshMs =
      (JSON.parse((await served())[2]!) as { refreshAfterSec: number })
        .refreshAfterSec * 1000;
    // Wall-screen wording (#649): the store has not synced, and the tiles
    // say so as tvOS does, without the editor's instructions. Paired, the
    // kiosk speaks the payload's language (the workspace's screen language).
    const screenLocale = (
      JSON.parse((await served())[2]!) as { locale: Locale }
    ).locale;
    const screenData = labels(screenLocale);
    await expect(
      kiosk.getByText(screenData.dashboard.viewer.noData).first(),
    ).toBeVisible();
    await expect(kiosk.getByText(screenData.noRows)).toHaveCount(0);
    const instruction = /\{# [^.]+\. ([^}]+)\}/.exec(
      screenData.dashboard.resultWarnings,
    )![1]!;
    await expect(kiosk.locator("body")).not.toContainText(instruction);

    /** Runs the kiosk's next dashboard poll and waits for its answer. */
    const poll = async () => {
      const answered = kiosk.waitForResponse(isDashboardPoll);
      await kiosk.clock.fastForward(refreshMs);
      return answered;
    };

    // Cut off: the next poll fails, the dashboard stays, marked offline.
    const marker = kiosk.getByText(k.offline, { exact: false });
    await kioskContext.setOffline(true);
    const failed = kiosk.waitForEvent("requestfailed", (request) =>
      request.url().includes("/v1/device/dashboard"),
    );
    await kiosk.clock.fastForward(refreshMs);
    await failed;
    await expect(marker.first()).toBeVisible();
    await expect(original).toBeVisible();
    // The slide header's note says when the screen last updated (#649).
    const since = (
      screenLocale === "de" ? screenDe : screenEn
    ).screen.widget.offlineSince.split("{time}")[0]!;
    await expect(kiosk.locator(".studio-header")).toContainText(
      new RegExp(
        `${since.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\d{1,2}:\\d{2}`,
      ),
    );

    // A reload while the API is unreachable: the stored dashboard plays.
    await kioskContext.setOffline(false);
    await kiosk.route("**/v1/**", (route) => route.abort());
    await kiosk.reload();
    await expect(original).toBeVisible();
    await expect(marker.first()).toBeVisible();

    // Back: within the backoff (at most one refresh period) it resyncs.
    await kiosk.unroute("**/v1/**");
    let answer = await poll();
    for (let attempt = 0; !answer.ok() && attempt < 3; attempt++)
      answer = await poll();
    await expect(marker).toHaveCount(0);
    await expect(original).toBeVisible();

    // ── 2. Drafts, preview and the copy leave the screen alone ─────────
    const before = await served();
    /** The screen still shows exactly `expected` after its next poll. */
    const unchanged = async (expected: string[], because: string) => {
      expect(await served(), because).toEqual(expected);
      await poll();
      await expect(original, because).toBeVisible();
    };
    // Swaps ask in the app's dialog (#625); a native one fails the journey.
    page.on("dialog", (dialog) => {
      throw new Error(`native dialog: ${dialog.message()}`);
    });
    /** Answers the app's question with `confirm`. */
    const confirmIn = async (confirm: string) => {
      const question = page.getByRole("dialog");
      await expect(question).toBeVisible();
      await question
        .getByRole("button", { name: confirm, exact: true })
        .click();
      await expect(question).toBeHidden();
    };
    const updatePath = `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`;
    await page.goto(updatePath);
    await expect(
      page.getByRole("heading", { name: u.groups.choose }),
    ).toBeVisible();
    for (const choice of await page
      .getByRole("radio", { name: u.useTemplate })
      .all())
      await choice.check();
    for (const removal of await page
      .getByRole("radio", { name: u.keep, exact: true })
      .all())
      await removal.check();
    const apply = page.getByRole("button", { name: u.apply });
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(
      page.getByRole("status").filter({ hasText: u.done.applied }),
    ).toBeVisible();
    await unchanged(before, "after applying drafts");
    expect(await publishedMeasureName(workspaceId, modelId)).toBe(
      OLD_MEASURE_NAME,
    );

    // The model draft: previewed (nothing changes), then published.
    // The drafts table: each row is a link to its draft in data settings.
    await page
      .getByRole("region", { name: u.steps.publish })
      .getByRole("table", { name: u.progress.draftsLabel })
      .getByRole("link")
      .first()
      .click();
    await expect(page).toHaveURL(/\/data\?model=/);
    await page
      .getByRole("region", { name: data.preview, exact: true })
      .getByRole("button", { name: data.preview, exact: true })
      .click();
    await unchanged(before, "after previewing the draft");
    await page.getByRole("button", { name: data.publish, exact: true }).click();
    const impact = page.getByRole("dialog");
    // The confirmation names the screen the publish reaches.
    await expect(impact.getByText("Lobby")).toBeVisible();
    await impact
      .getByRole("button", { name: data.impact.confirm, exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: data.publishedNotice }),
    ).toBeVisible();
    // Publishing is the moment the screen may change; it still shows the
    // original dashboard.
    const published = await served();
    expect(await servedId()).toBe(dashboardId);

    // The updated copy is made beside it; the screen keeps the original.
    await page.goto(updatePath);
    await page.getByRole("button", { name: u.progress.createCopy }).click();
    await expect(
      page.getByRole("status").filter({ hasText: u.done.copy }),
    ).toBeVisible();
    const copyId = (await page
      .getByRole("link", { name: u.progress.openCopy })
      .getAttribute("href"))!
      .split("/")
      .at(-2)!;
    expect(copyId).not.toBe(dashboardId);
    await unchanged(published, "after creating the updated copy");

    // The swap moves the screen to the copy at its next poll.
    // One screen shows the original: "Switch 1 screen", and the
    // question's confirm button says the same.
    const switchOne = /one \{([^}]*)\}/
      .exec(u.progress.switchScreens)![1]!
      .replace("#", "1");
    await page.getByRole("button", { name: switchOne, exact: true }).click();
    await confirmIn(switchOne);
    await expect(
      page.getByRole("status").filter({ hasText: u.done.swap }),
    ).toBeVisible();
    expect(await servedId()).toBe(copyId);
    await poll();
    await expect(kiosk.getByText("My downloads")).toHaveCount(0);

    // And the swap back returns it.
    await page.getByRole("button", { name: u.progress.switchBack }).click();
    await confirmIn(u.progress.switchBack);
    await expect(
      page.getByRole("status").filter({ hasText: u.done.swapBack }),
    ).toBeVisible();
    expect(await servedId()).toBe(dashboardId);
    await poll();
    await expect(original).toBeVisible();

    // ── 3. An archived project keeps its screens playing ───────────────
    const playing = await served();
    const archived = await page.request.post(
      `/v1/workspaces/${workspaceId}/projects/${projectId}/archive`,
      { headers: { origin: ORIGIN } },
    );
    expect(archived.status(), await archived.text()).toBe(200);
    await unchanged(playing, "after archiving the project");
    await expect(marker).toHaveCount(0);

    // Gone from the approval picker. The page needs no code to list it,
    // so no second screen is paired for this.
    await page.goto("/devices/approve");
    const show = page.getByRole("combobox", { name: a.show, exact: true });
    await hydrated(show);
    expect(await optionsOf(show)).not.toContain("App portfolio");
  } finally {
    // release() reports its own failure without replacing the journey's.
    try {
      await pairings.release();
    } finally {
      await kioskContext.close();
    }
  }
});

/*
 * Pairing a screen (stage 3, plan Task 12; spec "Pair a screen"): in the
 * workspace it is a flyout on Screens (`?pair=1&dashboard=&code=`); a TV's
 * QR code lands on /devices/approve?code=. Each case pairs with a code
 * made the way a TV makes one (pendingPairing), dated back out of the rate
 * limit's window when done; the wrong code is the tests' fake fixture.
 */

test("Pair screen on Screens opens the flyout; a wrong code is the Code field's error with focus on it; a right one closes it with the notice and the new row is in the table", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const s = screensText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await createDashboard(page, workspaceId, "Lobby wall");
  const pending = await pendingPairing(page);
  try {
    await gotoReady(page, `/workspaces/${workspaceId}/screens`);
    // The header's (the empty state offers it too).
    const pair = page.getByRole("link", { name: s.pairScreen }).first();
    await hydrated(pair);
    await pair.click();
    await expect(page).toHaveURL(/\/screens\?pair=1$/);
    const flyout = page.getByRole("dialog", { name: p.flyoutTitle });
    await expect(flyout).toBeVisible();
    const code = flyout.getByLabel(p.code, { exact: true });
    await expect(code).toBeFocused();

    // Lower case with a space is the same code, shown as the TV shows it.
    await code.fill("acde fghj");
    await expect(code).toHaveValue("ACDE-FGHJ");
    const name = flyout.getByLabel(p.name, { exact: true });
    await name.fill("Lobby left");
    await flyout.getByRole("button", { name: p.pair, exact: true }).click();
    await expect(code).toHaveAttribute("aria-invalid", "true");
    await expect(code).toHaveAccessibleDescription(
      new RegExp(escape(p.codeInvalid)),
    );
    await expect(code).toBeFocused();
    await expect(name).toHaveValue("Lobby left");

    // The code the screen shows: paired.
    await code.fill(pending.code.toLowerCase());
    await choose(
      flyout.getByRole("combobox", { name: p.show, exact: true }),
      "Lobby wall",
    );
    await flyout.getByRole("button", { name: p.pair, exact: true }).click();
    await expect(flyout).toHaveCount(0);
    await expect(
      notice(
        page,
        fill(p.paired, { name: "Lobby left", dashboard: "Lobby wall" }),
      ),
    ).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`/workspaces/${workspaceId}/screens$`),
    );
    const row = page
      .getByRole("table", { name: s.tableLabel })
      .getByRole("link", { name: /^Lobby left/ });
    await expect(row).toBeVisible();
    await expect(row).toBeFocused();
  } finally {
    await pending.release();
  }
});

test("…/screens?pair=1&dashboard=<id>&code=<code> opens it filled", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const s = screensText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await createDashboard(page, workspaceId, "Lobby wall");
  const sales = await createDashboard(page, workspaceId, "Sales wall");
  const pending = await pendingPairing(page);
  try {
    await page.goto(
      `/workspaces/${workspaceId}/screens?pair=1&dashboard=${sales}&code=${encodeURIComponent(pending.code)}`,
    );
    const flyout = page.getByRole("dialog", { name: p.flyoutTitle });
    const pair = flyout.getByRole("button", { name: p.pair, exact: true });
    await hydrated(pair);
    await expect(flyout.getByLabel(p.code, { exact: true })).toHaveValue(
      pending.code,
    );
    // Read, then out of the address bar; the other parameters stay.
    await expect(page).not.toHaveURL(/code=/);
    await expect(page).toHaveURL(/[?&]pair=1/);
    await expect(
      flyout.getByText(fill(p.target, { workspace: `Journey ${locale}` }), {
        exact: true,
      }),
    ).toBeVisible();
    await expect(flyout.getByText(p.caution, { exact: true })).toBeVisible();
    await expect(
      flyout.getByRole("combobox", { name: p.show, exact: true }),
    ).toHaveText("Sales wall");
    // Suggested by the platform the code's device reported.
    await expect(flyout.getByLabel(p.name, { exact: true })).toHaveValue(
      "Apple TV",
    );
    await pair.click();
    await expect(flyout).toHaveCount(0);
    // Opened by a direct load: closing wrote the parameters away.
    await expect(page).not.toHaveURL(/pair=|code=|dashboard=/);
    const row = page
      .getByRole("table", { name: s.tableLabel })
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: /^Apple TV/ }) });
    await expect(row).toContainText("Sales wall");
  } finally {
    await pending.release();
  }
});

test("a member without devices:manage who opens ?pair=1 gets no flyout and a notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const s = screensText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // An editor has devices:view (a viewer gets the no-access page).
  await becomeRole(workspaceId, "editor");
  await page.goto(`/workspaces/${workspaceId}/screens?pair=1&code=ACDE-FGHJ`);
  await hydrated(page.getByTestId("pair-screen").first());
  await expect(notice(page, s.cannotManage)).toBeVisible();
  await expect(page.getByRole("dialog", { name: p.flyoutTitle })).toHaveCount(
    0,
  );
  await expect(page).not.toHaveURL(/pair=|code=/);
  await expect(
    page.getByRole("button", { name: s.pairScreen }),
  ).toHaveAttribute("aria-disabled", "true");
});

test("/devices/approve?code= pairs and ends on Open Screens", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const s = screensText(locale);
  const workspace = `Journey ${locale}`;
  const { workspaceId } = await startWorkspace(page, locale);
  await createDashboard(page, workspaceId, "Lobby wall");
  const pending = await pendingPairing(page);
  try {
    await page.goto(
      `/devices/approve?code=${encodeURIComponent(pending.code)}`,
    );
    const code = page.getByLabel(p.code, { exact: true });
    const pair = page.getByRole("button", { name: p.pair, exact: true });
    await hydrated(pair);
    await expect(code).toHaveValue(pending.code);
    // Read, then out of the address bar as the page loads (M1).
    await expect(page).not.toHaveURL(/code=/);
    // Where the screen goes, and the caution, above the button (I1).
    await expect(
      page.getByText(fill(p.target, { workspace }), { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(p.caution, { exact: true })).toBeVisible();
    await choose(
      page.getByRole("combobox", { name: p.show, exact: true }),
      "Lobby wall",
    );
    // A typed name makes the form dirty (its leave guard arms).
    await page.getByLabel(p.name, { exact: true }).fill("Lobby left");
    await pair.click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: fill(p.approve.doneTitle, { name: "Lobby left" }),
      }),
    ).toBeVisible();
    await expect(page.getByRole("status")).toContainText(
      fill(p.approve.doneText, { workspace, dashboard: "Lobby wall" }),
    );
    const open = page.getByRole("link", { name: p.approve.openScreens });
    await expect(open).toBeFocused();
    await expect(open).toHaveAttribute(
      "href",
      `/workspaces/${workspaceId}/screens`,
    );

    // Back and a reload never offer the spent code again.
    await page.goBack();
    await expect(page).not.toHaveURL(/code=/);
    await page.reload();
    await expect(page).not.toHaveURL(/code=/);
    await expect(page.getByLabel(p.code, { exact: true })).toHaveValue("");

    await page.goto(`/workspaces/${workspaceId}/screens`);
    await expect(
      page
        .getByRole("table", { name: s.tableLabel })
        .getByRole("link", { name: /^Lobby left/ }),
    ).toBeVisible();
  } finally {
    await pending.release();
  }
});

/**
 * An account that can pair (owner of its own workspace), made through the
 * API on the journey's page; the browser that signs in is another one.
 */
async function pairingAccount(page: Page, locale: Locale) {
  const id = randomUUID();
  const email = `e2e-${id}@example.com`;
  const password = `e2e-password-${id}`;
  // The account's language comes from Accept-Language at sign-up.
  const headers = {
    origin: ORIGIN,
    "accept-language": locale === "de" ? "de-DE,de;q=0.9" : "en-US,en;q=0.9",
  };
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    headers,
    data: { name: "Pairing " + locale, email, password },
  });
  expect(signUp.status(), await signUp.text()).toBe(200);
  const made = await page.request.post("/v1/workspaces", {
    headers,
    data: { name: "Pairing " + locale },
  });
  expect(made.status(), await made.text()).toBe(200);
  const workspaceId = ((await made.json()) as { workspace: { id: string } })
    .workspace.id;
  return { email, password, workspaceId };
}

/** Signs in through the sign-in form (it follows `next`). */
async function signInThroughForm(
  page: Page,
  locale: Locale,
  account: { email: string; password: string },
) {
  const auth = (locale === "de" ? authDe : authEn) as typeof authEn;
  const submit = page.getByRole("button", {
    name: auth.login.submit,
    exact: true,
  });
  await hydrated(submit);
  await page.getByLabel(auth.authFields.email).fill(account.email);
  await page
    .getByLabel(auth.authFields.password, { exact: true })
    .fill(account.password);
  await submit.click();
}

/** Counts the pairing lookups `page` sends from now on. */
function countLookups(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/v1/device-pairings/lookup")
      count += 1;
  });
  return () => count;
}

test("signed out, /devices/approve?code= goes to sign-in and back to the same approval; Back never offers the code again", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const account = await pairingAccount(page, locale);
  // The fake fixture code: nothing is paired, the round trip is the case.
  const context = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
  });
  try {
    const signedOut = await context.newPage();
    const lookups = countLookups(signedOut);
    await signedOut.goto("/devices/approve?code=ACDE-FGHJ");
    await expect(signedOut).toHaveURL(/\/login\?next=/);
    expect(new URL(signedOut.url()).searchParams.get("next")).toBe(
      "/devices/approve?code=ACDE-FGHJ",
    );
    await signInThroughForm(signedOut, locale, account);
    const code = signedOut.getByLabel(p.code, { exact: true });
    await expect(code).toHaveValue("ACDE-FGHJ");
    // Read, then out of the address bar.
    await expect(signedOut).toHaveURL(/\/devices\/approve$/);
    await expect.poll(lookups).toBe(1);

    // Back: not the sign-in page (signed in, it would send the code on to
    // the approval page again), and no second lookup.
    await signedOut.goBack();
    await expect(signedOut).not.toHaveURL(/code=|\/login/);
    await expect(signedOut.getByLabel(p.code, { exact: true })).toHaveCount(0);
    expect(lookups()).toBe(1);
  } finally {
    await context.close();
  }
});

test("signed out, a paired screen's link: after sign-in and pairing, Back offers no code", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const p = pairingLabels(locale);
  const account = await pairingAccount(page, locale);
  const pending = await pendingPairing(page);
  const context = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
  });
  try {
    const signedOut = await context.newPage();
    const lookups = countLookups(signedOut);
    await signedOut.goto(
      `/devices/approve?code=${encodeURIComponent(pending.code)}`,
    );
    await expect(signedOut).toHaveURL(/\/login\?next=/);
    await signInThroughForm(signedOut, locale, account);
    await expect(signedOut.getByLabel(p.code, { exact: true })).toHaveValue(
      pending.code,
    );
    await expect(signedOut).not.toHaveURL(/code=/);
    await signedOut.getByLabel(p.name, { exact: true }).fill("Hall");
    await signedOut.getByRole("button", { name: p.pair, exact: true }).click();
    await expect(
      signedOut.getByRole("heading", {
        level: 1,
        name: fill(p.approve.doneTitle, { name: "Hall" }),
      }),
    ).toBeVisible();
    expect(lookups()).toBe(1);

    await signedOut.goBack();
    await expect(signedOut).not.toHaveURL(/code=|\/login/);
    await signedOut.goBack();
    await expect(signedOut).not.toHaveURL(/code=|\/login/);
    await expect(
      signedOut.getByLabel(p.code, { exact: true }).filter({
        has: signedOut.locator(`[value="${pending.code}"]`),
      }),
    ).toHaveCount(0);
    expect(lookups()).toBe(1);
  } finally {
    try {
      await pending.release();
    } finally {
      await context.close();
    }
  }
});

test("signing in with an ordinary next lands there, and Back does not return to the sign-in form", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const s = screensText(locale);
  const account = await pairingAccount(page, locale);
  const context = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
  });
  try {
    const signedOut = await context.newPage();
    // A sign-in link with an ordinary `next` (no pairing code in it).
    await signedOut.goto(
      `/login?next=${encodeURIComponent(`/workspaces/${account.workspaceId}/screens`)}`,
    );
    await signInThroughForm(signedOut, locale, account);
    await expect(signedOut).toHaveURL(
      new RegExp(`/workspaces/${account.workspaceId}/screens$`),
    );
    await expect(
      signedOut.getByRole("heading", { level: 1, name: s.title }),
    ).toBeVisible();
    await signedOut.goBack();
    await expect(signedOut).not.toHaveURL(/\/login/);
  } finally {
    await context.close();
  }
});

test("a viewer who opens a pairing link gets no access and the code leaves the address bar", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await becomeRole(workspaceId, "viewer");
  await page.goto(`/workspaces/${workspaceId}/screens?pair=1&code=ACDE-FGHJ`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).not.toHaveURL(/code=/);
  await expect(page).toHaveURL(/[?&]pair=1/);
});
