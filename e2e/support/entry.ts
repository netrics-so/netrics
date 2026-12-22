import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { authDe } from "../../apps/web/src/messages/auth/de.ts";
import { authEn } from "../../apps/web/src/messages/auth/en.ts";
import { shellDe } from "../../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../../apps/web/src/messages/shell/en.ts";
import { workspaceDe } from "../../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { ORIGIN } from "./origin.ts";
import { TERMS_HEADERS } from "./stack.ts";

/**
 * The entry pages' own forms, filled by their labels (stage 4 of
 * milestone 18): sign up, sign in, sign out and name a workspace as a
 * person does, so the journeys that use them hold through the pages'
 * rebuild. The labels come from the `auth` catalog (Task 11 rebuilt
 * sign in and create account on them unchanged; sign-up ticks the terms
 * box where there is one). Each helper waits
 * for the form's submit button to be hydrated before it types.
 */

/** The `auth` catalog in `locale`. */
export function authText(locale: Locale) {
  return locale === "de" ? authDe : authEn;
}

export type Account = { name: string; email: string; password: string };

/**
 * A new account's details: a random address under example.com. For
 * journeys only, never for a visual seed (whose addresses must be the
 * same in every run: e2e/visual/admin-seed.ts).
 */
export function newAccount(locale: Locale): Account {
  const id = randomUUID();
  return {
    name: `Entry ${locale}`,
    email: `e2e-entry-${id}@example.com`,
    password: `e2e-password-${id}`,
  };
}

const acceptLanguage = (locale: Locale) =>
  locale === "de" ? "de-DE,de;q=0.9" : "en-US,en;q=0.9";

/**
 * `account` created through the API (with a workspace when asked), and
 * nobody signed in afterwards: the browser's cookies are cleared. For a
 * journey whose subject is not the sign-up itself. The sign-up accepts
 * the invented terms (TERMS_HEADERS), as a person ticks the box on a
 * stack that names them; a stack without terms ignores the header.
 */
export async function createAccount(
  page: Page,
  locale: Locale,
  account: Account,
  options: { workspace?: string } = {},
): Promise<{ workspaceId: string | null }> {
  const headers = { origin: ORIGIN, "accept-language": acceptLanguage(locale) };
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    headers: { ...headers, ...TERMS_HEADERS },
    data: account,
  });
  expect(signUp.status(), await signUp.text()).toBe(200);
  let workspaceId: string | null = null;
  if (options.workspace) {
    const created = await page.request.post("/v1/workspaces", {
      headers,
      data: { name: options.workspace },
    });
    expect(created.status(), await created.text()).toBe(200);
    workspaceId = ((await created.json()) as { workspace: { id: string } })
      .workspace.id;
  }
  await page.context().clearCookies();
  return { workspaceId };
}

/** The new workspace's form (`/` and the shell's flyout) in `locale`. */
export function newWorkspaceText(locale: Locale) {
  return (locale === "de" ? workspaceDe : workspaceEn).workspace
    .newWorkspace as typeof workspaceEn.workspace.newWorkspace;
}

/** Creates `account` on `/signup` and waits for `/`, signed in. */
export async function signUpThroughPage(
  page: Page,
  locale: Locale,
  account: Account,
): Promise<void> {
  const t = authText(locale);
  await page.goto("/signup");
  const submit = page.getByRole("button", { name: t.signup.submit });
  await hydrated(submit);
  await page.getByLabel(t.authFields.name, { exact: true }).fill(account.name);
  await page
    .getByLabel(t.authFields.email, { exact: true })
    .fill(account.email);
  await page
    .getByLabel(t.authFields.password, { exact: true })
    .fill(account.password);
  // On a stack that names terms, the box a person ticks.
  const terms = termsBox(page, locale);
  if (await terms.count()) await terms.check();
  await submit.click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
}

/**
 * The terms box of a form that creates an account (only on a stack that
 * names terms, e2e/support/stack.ts), by its accessible name: the whole
 * sentence with the two links' words in it.
 */
export function termsBox(page: Page, locale: Locale) {
  const t = authText(locale).signup;
  const name = t.terms
    .replace("{terms}", t.termsLink)
    .replace("{privacy}", t.privacyLink);
  return page.getByRole("checkbox", { name, exact: true });
}

/**
 * Signs `account` in on `/login` (with `?next=` when given, as it is: a
 * journey may hand it a value the page must refuse) and waits until the
 * page has moved on from `/login`.
 */
export async function signInThroughPage(
  page: Page,
  locale: Locale,
  account: Pick<Account, "email" | "password">,
  next?: string,
): Promise<void> {
  const t = authText(locale);
  await page.goto(
    next === undefined ? "/login" : `/login?next=${encodeURIComponent(next)}`,
  );
  const submit = page.getByRole("button", { name: t.login.submit });
  await hydrated(submit);
  await page
    .getByLabel(t.authFields.email, { exact: true })
    .fill(account.email);
  await page
    .getByLabel(t.authFields.password, { exact: true })
    .fill(account.password);
  await submit.click();
  await expect(page).not.toHaveURL(/\/login(\?|$)/);
}

/**
 * Signs out through the account menu of the page shown (the shell's top
 * bar) and waits for `/login`.
 */
export async function signOutThroughMenu(
  page: Page,
  locale: Locale,
): Promise<void> {
  const t = (locale === "de" ? shellDe : shellEn).shell;
  const trigger = page.getByTestId("account-menu");
  await hydrated(trigger);
  await trigger.click();
  await page
    .getByTestId("account-menu-popover")
    .getByRole("button", { name: t.account.signOut })
    .click();
  await expect(page).toHaveURL(/\/login$/);
}

/**
 * Names the first (or a new) workspace on `/` (opened when the page is
 * elsewhere), with the demo data only when asked, and waits for the new
 * workspace's Overview, where the form lands: its id is read from there.
 */
export async function nameWorkspace(
  page: Page,
  locale: Locale,
  name: string,
  options: { demo?: boolean } = {},
): Promise<{ workspaceId: string }> {
  const t = newWorkspaceText(locale);
  if (new URL(page.url()).pathname !== "/") await page.goto("/");
  const submit = page.getByRole("button", { name: t.create });
  await hydrated(submit);
  await page.getByLabel(t.name, { exact: true }).fill(name);
  await page
    .getByRole("checkbox", { name: t.demo })
    .setChecked(options.demo ?? false);
  await submit.click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  const workspaceId = /\/workspaces\/([0-9a-f-]{36})$/.exec(page.url())![1]!;
  return { workspaceId };
}
