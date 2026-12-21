import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { inviteMember, teamText } from "./support/team.ts";

// The invitation (stage 4 of milestone 18, spec "Testing"): written
// against the pages before their rebuild, kept green through it. This
// stack sends no mail, so the Team page shows the link once; the emailed
// invitation is the `mail` project's (Task 7).

/** An owner with a workspace, signed in on `page`. */
async function owner(page: Page, locale: Locale) {
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: "Invite journey",
  });
  await signInThroughPage(page, locale, account);
  return { account, workspaceId: workspaceId! };
}

/** A second browser context in the project's language. */
async function secondContext(browser: Browser, locale: Locale) {
  return browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
    baseURL: ORIGIN,
  });
}

test("the link is shown once", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = teamText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale).email;
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee,
    role: "editor",
  });
  expect(link).toMatch(new RegExp(`^${ORIGIN}/invite/[^/?#]+$`));
  // Only in the page's state: not in the URL, and gone after a reload,
  // while the invitation itself is listed.
  expect(page.url()).not.toContain(new URL(link!).pathname);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await expect(page.getByText(invitee)).toBeVisible();
  await expect(page.getByLabel(t.inviteLink, { exact: true })).toHaveCount(0);
  await expect(page.getByText(new URL(link!).pathname)).toHaveCount(0);
});

test("a second context creates the account and lands in the workspace with the role", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = { ...newAccount(locale), name: `Invited ${locale}` };
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "editor",
  });

  const context = await secondContext(browser, locale);
  try {
    const other = await context.newPage();
    await other.goto(link!);
    const submit = other.getByRole("button", { name: t.invite.createAndJoin });
    await hydrated(submit);
    // The invited address is given, not typed.
    await expect(
      other.getByLabel(t.authFields.email, { exact: true }),
    ).toHaveValue(invitee.email);
    await other
      .getByLabel(t.authFields.name, { exact: true })
      .fill(invitee.name);
    await other
      .getByLabel(t.authFields.password, { exact: true })
      .fill(invitee.password);
    await submit.click();
    await expect(other).toHaveURL(
      new RegExp(`/workspaces/${workspaceId}(\\/|\\?|$)`),
    );
    // With the role it was invited with.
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

  // The first context sees the member.
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await expect(page.getByText(invitee.email)).toBeVisible();
  await expect(page.getByText(invitee.name)).toBeVisible();
});

test("the used link says so", async ({ page, browser }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale);
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });
  // Accepted by the invitee in their own browser.
  const context = await secondContext(browser, locale);
  try {
    const other = await context.newPage();
    const token = decodeURIComponent(new URL(link!).pathname.split("/").pop()!);
    const signUp = await other.request.post("/api/auth/sign-up/email", {
      headers: {
        origin: ORIGIN,
        "x-netrics-invitation-token": token,
      },
      data: invitee,
    });
    expect(signUp.status(), await signUp.text()).toBe(200);
    const accepted = await other.request.post(
      `/v1/invitations/${encodeURIComponent(token)}/accept`,
      { headers: { origin: ORIGIN } },
    );
    expect(accepted.status(), await accepted.text()).toBe(200);
  } finally {
    await context.close();
  }

  // Opened again, signed out: it says it was used, and offers nothing.
  await page.context().clearCookies();
  await page.goto(link!);
  await expect(page.getByText(t.invite.accepted)).toBeVisible();
  await expect(
    page.getByRole("button", { name: t.invite.createAndJoin }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.invite.accept })).toHaveCount(
    0,
  );
});

test("a signed-in other account is told to sign out", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const { account, workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale).email;
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee,
    role: "viewer",
  });
  // The owner (another address) opens the link.
  await page.goto(link!);
  await expect(
    page.getByText(
      t.invite.wrongAccount
        .replace("{signedIn}", account.email)
        .replace("{invited}", invitee),
    ),
  ).toBeVisible();
  const signOut = page.getByRole("button", { name: t.invite.signOut });
  await expect(signOut).toBeVisible();
  await expect(page.getByRole("button", { name: t.invite.accept })).toHaveCount(
    0,
  );
  // Signing out there leaves the invitation open for its address.
  await hydrated(signOut);
  const signedOut = page.waitForResponse((response) =>
    response.url().includes("/api/auth/sign-out"),
  );
  await signOut.click();
  expect((await signedOut).ok()).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: t.invite.createAndJoin }),
  ).toBeVisible();
});

test("a revoked link says so", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = authText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale).email;
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee,
    role: "viewer",
  });
  // Revoked by the owner (the Team page's own steps are team-journey's).
  const { invitations } = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/invitations`)
  ).json()) as { invitations: { id: string; email: string }[] };
  const invitation = invitations.find((i) => i.email === invitee)!;
  const revoked = await page.request.delete(
    `/v1/workspaces/${workspaceId}/invitations/${invitation.id}`,
    { headers: { origin: ORIGIN } },
  );
  expect(revoked.status()).toBe(204);

  await page.context().clearCookies();
  await page.goto(link!);
  await expect(page.getByText(t.invite.revoked)).toBeVisible();
  await expect(
    page.getByRole("button", { name: t.invite.createAndJoin }),
  ).toHaveCount(0);
});
