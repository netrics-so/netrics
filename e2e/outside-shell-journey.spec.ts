import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";

// The pages outside the shell (stage 4 of milestone 18, spec "Testing"):
// status, not found, the site frame. Written against today's pages and
// kept green through their rebuild (Tasks 10 and 19).

const statusText = (locale: Locale) =>
  (locale === "de" ? settingsDe : settingsEn).statusPage;
const navText = (locale: Locale) => (locale === "de" ? commonDe : commonEn).nav;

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
    name: navText(locale).signIn,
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

test.fixme("(Task 10) the site frame's Back to the app", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Site frame journey",
  });
  await signInThroughPage(page, locale, account);
  // Task 10: the site frame's "Back to the app" (its catalog key) on the
  // account and status pages leads to `/`, which opens the workspace; a
  // visitor gets "Sign in" instead and no "Back to the app".
  for (const path of ["/settings/account", "/status"]) {
    await page.goto(path);
    await page.getByRole("link", { name: /Back to the app|Zurück/ }).click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}`));
  }
  await page.context().clearCookies();
  await page.goto("/status");
  await expect(
    page.getByRole("link", { name: navText(locale).signIn, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Back to the app|Zurück/ }),
  ).toHaveCount(0);
});
