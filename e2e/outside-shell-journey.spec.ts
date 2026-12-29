import { spawn } from "node:child_process";
import { createServer } from "node:net";

import { expect, test, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The pages outside the shell (stage 4 of milestone 18, spec "Testing"):
// status, not found, the site frame. Written against today's pages and
// kept green through their rebuild (Tasks 10 and 19).

const statusText = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell
    .status as typeof shellEn.shell.status;
const notFoundText = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell
    .notFound as typeof shellEn.shell.notFound;
/** The site frame's words (the `workspace` catalog's `site`). */
const siteText = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).site as typeof workspaceEn.site;

/** The status page's own content: its title, the rows and the versions. */
async function expectStatus(page: Page, locale: Locale) {
  const t = statusText(locale);
  await expect(page).toHaveURL(`${ORIGIN}/status`);
  await expect(
    page.getByRole("heading", { level: 1, name: t.title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: t.service, exact: true }),
  ).toBeVisible();
  const versions = page.getByTestId("status-versions");
  await expect(versions.getByText(t.web, { exact: true })).toBeVisible();
  await expect(versions.getByText(t.api, { exact: true })).toBeVisible();
  // The API answers in this stack: live, ready, the database up, no Banner.
  const service = page.getByTestId("status-service");
  await expect(service).toContainText(t.chips.live);
  await expect(service).toContainText(t.chips.up);
  await expect(page.getByText(t.unreachableTitle)).toHaveCount(0);
}

test('/status signed out shows Sign in, signed in the account menu; "Check again" changes "Checked at"', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = statusText(locale);
  const signIn = page.getByRole("link", {
    name: siteText(locale).signIn,
    exact: true,
  });

  // Public: a visitor sees it and is offered to sign in.
  const response = await page.goto("/status");
  expect(response?.status()).toBe(200);
  // Never kept by a cache: health is read on every request.
  expect(response?.headers()["cache-control"]).toContain("no-store");
  await expectStatus(page, locale);
  await expect(signIn).toBeVisible();
  await expect(page.getByTestId("account-menu")).toHaveCount(0);

  // "Check again" asks the server anew: "Checked at" moves (to the next
  // second at least), without a navigation.
  const checkedAt = page.getByTestId("status-checked-at");
  const first = await checkedAt.innerText();
  expect(first.startsWith(t.checkedAt.split("{time}")[0]!)).toBe(true);
  const again = page.getByRole("button", { name: t.checkAgain, exact: true });
  await hydrated(again);
  await expect(async () => {
    await again.click();
    await expect(checkedAt).not.toHaveText(first, { timeout: 1_000 });
  }).toPass();
  await expect(page).toHaveURL(`${ORIGIN}/status`);

  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Status journey" });
  await signInThroughPage(page, locale, account);
  await page.goto("/status");
  await expectStatus(page, locale);
  await expect(signIn).toHaveCount(0);
  await expect(page.getByTestId("account-menu")).toBeVisible();
});

/** Signs `account` in through the API, for a request context's setup. */
async function signInByApi(
  page: Page,
  account: { email: string; password: string },
) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin: ORIGIN },
    data: { email: account.email, password: account.password },
  });
  expect(response.status(), await response.text()).toBe(200);
}

test("a workspace of someone else and an unknown URL show the same not-found page", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = notFoundText(locale);
  // Someone else's workspace and dashboard, made in another browser.
  const context = await browser.newContext({ baseURL: ORIGIN });
  let foreign: string;
  let dashboard: string;
  try {
    const other = await context.newPage();
    const owner = newAccount(locale);
    const created = await createAccount(other, locale, owner, {
      workspace: "Not yours",
    });
    foreign = created.workspaceId!;
    await signInByApi(other, owner);
    const response = await other.request.post(
      `/v1/workspaces/${foreign}/dashboards`,
      { headers: { origin: ORIGIN }, data: { name: "Their wall" } },
    );
    expect(response.status(), await response.text()).toBe(200);
    dashboard = ((await response.json()) as { dashboard: { id: string } })
      .dashboard.id;
  } finally {
    await context.close();
  }
  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Mine" });
  await signInThroughPage(page, locale, account);

  /** The page's own words: its `main`, the site frame's content. */
  const notFound = async (path: string) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: t.title, exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("site-frame")).toBeVisible();
    return page.getByRole("main").innerText();
  };
  const unknown = await notFound("/no-such-page-at-all");
  const theirs = await notFound(`/workspaces/${foreign}`);
  expect(unknown).toContain(t.description);
  expect(theirs).toEqual(unknown);
  await expect(page.getByText("Not yours")).toHaveCount(0);
  // "Back to the app" (the page's own way back) opens the person's own.
  const back = page
    .getByTestId("not-found")
    .getByRole("link", { name: siteText(locale).backToApp, exact: true });
  await hydrated(back);
  await back.click();
  await expect(page).not.toHaveURL(new RegExp(foreign));
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]+/);

  // TV mode of their dashboard (the one `…/tv` this stage opens, as a
  // non-member, spec "Boundaries"): the app's not-found answers there
  // too, as a screen surface's chrome-free 404 (no frame, no link: a wall
  // shows no admin chrome, dashboard-page-journey), nothing of theirs.
  const tv = await page.goto(
    `/workspaces/${foreign}/dashboards/${dashboard}/tv`,
  );
  expect(tv?.status()).toBe(404);
  await expect(page.getByTestId("surface-not-found")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "404", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("site-frame")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(0);
  await expect(page.getByText("Their wall")).toHaveCount(0);

  // A visitor gets the same words with "Sign in".
  await page.context().clearCookies();
  await page.goto("/no-such-page-at-all");
  const visitor = page.getByTestId("not-found");
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(t.title);
  await expect(
    visitor.getByRole("link", { name: siteText(locale).signIn, exact: true }),
  ).toBeVisible();
});

test('"Back to the app" on /settings/account opens the person\'s workspace; a visitor gets Sign in', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = siteText(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Site frame journey",
  });
  await signInThroughPage(page, locale, account);
  for (const path of ["/settings/account", "/status"]) {
    await page.goto(path);
    const back = page.getByRole("link", { name: t.backToApp, exact: true });
    await hydrated(back);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
  }
  await page.context().clearCookies();
  await page.goto("/status");
  await expect(
    page.getByRole("link", { name: t.signIn, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: t.backToApp, exact: true }),
  ).toHaveCount(0);
});

test("/devices/approve signed out goes through /login?next=… and comes back with the code kept", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Approve frame" });
  // The tests' fake fixture code: nothing is paired, the round trip is
  // the case.
  await page.goto("/devices/approve?code=ACDE-FGHJ");
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe(
    "/devices/approve?code=ACDE-FGHJ",
  );
  const auth = authText(locale);
  const submit = page.getByRole("button", { name: auth.login.submit });
  await hydrated(submit);
  await page
    .getByLabel(auth.authFields.email, { exact: true })
    .fill(account.email);
  await page
    .getByLabel(auth.authFields.password, { exact: true })
    .fill(account.password);
  await submit.click();
  const pairing = (locale === "de" ? workspaceDe : workspaceEn).devices
    .pairing as typeof workspaceEn.devices.pairing;
  await expect(page.getByLabel(pairing.code, { exact: true })).toHaveValue(
    "ACDE-FGHJ",
  );
  await expect(page).toHaveURL(/\/devices\/approve$/);
  // In the site frame: the person's account menu, the way back.
  await expect(page.getByTestId("site-frame")).toBeVisible();
  await expect(page.getByTestId("account-menu")).toBeVisible();
  await expect(
    page.getByRole("link", { name: siteText(locale).backToApp, exact: true }),
  ).toBeVisible();
});

test('at 375 px "Back to the app" is the account menu\'s first item', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = siteText(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Site frame phone",
  });
  await signInThroughPage(page, locale, account);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/settings/account");
  // The bar is the logo and the avatar: no button.
  await expect(
    page.getByRole("link", { name: t.backToApp, exact: true }),
  ).toHaveCount(0);
  const avatar = page.getByTestId("account-menu");
  await hydrated(avatar);
  await avatar.click();
  const menu = page.getByTestId("account-menu-popover");
  await expect(menu).toBeVisible();
  const first = menu.getByRole("link").first();
  await expect(first).toHaveText(t.backToApp);
  await first.click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
});

test("from 720 px the account menu's arrow keys move only between the rows on screen", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const a = (locale === "de" ? shellDe : shellEn).shell
    .account as typeof shellEn.shell.account;
  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Site frame keys" });
  await signInThroughPage(page, locale, account);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/status");
  const avatar = page.getByTestId("account-menu");
  await hydrated(avatar);
  await avatar.click();
  const menu = page.getByTestId("account-menu-popover");
  await expect(menu).toBeVisible();
  const settings = menu.getByRole("link", { name: a.settings, exact: true });
  const signOut = menu.getByRole("button", { name: a.signOut, exact: true });
  // "Back to the app" is the bar's button here, not a row of the menu.
  await expect(
    menu.getByRole("link", { name: siteText(locale).backToApp }),
  ).toHaveCount(0);
  await settings.focus();
  await page.keyboard.press("ArrowUp");
  await expect(signOut).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(settings).toBeFocused();
  await page.keyboard.press("End");
  await expect(signOut).toBeFocused();
  await page.keyboard.press("Home");
  await expect(settings).toBeFocused();
});

/** A port nothing listens on right now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("no port")),
      );
    });
  });
}

/**
 * A second web app from the same build whose API cannot be reached
 * (NETRICS_API_URL on a port nothing listens on): the only way to make
 * the server's session check fail, which no browser route can (#1500).
 * Its origin and a stop that ends the process this test started.
 */
async function webWithoutApi(): Promise<{
  origin: string;
  stop: () => void;
}> {
  const [port, deadApi] = await Promise.all([freePort(), freePort()]);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NETRICS_API_URL: `http://127.0.0.1:${deadApi}`,
  };
  // Its own origin, so no canonical-host redirect leads back to the stack's.
  delete env.NETRICS_APP_ORIGIN;
  delete env.NETRICS_PAIRING_HOST;
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", String(port)],
    { cwd: "apps/web", env, stdio: "ignore" },
  );
  const origin = `http://localhost:${port}`;
  const stop = () => {
    child.kill();
  };
  try {
    await expect
      .poll(
        async () =>
          (await fetch(`${origin}/healthz`).catch(() => null))?.status ?? 0,
        { timeout: 60_000 },
      )
      .toBe(200);
  } catch (error) {
    stop();
    throw error;
  }
  return { origin, stop };
}

test("a workspace page whose session cannot be checked says netrics cannot be reached in the site frame: Try again on the same address; axe and 320 px, light and dark (#1500)", async ({
  page,
}, testInfo) => {
  test.slow();
  const locale = testInfo.project.name as Locale;
  const t = authText(locale).entryUnavailable;
  const web = await webWithoutApi();
  try {
    const path =
      "/workspaces/00000000-0000-4000-8000-000000001500/team?tab=members";
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const theme of ["light", "dark"] as const) {
      await page
        .context()
        .addCookies([{ name: THEME_COOKIE, value: theme, url: web.origin }]);
      await page.setViewportSize({ width: 1280, height: 800 });
      const answer = await page.goto(`${web.origin}${path}`);
      // Never kept by a cache: the next load asks again.
      expect(answer?.headers()["cache-control"]).toContain("no-store");
      await expect(page).toHaveURL(`${web.origin}${path}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(
        page.getByRole("heading", { level: 1, name: t.title, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(t.description, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByTestId("site-frame").getByTestId("entry-unavailable"),
      ).toBeVisible();
      const retry = page.getByTestId("entry-unavailable").getByRole("link");
      await expect(retry).toHaveAttribute("href", path);
      await expectNoA11yViolations(page);
      await page.setViewportSize({ width: 320, height: 700 });
      await expectNoHorizontalOverflow(page);
    }
  } finally {
    web.stop();
  }
});
