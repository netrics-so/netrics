import { expect, test } from "@playwright/test";

import { accountDe } from "../apps/web/src/messages/account/de.ts";
import { accountEn } from "../apps/web/src/messages/account/en.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";

// The Account page (stage 4 of milestone 18, spec "Testing"): written
// against the page before its rebuild (Task 18), kept green through it.

const text = (locale: Locale) =>
  (locale === "de" ? accountDe : accountEn).account;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

test("the language changes", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const other: Locale = locale === "de" ? "en" : "de";
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await signInThroughPage(page, locale, account);

  await page.goto("/settings/account");
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  const language = page.getByLabel(text(locale).language.label, {
    exact: true,
  });
  await hydrated(language);
  await language.selectOption({ value: other });
  await page.getByRole("button", { name: common(locale).save }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", other);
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
    await expect(page.getByText(t.passwordChanged)).toBeVisible();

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
