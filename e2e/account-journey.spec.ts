import { expect, test, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { accountDe } from "../apps/web/src/messages/account/de.ts";
import { accountEn } from "../apps/web/src/messages/account/en.ts";
import { authDe } from "../apps/web/src/messages/auth/de.ts";
import { authEn } from "../apps/web/src/messages/auth/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { choose } from "./support/select.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The Account page (stage 4 of milestone 18, spec "Account" and
// "Testing"): written against the page before its rebuild (Task 1), kept
// green through it and extended with the rebuilt page (Task 18).

const text = (locale: Locale) =>
  (locale === "de" ? accountDe : accountEn).account;
const auth = (locale: Locale) => (locale === "de" ? authDe : authEn);
const site = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).site;

/** The title of the notice shown in the bar at the bottom. */
const noticeTitle = (page: Page) =>
  page.getByTestId("bottom-notice").getByTestId("notice-title");

/** The account's page, hydrated, as a signed-in person opens it. */
async function openAccount(page: Page, locale: Locale) {
  await page.goto("/settings/account");
  const change = page.getByRole("button", {
    name: text(locale).changePassword,
    exact: true,
  });
  await hydrated(change);
  return change;
}

test("the language changes", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const other: Locale = locale === "de" ? "en" : "de";
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await signInThroughPage(page, locale, account);

  await page.goto("/settings/account");
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  const language = page.getByRole("combobox", {
    name: text(locale).language.label,
    exact: true,
  });
  await hydrated(language);
  // It saves when it changes: no Save button.
  await choose(language, other === "de" ? "Deutsch" : "English");
  await expect(page.locator("html")).toHaveAttribute("lang", other);
  // Said in the notice bar, in the new language.
  await expect(noticeTitle(page)).toHaveText(text(other).language.saved);
  await expect(
    page.getByRole("heading", { name: text(other).title, exact: true }),
  ).toBeVisible();
  // Stored with the account: a new load is in it too.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", other);
});

test("a changed password signs a second context out", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Account journey",
  });
  await signInThroughPage(page, locale, account);

  const context = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    baseURL: ORIGIN,
  });
  try {
    const other = await context.newPage();
    await signInThroughPage(other, locale, account);
    await expect(other).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));

    await page.goto("/settings/account");
    const change = page.getByRole("button", { name: t.changePassword });
    await hydrated(change);
    await page
      .getByLabel(t.currentPassword, { exact: true })
      .fill(account.password);
    await page
      .getByLabel(t.newPassword, { exact: true })
      .fill(`${account.password}-new`);
    await change.click();
    // Said in the notice bar (its title; the live region says it too).
    await expect(noticeTitle(page)).toHaveText(t.passwordChanged);

    // The other session is gone; this one stays.
    await other.goto(`/workspaces/${workspaceId}`);
    await expect(other).toHaveURL(/\/login(\?|$)/);
    await page.goto(`/workspaces/${workspaceId}`);
    await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
    // The new password signs in.
    await signInThroughPage(other, locale, {
      email: account.email,
      password: `${account.password}-new`,
    });
    await expect(other).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
  } finally {
    await context.close();
  }
});

test("sign out fails once (a blocked request) and says so", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await signInThroughPage(page, locale, account);

  await page.goto("/settings/account");
  const signOut = page.getByRole("button", { name: t.signOut, exact: true });
  await hydrated(signOut);
  // The request is blocked once.
  let blocked = 0;
  await page.route("**/api/auth/sign-out", async (route) => {
    blocked += 1;
    await route.abort();
  });
  await signOut.click();
  await expect(page.getByText(t.signOutFailed)).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/account$/);
  expect(blocked).toBe(1);

  // Again, unblocked: signed out.
  await page.unroute("**/api/auth/sign-out");
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
});

test("a wrong current password and a new one that is too short are their fields' errors", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const errors = auth(locale).authErrors;
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await signInThroughPage(page, locale, account);
  const change = await openAccount(page, locale);
  const current = page.getByLabel(t.currentPassword, { exact: true });
  const fresh = page.getByLabel(t.newPassword, { exact: true });

  // Too short: refused before any request, the new field focused.
  await current.fill(account.password);
  await fresh.fill("short");
  await change.click();
  await expect(fresh).toBeFocused();
  await expect(fresh).toHaveAttribute("aria-invalid", "true");
  await expect(
    page.getByText(errors.passwordTooShort.replace("{count}", "8")),
  ).toBeVisible();

  // Wrong current password: the first field's error, focused.
  await current.fill(`${account.password}-wrong`);
  await fresh.fill(`${account.password}-new`);
  await change.click();
  await expect(current).toBeFocused();
  await expect(current).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(errors.wrongPassword)).toBeVisible();
  // Nothing typed reached the URL.
  expect(page.url()).toMatch(/\/settings\/account$/);

  // The old password still signs in: nothing was changed.
  await page.context().clearCookies();
  await signInThroughPage(page, locale, account);
});

test("the page is the site frame's: the account menu and Back to the app", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Account frame",
  });
  await signInThroughPage(page, locale, account);
  await openAccount(page, locale);
  await expect(
    page.getByRole("heading", { level: 1, name: text(locale).title }),
  ).toBeVisible();
  await expect(page.getByTestId("account-menu")).toBeVisible();
  // The workspace row leads to its Overview.
  const table = page.getByRole("table", { name: text(locale).memberships });
  await expect(
    table.getByRole("link", { name: "Account frame" }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}`);
  await page
    .getByRole("link", { name: site(locale).backToApp, exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
});

// The states without a baseline (plan "Global Constraints"): a field's
// error, the Password card's error line (429) and the Session card's
// (a failed sign-out), each checked by axe with the site frame's bar in
// the light and the dark theme, and at 320 px.
test("axe: the password's errors and the session's error line, light and dark", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account, { workspace: "Account axe" });
  await signInThroughPage(page, locale, account);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const frame = '[data-testid="site-frame"]';
  const check = async () => {
    await expectNoA11yViolations(page, [], [frame]);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
  };

  for (const theme of ["light", "dark"] as const) {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
    const change = await openAccount(page, locale);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

    // A wrong current password: the field's error.
    const current = page.getByLabel(t.currentPassword, { exact: true });
    await current.fill(`${account.password}-wrong`);
    await page
      .getByLabel(t.newPassword, { exact: true })
      .fill(`${account.password}-new`);
    await change.click();
    await expect(current).toHaveAttribute("aria-invalid", "true");
    // The wrong one is emptied; the new one is kept.
    await expect(current).toHaveValue("");
    await expect(
      page.getByLabel(t.newPassword, { exact: true }),
    ).not.toHaveValue("");
    await check();

    // 429: the card's error line (the answer fulfilled in the browser,
    // so the server's limit is not spent).
    await page.route("**/api/auth/change-password", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ message: "Too many requests" }),
      }),
    );
    await current.fill(account.password);
    await change.click();
    const line = page.getByTestId("password-error");
    await expect(line).toHaveText(auth(locale).authErrors.tooManyAttempts);
    await expect(line).toBeFocused();
    // A failure that belongs to no field empties both passwords.
    await expect(current).toHaveValue("");
    await expect(page.getByLabel(t.newPassword, { exact: true })).toHaveValue(
      "",
    );
    await check();
    await page.unroute("**/api/auth/change-password");

    // Nothing typed left, so signing out does not ask; it fails once.
    await page.route("**/api/auth/sign-out", (route) => route.abort());
    await page.getByRole("button", { name: t.signOut, exact: true }).click();
    await expect(page.getByTestId("sign-out-error")).toHaveText(
      t.signOutFailed,
    );
    // One Banner on the page: the session's replaced the password's.
    await expect(page.getByTestId("password-error")).toHaveCount(0);
    await check();
    await page.unroute("**/api/auth/sign-out");
  }
});

test("signed out: a real 307 to /login without next, also with a session cookie that no longer works", async ({
  page,
}) => {
  const visit = () =>
    page.request.get("/settings/account", { maxRedirects: 0 });
  const answer = await visit();
  expect(answer.status()).toBe(307);
  expect(answer.headers()["location"]).toBe("/login");

  await page.context().addCookies([
    {
      name: "better-auth.session_token",
      value: "not-a-session",
      url: ORIGIN,
    },
  ]);
  const stale = await visit();
  expect(stale.status()).toBe(307);
  expect(stale.headers()["location"]).toBe("/login");
});
