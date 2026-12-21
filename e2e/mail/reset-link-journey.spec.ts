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
  // The "sent" answer itself (the page may hold an empty status region).
  const sent = t.passwordReset.sent.split("{")[0]!.trim();
  await expect(
    page.getByRole("status").filter({ hasText: sent }),
  ).toBeVisible();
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
    await page
      .getByLabel(t.passwordReset.confirmPassword, { exact: true })
      .fill(password);
    const answered = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/auth/reset-password",
    );
    await submit.click();
    const reset = await answered;
    expect(reset.status()).toBe(200);
    // The success state itself: the "done" sentence and its exact "Sign
    // in" link (not "Back to sign in", which the form shows all along).
    const done = t.passwordReset.done.split("{link}")[0]!.trim();
    await expect(page.getByText(done)).toBeVisible();
    await expect(
      page.getByRole("link", { name: t.passwordReset.signIn, exact: true }),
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
