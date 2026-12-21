import { expect, test, type Page } from "@playwright/test";

import { authText, createAccount, newAccount } from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";

// Forgot password and new password (stage 4 of milestone 18, spec
// "Testing"): written against the pages before their rebuild, kept green
// through it. The emailed link itself is followed in the `mail` project
// (Task 7): this stack sends no mail.

/** Asks for a reset link for `email` on /forgot-password; the answer's text. */
async function requestLink(page: Page, locale: Locale, email: string) {
  const t = authText(locale);
  await page.goto("/forgot-password");
  const submit = page.getByRole("button", { name: t.passwordReset.send });
  await hydrated(submit);
  await page.getByLabel(t.authFields.email, { exact: true }).fill(email);
  await submit.click();
  const answer = page.getByRole("status");
  await expect(answer).toBeVisible();
  return (await answer.textContent())?.trim();
}

test("a known and an unknown address get the same answer", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const account = newAccount(locale);
  await createAccount(page, locale, account);

  const known = await requestLink(page, locale, account.email);
  const unknown = await requestLink(page, locale, newAccount(locale).email);
  expect(known).toBeTruthy();
  expect(unknown).toBe(known);
  // The "sent" sentence, not an error.
  expect(known).toContain(t.passwordReset.sent.split(",")[0]!.split("{")[0]);
  await expect(page.getByText(t.passwordReset.sendFailed)).toHaveCount(0);
});

test("an invalid link says so and offers a new one", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);

  // As the API hands over a link it refused (expired, used, made up).
  await page.goto("/reset-password?error=INVALID_TOKEN");
  await expect(page.getByText(t.passwordReset.invalidLink)).toBeVisible();
  const again = page.getByRole("link", { name: t.passwordReset.requestNew });
  await expect(again).toBeVisible();

  // A made-up token: the form is shown, the API refuses it on submit.
  await page.goto("/reset-password?token=made-up-token");
  const submit = page.getByRole("button", { name: t.passwordReset.submit });
  await hydrated(submit);
  await page
    .getByLabel(t.passwordReset.newPassword, { exact: true })
    .fill("a-new-password-1");
  await page
    .getByLabel(t.passwordReset.confirmPassword, { exact: true })
    .fill("a-new-password-1");
  await submit.click();
  await expect(page.getByText(t.passwordReset.invalidLink)).toBeVisible();
  const offered = page.getByRole("link", { name: t.passwordReset.requestNew });
  await expect(offered).toBeVisible();
  await offered.click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});
