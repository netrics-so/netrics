import { expect, test } from "@playwright/test";

import {
  authText,
  createAccount,
  nameWorkspace,
  newAccount,
  signInThroughPage,
  signOutThroughMenu,
  signUpThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";

// Sign in and create account (stage 4 of milestone 18, spec "Testing"):
// written against the pages before their rebuild, kept green through it.
// The protections of "Protections that exist and are kept": one message
// for a wrong password and an unknown address, `next` only to a path of
// this origin, Back does not return to the sign-in page.

test("sign up through the page, sign out, sign in", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  await signUpThroughPage(page, locale, account);
  const { workspaceId } = await nameWorkspace(page, locale, "Journey");
  await page.goto(`/workspaces/${workspaceId}`);
  await signOutThroughMenu(page, locale);
  // Signed out: the workspace sends the browser to sign in, with the page
  // as next, and signing in there returns to it (#1500).
  const team = `/workspaces/${workspaceId}/team`;
  await page.goto(team);
  await expect(page).toHaveURL(/\/login\?next=/);
  const next = new URL(page.url()).searchParams.get("next");
  expect(next).toBe(team);

  await signInThroughPage(page, locale, account, next!);
  await expect(page).toHaveURL(new RegExp(`${team}$`));
});

test("a wrong password and an unknown address show the same message", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account);

  await page.goto("/login");
  const submit = page.getByRole("button", { name: t.login.submit });
  await hydrated(submit);
  const email = page.getByLabel(t.authFields.email, { exact: true });
  const password = page.getByLabel(t.authFields.password, { exact: true });
  // The whole error region, whatever it says: one alert in the page's
  // main (Next.js's route announcer is another alert, outside it).
  const alert = page.getByRole("main").getByRole("alert");
  const attempt = async (address: string, secret: string) => {
    await email.fill(address);
    await password.fill(secret);
    const answered = page.waitForResponse((response) =>
      response.url().includes("/api/auth/sign-in/email"),
    );
    await submit.click();
    expect((await answered).status()).toBeGreaterThanOrEqual(400);
    await expect(alert).toHaveCount(1);
    await expect(alert).toBeVisible();
    await expect(submit).toBeEnabled();
    return (await alert.innerText()).trim();
  };

  const wrongPassword = await attempt(account.email, "not-the-password");
  const unknownAddress = await attempt(
    newAccount(locale).email,
    account.password,
  );
  expect(wrongPassword).toBe(t.authErrors.invalidCredentials);
  expect(unknownAddress).toBe(wrongPassword);
  // Nothing typed is echoed.
  await expect(page.getByText(account.email)).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);
});

test("Enter in the email field submits", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await page.goto("/login");
  const submit = page.getByRole("button", { name: t.login.submit });
  await hydrated(submit);
  await page
    .getByLabel(t.authFields.password, { exact: true })
    .fill(account.password);
  const email = page.getByLabel(t.authFields.email, { exact: true });
  await email.fill(account.email);
  await email.press("Enter");
  await expect(page).toHaveURL(`${ORIGIN}/`);
});

test("the error takes the focus", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  await page.goto("/login");
  const submit = page.getByRole("button", { name: t.login.submit });
  await hydrated(submit);
  await page
    .getByLabel(t.authFields.email, { exact: true })
    .fill(newAccount(locale).email);
  const password = page.getByLabel(t.authFields.password, { exact: true });
  await password.fill("not-the-password");
  await password.press("Enter");
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toHaveText(t.authErrors.invalidCredentials);
  await expect(alert).toBeFocused();
  // The password is emptied, the address kept.
  await expect(password).toHaveValue("");
  await expect(
    page.getByLabel(t.authFields.email, { exact: true }),
  ).not.toHaveValue("");
});

test("at 375 px the button is in view with the password focused", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  // A phone with the on-screen keyboard open leaves about this much.
  await page.setViewportSize({ width: 375, height: 420 });
  await page.goto("/login");
  const submit = page.getByRole("button", { name: t.login.submit });
  await hydrated(submit);
  const password = page.getByLabel(t.authFields.password, { exact: true });
  await password.focus();
  await expect(password).toBeInViewport();
  await expect(submit).toBeInViewport();
});

test("?next= to a workspace page is followed", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Journey",
  });
  const team = `/workspaces/${workspaceId}/team`;
  await signInThroughPage(page, locale, account, team);
  await expect(page).toHaveURL(`${ORIGIN}${team}`);
});

test("?next=//example.org and ?next=https://example.org land on /", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  // No workspace: `/` stays on this origin's own page.
  await createAccount(page, locale, account);
  for (const next of ["//example.org", "https://example.org"]) {
    await signInThroughPage(page, locale, account, next);
    await expect(page).toHaveURL(`${ORIGIN}/`);
    await page.context().clearCookies();
  }
});

test("a next with a control character stays on this origin", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  const hostile = "/\t/example.org";
  // After signing in through the form, and signed in on a second visit.
  await signInThroughPage(page, locale, account, hostile);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await page.goto(`/login?next=${encodeURIComponent(hostile)}`);
  await expect(page).toHaveURL(`${ORIGIN}/`);
});

test("Back after sign-in does not return to /login", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await page.goto("/status");
  await signInThroughPage(page, locale, account);
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}/status`);
});

test("a signed-in visit to /login moves on", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Journey",
  });
  await signInThroughPage(page, locale, account);
  await page.goto("/login");
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
  // With a safe next, on to it.
  const team = `/workspaces/${workspaceId}/team`;
  await page.goto(`/login?next=${encodeURIComponent(team)}`);
  await expect(page).toHaveURL(`${ORIGIN}${team}`);
});
