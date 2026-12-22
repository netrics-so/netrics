import type { Browser, Page } from "@playwright/test";

import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
} from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import {
  createAccountAndJoin,
  expectInWorkspace,
  invitationText,
  openInvitation,
} from "../support/invitation.ts";
import type { Locale } from "../support/labels.ts";
import { confirmInDatabase, mailCount, waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { inviteMember, memberLink, teamText } from "../support/team.ts";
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
  await openInvitation(other, mail.link);
  const signedUp = other.waitForResponse((response) =>
    response.url().includes("/api/auth/sign-up/email"),
  );
  // This stack names terms: the invitation's form ticks the same box.
  await createAccountAndJoin(other, locale, invitee);
  // The sign-up's answer: the library awaits the confirmation mail's
  // send (if any) before it answers (no background task handler is set,
  // apps/server/src/auth), so a confirmation mail would be in the sink
  // by now.
  const signUp = await signedUp;
  await expectInWorkspace(other, workspaceId);
  return { context, other, invitee, signUp };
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
  // A member now: a row of the members table, which an open invitation
  // does not have.
  await expect(memberLink(page, locale, invitee.name)).toBeVisible();
});

test("the invited account is confirmed: GET /v1/me says emailConfirmed true and no confirmation mail arrived", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const { workspaceId } = await owner(page, locale);
  const { context, other, invitee, signUp } = await acceptMailedInvitation(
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
    // confirmation mail is sent before the sign-up answers (awaited, see
    // acceptMailedInvitation), so after that answer it would be here.
    expect(signUp.status()).toBe(200);
    expect(await mailCount(invitee.email)).toBe(1);
  } finally {
    await context.close();
  }
});

test('the mailed link creates an account that never sees the confirm step: / is "Name your workspace" or the workspace, and no confirmation mail arrived', async ({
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
    await other.goto("/");
    // A member of one workspace: `/` is that workspace, never the step.
    await expect(other).toHaveURL(
      new RegExp(`/workspaces/${workspaceId}(\\/|\\?|$)`),
    );
    await expect(
      other.getByRole("heading", {
        level: 1,
        name: authText(locale).confirmAddress.title,
      }),
    ).toHaveCount(0);
    // A second workspace may be made at once: the gate is not shut.
    const created = await other.request.post("/v1/workspaces", {
      headers: { origin: ORIGIN },
      data: { name: "Second" },
    });
    expect(created.status(), await created.text()).toBe(200);
    expect(await mailCount(invitee.email)).toBe(1);
  } finally {
    await context.close();
  }
});

test("an unconfirmed account signs in from the mailed link, accepts, and is confirmed by it", async ({
  page,
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = invitationText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale);
  const context = await newContext(browser, locale);
  try {
    const other = await context.newPage();
    // An account of its own, never confirmed (its sign-up's mail unread).
    await createAccount(other, locale, invitee);
    await inviteMember(page, locale, {
      workspaceId,
      email: invitee.email,
      role: "viewer",
    });
    const mail = await waitForMail(invitee.email, {
      subject: mailSubject(locale, "invitation"),
    });
    await openInvitation(other, mail.link);
    const signIn = other
      .getByTestId("entry-block")
      .getByRole("link", { name: t.signIn, exact: true });
    await hydrated(signIn);
    await signIn.click();
    await expect(other).toHaveURL(/\/login\?next=/);
    const auth = authText(locale);
    const submit = other.getByRole("button", { name: auth.login.submit });
    await hydrated(submit);
    await other
      .getByLabel(auth.authFields.email, { exact: true })
      .fill(invitee.email);
    await other
      .getByLabel(auth.authFields.password, { exact: true })
      .fill(invitee.password);
    await submit.click();
    await expect(other).toHaveURL(mail.link);
    const accept = other.getByRole("button", { name: t.accept, exact: true });
    await hydrated(accept);
    const before = (await (await other.request.get("/v1/me")).json()) as {
      user: { emailConfirmed: boolean };
    };
    expect(before.user.emailConfirmed).toBe(false);
    await accept.click();
    await expectInWorkspace(other, workspaceId);
    const after = (await (await other.request.get("/v1/me")).json()) as {
      user: { emailConfirmed: boolean };
    };
    expect(after.user.emailConfirmed).toBe(true);
    await other.goto("/");
    await expect(
      other.getByRole("heading", {
        level: 1,
        name: authText(locale).confirmAddress.title,
      }),
    ).toHaveCount(0);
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
