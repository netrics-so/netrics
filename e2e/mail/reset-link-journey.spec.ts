import type { Page } from "@playwright/test";

import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
} from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import type { Locale } from "../support/labels.ts";
import { waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { expect, localeOf, mailSubject, newContext, test } from "./fixtures.ts";

// The mailed reset link (stage 4 of milestone 18, spec "Testing"): the
// second half of password-reset-journey, which the default stack cannot
// follow because it sends no mail. Written against today's pages before
// their rebuild (Task 13), kept green through it.

/** Asks for a reset link for `email` on /forgot-password. */
async function requestLink(page: Page, locale: Locale, email: string) {
  const t = authText(locale);
  await page.goto("/forgot-password");
  const submit = page.getByRole("button", {
    name: t.passwordReset.send,
    exact: true,
  });
  await hydrated(submit);
  await page.getByLabel(t.authFields.email, { exact: true }).fill(email);
  await submit.click();
  // The success state itself: its title and the sentence as rendered
  // (the catalog's one placeholder, the link's lifetime, filled in).
  const sent = t.passwordReset.sent.replace(
    /\{hours, plural, .*\}\}/,
    locale === "de" ? "1 Stunde" : "1 hour",
  );
  expect(sent).not.toContain("{");
  const answer = page.getByRole("main").getByRole("status");
  await expect(answer).toHaveText(`${t.passwordReset.sentTitle}${sent}`);
}

test("the mailed link opens /reset-password with a token; a new password is set; the old session in a second context is signed out; the old password no longer signs in", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = authText(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account);

  // A session that must not survive the reset.
  const other = await newContext(browser, locale);
  try {
    const otherPage = await other.newPage();
    await signInThroughPage(otherPage, locale, account);
    expect((await otherPage.request.get("/v1/me")).status()).toBe(200);

    await requestLink(page, locale, account.email);
    const mail = await waitForMail(account.email, {
      subject: mailSubject(locale, "passwordReset"),
    });
    // The library's reset address on the web origin, which hands over to
    // the page with the token.
    expect(mail.link.startsWith(`${ORIGIN}/api/auth/reset-password/`)).toBe(
      true,
    );
    await page.goto(mail.link);
    await expect(page).toHaveURL(/\/reset-password\?token=[^&]+/);

    const submit = page.getByRole("button", {
      name: t.passwordReset.submit,
      exact: true,
    });
    await hydrated(submit);
    const password = `${account.password}-new`;
    await page
      .getByLabel(t.passwordReset.newPassword, { exact: true })
      .fill(password);
    const answered = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/auth/reset-password",
    );
    await submit.click();
    const reset = await answered;
    expect(reset.status()).toBe(200);
    // The success state itself: its title and sentence in `main`'s one
    // status, and its exact "Sign in" (not "Back to sign in").
    await expect(page.getByRole("main").getByRole("status")).toHaveText(
      `${t.passwordReset.doneTitle}${t.passwordReset.doneText}`,
    );
    await expect(
      page.getByRole("button", { name: t.passwordReset.signIn, exact: true }),
    ).toBeVisible();
    await expect(submit).toHaveCount(0);

    // The other context's session is gone: its first look after the
    // answer, no waiting (the library deletes the sessions before it
    // answers; apps/server/src/auth.test.ts pins that on the API).
    const resetAt = Date.now();
    const first = await otherPage.request.get("/v1/me");
    expect(
      first.status(),
      `GET /v1/me ${Date.now() - resetAt} ms after the reset's 200`,
    ).toBe(401);
    await otherPage.goto("/");
    await expect(otherPage).toHaveURL(/\/login(\?|$)/);

    // "Sign in" takes the used link's place in the history: Back does not
    // return to it.
    await page
      .getByRole("button", { name: t.passwordReset.signIn, exact: true })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/reset-password/);

    // The link works once: opened again, the API hands over its refusal.
    await page.goto(mail.link);
    await expect(page).toHaveURL(/\/reset-password\?error=INVALID_TOKEN$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: t.passwordReset.invalidTitle,
      }),
    ).toBeVisible();
  } finally {
    await other.close();
  }

  // The old password no longer signs in; the new one does.
  const old = await page.request.post("/api/auth/sign-in/email", {
    headers: { origin: ORIGIN },
    data: { email: account.email, password: account.password },
  });
  expect(old.status()).toBe(401);
  await page.context().clearCookies();
  await signInThroughPage(page, locale, {
    email: account.email,
    password: `${account.password}-new`,
  });
  expect((await page.request.get("/v1/me")).status()).toBe(200);
});

test("a reset finished while this browser is signed in as another account says whom as; Switch account leads to sign-in signed out", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = authText(locale);
  const signedIn = newAccount(locale);
  const resetFor = newAccount(locale);
  await createAccount(page, locale, signedIn);
  await createAccount(page, locale, resetFor);
  await signInThroughPage(page, locale, signedIn);

  // The link is asked for elsewhere; it is opened in this signed-in browser.
  const other = await newContext(browser, locale);
  try {
    await requestLink(await other.newPage(), locale, resetFor.email);
  } finally {
    await other.close();
  }
  const mail = await waitForMail(resetFor.email, {
    subject: mailSubject(locale, "passwordReset"),
  });
  await page.goto(mail.link);
  await expect(page).toHaveURL(/\/reset-password\?token=[^&]+/);
  const submit = page.getByRole("button", {
    name: t.passwordReset.submit,
    exact: true,
  });
  await hydrated(submit);
  await page
    .getByLabel(t.passwordReset.newPassword, { exact: true })
    .fill(`${resetFor.password}-new`);
  await submit.click();

  // Never a plain "Sign in", which would open the other account's start.
  const done = page.getByRole("main").getByRole("status");
  await expect(done).toContainText(
    t.passwordReset.signedInHere.replace("{signedIn}", signedIn.email),
  );
  await expect(
    page.getByRole("button", { name: t.passwordReset.signIn, exact: true }),
  ).toHaveCount(0);
  // The other way on: a link to the start that replaces the used link's
  // entry (#1500).
  await expect(
    page.getByRole("link", { name: t.passwordReset.stay, exact: true }),
  ).toHaveAttribute("href", "/");
  // Still signed in as that account: nothing went on by itself.
  expect((await page.request.get("/v1/me")).status()).toBe(200);

  await page
    .getByRole("button", { name: t.passwordReset.switchAccount, exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/v1/me")).status()).toBe(401);
  // In place of the used link: Back does not return to it.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/reset-password/);
});

test("GET and POST /reset-password, /setup, /invite/x, /confirm-email and /login (with an invitation in next) answer with Referrer-Policy: no-referrer and Cache-Control: no-store", async ({
  page,
}) => {
  // Their URLs hold single-use tokens (spec "One change to the web
  // server's own headers"). The first answer itself, not where a
  // redirect leads; with a token-like query as the links carry one.
  const expectTokenHeaders = (
    response: { status(): number; headers(): Record<string, string> },
    what: string,
  ) => {
    expect(response.status(), what).toBeLessThan(500);
    const headers = response.headers();
    expect(headers["referrer-policy"], what).toBe("no-referrer");
    // Exactly the config's value: a rendered page without the entry
    // would carry Next's own longer value, which holds no-store too.
    expect(headers["cache-control"], what).toBe("no-store");
  };
  for (const path of [
    "/reset-password?token=header-check",
    "/reset-password?error=INVALID_TOKEN",
    "/setup?token=header-check",
    "/invite/header-check",
    "/confirm-email?token=header-check",
    // Sign-in carries an invitation's address in `next`.
    "/login?next=%2Finvite%2Fheader-check",
    "/login",
  ]) {
    expectTokenHeaders(
      await page.request.get(path, { maxRedirects: 0 }),
      `GET ${path}`,
    );
  }
  // A submit before hydration posts the form to its own URL, token and
  // all (method="post"): that answer carries the headers too.
  for (const path of [
    "/reset-password?token=header-check",
    "/setup?token=header-check",
    "/confirm-email?token=header-check",
    "/login?next=%2Finvite%2Fheader-check",
  ]) {
    expectTokenHeaders(
      await page.request.post(path, {
        maxRedirects: 0,
        form: { password: "header-check-password" },
      }),
      `POST ${path}`,
    );
  }
  // And a page without a token keeps the site's policy.
  const forgot = await page.request.get("/forgot-password", {
    maxRedirects: 0,
  });
  expect(forgot.headers()["referrer-policy"]).toBe(
    "strict-origin-when-cross-origin",
  );
});
