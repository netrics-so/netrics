import type { Browser, Page } from "@playwright/test";

import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
} from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import type { Locale } from "../support/labels.ts";
import { confirmInDatabase, mailCount, waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { inviteMember, teamText } from "../support/team.ts";
import { expect, localeOf, mailSubject, newContext, test } from "./fixtures.ts";

// The emailed invitation (stage 4 of milestone 18, spec "Testing"):
// with mail, the Team page shows no link and the invitee follows the one
// in the mail. Written against today's pages before their rebuild (Tasks
// 20 and 21), kept green through it. The link-only invitation is the
// default stack's (invitation-journey).

/**
 * An owner with a workspace, signed in on `page`. This stack sends mail,
 * so the gate is on: the account is confirmed straight in the database
 * before it creates the workspace (the confirmation is not this
 * journey's subject).
 */
async function owner(page: Page, locale: Locale) {
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await confirmInDatabase(account.email);
  await signInThroughPage(page, locale, account);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Mail journey" },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { workspace } = (await created.json()) as {
    workspace: { id: string };
  };
  return { account, workspaceId: workspace.id };
}

/**
 * Invites a new address as editor, follows the mailed link in a second
 * context, creates the account there and waits until it is in the
 * workspace. Answers the second context (closed by the caller) and the
 * invitee's address.
 */
async function acceptMailedInvitation(
  page: Page,
  browser: Browser,
  locale: Locale,
  workspaceId: string,
) {
  const t = authText(locale);
  const invitee = { ...newAccount(locale), name: `Mailed ${locale}` };
  const { link: shown } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "editor",
  });
  expect(shown).toBeNull();
  await expect(
    page.getByLabel(teamText(locale).inviteLink, { exact: true }),
  ).toHaveCount(0);

  const mail = await waitForMail(invitee.email, {
    subject: mailSubject(locale, "invitation"),
  });
  expect(mail.link).toMatch(new RegExp(`^${ORIGIN}/invite/[^/?#]+$`));

  const context = await newContext(browser, locale);
  const other = await context.newPage();
  await other.goto(mail.link);
  const submit = other.getByRole("button", {
    name: t.invite.createAndJoin,
    exact: true,
  });
  await hydrated(submit);
  await expect(
    other.getByLabel(t.authFields.email, { exact: true }),
  ).toHaveValue(invitee.email);
  await other.getByLabel(t.authFields.name, { exact: true }).fill(invitee.name);
  await other
    .getByLabel(t.authFields.password, { exact: true })
    .fill(invitee.password);
  await submit.click();
  await expect(other).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}(\\/|\\?|$)`),
  );
  return { context, other, invitee };
}

test("with mail the admin sees no link after inviting; the mailed link creates the account and lands in the workspace", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const { workspaceId } = await owner(page, locale);
  const { context, other, invitee } = await acceptMailedInvitation(
    page,
    browser,
    locale,
    workspaceId,
  );
  try {
    const me = await other.request.get("/v1/me");
    const body = (await me.json()) as {
      memberships: { workspaceId: string; role: string }[];
    };
    expect(body.memberships).toEqual([
      expect.objectContaining({ workspaceId, role: "editor" }),
    ]);
  } finally {
    await context.close();
  }
  await page.reload();
  // A member now: the role control named after the person, which an open
  // invitation does not have.
  await expect(
    page.getByRole("combobox", {
      name: teamText(locale).roleOf.replace("{name}", invitee.name),
      exact: true,
    }),
  ).toBeVisible();
});

test("the invited account is confirmed: GET /v1/me says emailConfirmed true and no confirmation mail arrived", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const { workspaceId } = await owner(page, locale);
  const { context, other, invitee } = await acceptMailedInvitation(
    page,
    browser,
    locale,
    workspaceId,
  );
  try {
    const me = (await (await other.request.get("/v1/me")).json()) as {
      user: { emailConfirmed: boolean };
    };
    expect(me.user.emailConfirmed).toBe(true);
    // Only the invitation: holding its link proved the mailbox. A
    // confirmation mail would be sent while the sign-up answers, before
    // the page moved on; a second look a moment later finds none either.
    expect(await mailCount(invitee.email)).toBe(1);
    await other.waitForTimeout(1_000);
    expect(await mailCount(invitee.email)).toBe(1);
  } finally {
    await context.close();
  }
});

test("a context without the client-address header still signs in", async ({
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const account = newAccount(locale);
  const context = await newContext(browser, locale, { clientAddress: false });
  try {
    const page = await context.newPage();
    await createAccount(page, locale, account);
    await signInThroughPage(page, locale, account);
    const me = (await (await page.request.get("/v1/me")).json()) as {
      user: { email: string; emailConfirmed: boolean };
    };
    expect(me.user.email).toBe(account.email);
    // This stack sends mail: the new account is not confirmed yet.
    expect(me.user.emailConfirmed).toBe(false);
  } finally {
    await context.close();
  }
});
