import { expect, test, type Page } from "@playwright/test";

import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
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

// The pages outside the shell (stage 4 of milestone 18, spec "Testing"):
// status, not found, the site frame. Written against today's pages and
// kept green through their rebuild (Tasks 10 and 19).

const statusText = (locale: Locale) =>
  (locale === "de" ? settingsDe : settingsEn).statusPage;
/** The site frame's words (the `workspace` catalog's `site`). */
const siteText = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).site as typeof workspaceEn.site;

/** The status page's own content: its title and the versions it names. */
async function expectStatus(page: Page, locale: Locale) {
  const t = statusText(locale);
  await expect(page).toHaveURL(`${ORIGIN}/status`);
  await expect(
    page.getByRole("heading", { name: t.title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(t.webVersion, { exact: true })).toBeVisible();
  await expect(page.getByText(t.apiVersion, { exact: true })).toBeVisible();
}

test("/status signed out and signed in", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const signIn = page.getByRole("link", {
    name: siteText(locale).signIn,
    exact: true,
  });

  // Public: a visitor sees it and is offered to sign in.
  await page.goto("/status");
  await expectStatus(page, locale);
  await expect(signIn).toBeVisible();

  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Status journey" });
  await signInThroughPage(page, locale, account);
  await page.goto("/status");
  await expectStatus(page, locale);
  await expect(signIn).toHaveCount(0);
});

test("a workspace of someone else and an unknown URL show the same not-found page", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  // Someone else's workspace, made in another browser.
  const context = await browser.newContext({ baseURL: ORIGIN });
  let foreign: string;
  try {
    const other = await context.newPage();
    const created = await createAccount(other, locale, newAccount(locale), {
      workspace: "Not yours",
    });
    foreign = created.workspaceId!;
  } finally {
    await context.close();
  }
  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Mine" });
  await signInThroughPage(page, locale, account);

  const notFound = async (path: string) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    return page.getByRole("heading").allTextContents();
  };
  const unknown = await notFound("/no-such-page-at-all");
  const theirs = await notFound(`/workspaces/${foreign}`);
  expect(unknown.length).toBeGreaterThan(0);
  expect(theirs).toEqual(unknown);
  await expect(page.getByText("Not yours")).toHaveCount(0);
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
