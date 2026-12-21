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
  const submit = page.getByRole("button", { name: t.passwordReset.send });
  await hydrated(submit);
  await page.getByLabel(t.authFields.email, { exact: true }).fill(email);
  await submit.click();
  await expect(page.getByRole("status")).toBeVisible();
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

    const submit = page.getByRole("button", { name: t.passwordReset.submit });
    await hydrated(submit);
    const password = `${account.password}-new`;
    await page
      .getByLabel(t.passwordReset.newPassword, { exact: true })
      .fill(password);
    await page
      .getByLabel(t.passwordReset.confirmPassword, { exact: true })
      .fill(password);
    await submit.click();
    await expect(
      page.getByRole("link", { name: t.passwordReset.signIn }),
    ).toBeVisible();

    // The other context's session is gone.
    // Within moments of the page's answer (a request sent at once was
    // still answered once in a local run, the next one 100 ms later not).
    await expect
      .poll(async () => (await otherPage.request.get("/v1/me")).status(), {
        timeout: 5_000,
      })
      .toBe(401);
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
