import type { Page } from "@playwright/test";

import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
  signUpThroughPage,
  termsBox,
} from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import {
  createAccountAndJoin,
  expectInWorkspace,
  openInvitation,
} from "../support/invitation.ts";
import { confirmInDatabase, waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { TERMS } from "../support/stack.ts";
import { inviteMember } from "../support/team.ts";
import { expect, localeOf, mailSubject, newContext, test } from "./fixtures.ts";

// The terms box (stage 4 of milestone 18, Task 15; spec "Create account",
// "Terms acceptance"): this stack names invented terms (TERMS_ENV in
// playwright.mail.config.ts), so every form that creates an account shows
// the box, and the server refuses a sign-up that did not accept them.

/** The sign-up requests `page` sends from now on. */
const signUpRequests = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/auth/sign-up/email"))
      sent.push(request.url());
  });
  return sent;
};

test("the box is there, unticked; sending without it creates no account (a second sign-up with the same address still succeeds)", async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = authText(locale);
  const account = newAccount(locale);
  const sent = signUpRequests(page);
  await page.goto("/signup");
  const submit = page.getByRole("button", { name: t.signup.submit });
  await hydrated(submit);
  const box = termsBox(page, locale);
  await expect(box).not.toBeChecked();
  // The two names link to the two addresses, in a new tab.
  for (const [name, href] of [
    [t.signup.termsLink, TERMS.termsUrl],
    [t.signup.privacyLink, TERMS.privacyUrl],
  ] as const)
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute(
      "href",
      href,
    );
  await page.getByLabel(t.authFields.name, { exact: true }).fill(account.name);
  await page
    .getByLabel(t.authFields.email, { exact: true })
    .fill(account.email);
  await page
    .getByLabel(t.authFields.password, { exact: true })
    .fill(account.password);
  await submit.click();
  await expect(box).toBeFocused();
  await expect(page.getByText(t.signup.termsMissing)).toBeVisible();
  expect(sent).toEqual([]);
  await expect(page).toHaveURL(`${ORIGIN}/signup`);

  // A request that skips the page and the box is refused, and makes
  // nothing.
  const refused = await page.request.post("/api/auth/sign-up/email", {
    headers: { origin: ORIGIN },
    data: account,
  });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).toContain("TERMS_NOT_ACCEPTED");
  expect((await page.request.get("/v1/me")).status()).toBe(401);

  // The same address signs up with the box ticked.
  await box.check();
  await submit.click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  expect((await page.request.get("/v1/me")).status()).toBe(200);
});

test("with it the account exists", async ({ page }, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  await signUpThroughPage(page, locale, account);
  const me = (await (await page.request.get("/v1/me")).json()) as {
    user: { email: string };
  };
  expect(me.user.email).toBe(account.email.toLowerCase());
});

test("the invitation's sign-up shows and needs the same box", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = authText(locale);
  const owner = newAccount(locale);
  await createAccount(page, locale, owner);
  await confirmInDatabase(owner.email);
  await signInThroughPage(page, locale, owner);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Terms journey" },
  });
  expect(created.status(), await created.text()).toBe(200);
  const workspaceId = ((await created.json()) as { workspace: { id: string } })
    .workspace.id;
  const invitee = { ...newAccount(locale), name: `Terms ${locale}` };
  await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });
  const mail = await waitForMail(invitee.email, {
    subject: mailSubject(locale, "invitation"),
  });

  const context = await newContext(browser, locale);
  try {
    const other = await context.newPage();
    const sent = signUpRequests(other);
    await openInvitation(other, mail.link);
    const box = termsBox(other, locale);
    await expect(box).not.toBeChecked();
    await createAccountAndJoin(other, locale, invitee, { tick: false });
    await expect(box).toBeFocused();
    await expect(other.getByText(t.signup.termsMissing)).toBeVisible();
    expect(sent).toEqual([]);
    await box.check();
    await other
      .getByRole("button", { name: t.invite.createAndJoin, exact: true })
      .click();
    await expectInWorkspace(other, workspaceId);
    expect(sent).toHaveLength(1);
  } finally {
    await context.close();
  }
});
