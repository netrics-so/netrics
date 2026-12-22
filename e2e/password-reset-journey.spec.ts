import { expect, test, type Page } from "@playwright/test";

import { authText, createAccount, newAccount } from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";

// Forgot password and new password (stage 4 of milestone 18, spec
// "Testing"): written against the pages before their rebuild, kept green
// through it (Task 13 rebuilt them on the entry frame). The emailed link
// itself is followed in the `mail` project (Task 7): this stack sends no
// mail.

/**
 * The "sent" sentence as the page renders it: the catalog's sentence with
 * its one placeholder (the link's lifetime, 1 hour) filled in.
 */
function sentSentence(locale: Locale): string {
  const sentence = authText(locale).passwordReset.sent.replace(
    /\{hours, plural, .*\}\}/,
    locale === "de" ? "1 Stunde" : "1 hour",
  );
  expect(sentence).not.toContain("{");
  return sentence;
}

/** Asks for a reset link for `email` on /forgot-password; the answer's text. */
async function requestLink(page: Page, locale: Locale, email: string) {
  const t = authText(locale);
  await page.goto("/forgot-password");
  const submit = page.getByRole("button", { name: t.passwordReset.send });
  await hydrated(submit);
  await page.getByLabel(t.authFields.email, { exact: true }).fill(email);
  await submit.click();
  // The success state in place of the form (Next's route announcer is a
  // second live region outside `main`).
  const answer = page.getByRole("main").getByRole("status");
  await expect(answer).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: t.passwordReset.sentTitle }),
  ).toBeVisible();
  await expect(submit).toHaveCount(0);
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
  // The "sent" state, whole: its title and its sentence, not an error.
  expect(known).toBe(`${t.passwordReset.sentTitle}${sentSentence(locale)}`);
  await expect(page.getByText(t.passwordReset.requestFailed)).toHaveCount(0);

  // "Use another address": the form again, empty.
  await page
    .getByRole("button", { name: t.passwordReset.anotherAddress })
    .click();
  const email = page.getByLabel(t.authFields.email, { exact: true });
  await expect(email).toHaveValue("");
  await expect(email).toBeFocused();
});

test("an invalid link says so and offers a new one", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const invalidState = page.getByRole("heading", {
    level: 1,
    name: t.passwordReset.invalidTitle,
  });

  // As the API hands over a link it refused (expired, used, made up).
  await page.goto("/reset-password?error=INVALID_TOKEN");
  await expect(invalidState).toBeVisible();
  await expect(page.getByText(t.passwordReset.invalidLink)).toBeVisible();
  const again = page.getByRole("link", { name: t.passwordReset.requestNew });
  await expect(again).toBeVisible();
  await expect(
    page.getByRole("link", { name: t.passwordReset.backToSignIn }),
  ).toBeVisible();

  // Without a token at all: the same state, the other sentence.
  await page.goto("/reset-password");
  await expect(invalidState).toBeVisible();
  await expect(page.getByText(t.passwordReset.missingLink)).toBeVisible();

  // A made-up token: the form is shown, the API refuses it on submit.
  await page.goto("/reset-password?token=made-up-token");
  const submit = page.getByRole("button", { name: t.passwordReset.submit });
  await hydrated(submit);
  // One password field, typed once.
  await expect(page.locator('input[type="password"]')).toHaveCount(1);
  await page
    .getByLabel(t.passwordReset.newPassword, { exact: true })
    .fill("a-new-password-1");
  await submit.click();
  await expect(invalidState).toBeVisible();
  await expect(page.getByText(t.passwordReset.invalidLink)).toBeVisible();
  const offered = page.getByRole("link", { name: t.passwordReset.requestNew });
  await expect(offered).toBeVisible();
  await offered.click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});
