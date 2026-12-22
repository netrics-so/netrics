import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import {
  authText,
  createAccount,
  newAccount,
  signInThroughPage,
  type Account,
} from "./support/entry.ts";
import {
  expectNothingCut,
  expectNotInHistory,
} from "./support/entry-checks.ts";
import { hydrated } from "./support/hydrated.ts";
import {
  createAccountAndJoin,
  expectInWorkspace,
  invitationText,
  invitationToken,
  openInvitation,
} from "./support/invitation.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { inviteMember, teamText } from "./support/team.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The invitation (stage 4 of milestone 18, Task 15, spec "Invitation"):
// written against the pages before their rebuild (Task 1), now on the
// rebuilt page. This stack sends no mail, so the Team page shows the
// link once; the emailed invitation is the `mail` project's (Task 7).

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

/** Runs `body` in a second context, closed afterwards. */
async function inSecondContext<T>(
  browser: Browser,
  locale: Locale,
  body: (page: Page, context: BrowserContext) => Promise<T>,
): Promise<T> {
  const context = await secondContext(browser, locale);
  try {
    return await body(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

/** The signed-in account's memberships. */
async function memberships(page: Page) {
  const me = await page.request.get("/v1/me");
  return (
    (await me.json()) as {
      memberships: { workspaceId: string; role: string }[];
    }
  ).memberships;
}

/** `{name}` placeholders filled. */
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);

/**
 * The sign-up (in `locale`, the account's language) and accept, through
 * the API, as the invitee's browser.
 */
async function acceptThroughApi(
  page: Page,
  locale: Locale,
  link: string,
  account: Account,
) {
  const token = invitationToken(link);
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    headers: {
      origin: ORIGIN,
      "accept-language": locale === "de" ? "de-DE,de;q=0.9" : "en-US,en;q=0.9",
      "x-netrics-invitation-token": token,
    },
    data: account,
  });
  expect(signUp.status(), await signUp.text()).toBe(200);
  const accepted = await page.request.post(
    `/v1/invitations/${encodeURIComponent(token)}/accept`,
    { headers: { origin: ORIGIN } },
  );
  expect(accepted.status(), await accepted.text()).toBe(200);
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

test("an admin invites; a second context creates the account and lands in the workspace with the role, and its history no longer holds the link", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
  const { workspaceId } = await owner(page, locale);
  // The owner makes an admin (through the link, as the admin's own
  // browser accepts it), and the admin invites.
  const admin = { ...newAccount(locale), name: `Admin ${locale}` };
  const { link: adminLink } = await inviteMember(page, locale, {
    workspaceId,
    email: admin.email,
    role: "admin",
  });
  const invitee = { ...newAccount(locale), name: `Invited ${locale}` };
  await inSecondContext(browser, locale, async (adminPage) => {
    await acceptThroughApi(adminPage, locale, adminLink!, admin);
    expect(await memberships(adminPage)).toEqual([
      expect.objectContaining({ workspaceId, role: "admin" }),
    ]);
    const { link } = await inviteMember(adminPage, locale, {
      workspaceId,
      email: invitee.email,
      role: "editor",
    });
    const token = invitationToken(link!);

    await inSecondContext(browser, locale, async (other) => {
      await openInvitation(other, link!);
      const block = other.getByTestId("entry-block");
      await expect(
        block.getByRole("heading", {
          level: 1,
          name: fill(t.title, { workspace: "Invite journey" }),
        }),
      ).toBeVisible();
      await expect(block).toContainText(
        fill(t.invitedAs, {
          role: roleName(locale, "editor"),
          email: invitee.email,
        }),
      );
      await createAccountAndJoin(other, locale, invitee);
      await expectInWorkspace(other, workspaceId);
      // With the role it was invited with.
      expect(await memberships(other)).toEqual([
        expect.objectContaining({ workspaceId, role: "editor" }),
      ]);
      // The link's entry was replaced: neither this entry nor Back
      // leads to it.
      await expectNotInHistory(other, token.slice(0, 24));
      await other.goBack();
      expect(other.url()).not.toContain("/invite/");
    });
  });

  // The owner sees the member.
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await expect(page.getByText(invitee.email)).toBeVisible();
  await expect(page.getByText(invitee.name)).toBeVisible();
});

/** The role's name as the page writes it (common.roles). */
function roleName(locale: Locale, role: "admin" | "editor" | "viewer") {
  return (locale === "de" ? commonDe : commonEn).common.roles[role];
}

test("an existing account signs in from the invitation, comes back to it and accepts", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale);
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });
  await inSecondContext(browser, locale, async (other) => {
    await createAccount(other, locale, invitee);
    await openInvitation(other, link!);
    const signIn = other
      .getByTestId("entry-block")
      .getByRole("link", { name: t.signIn, exact: true });
    await hydrated(signIn);
    // The sign-in link's next is the invitation's own path, as today.
    expect(await signIn.getAttribute("href")).toBe(
      `/login?next=${encodeURIComponent(new URL(link!).pathname)}`,
    );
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
    // Back on the invitation, signed in as its address.
    await expect(other).toHaveURL(link!);
    const accept = other.getByRole("button", { name: t.accept, exact: true });
    await hydrated(accept);
    await expect(
      other.getByRole("link", { name: t.notNow, exact: true }),
    ).toHaveAttribute("href", "/");
    await accept.click();
    await expectInWorkspace(other, workspaceId);
    expect(await memberships(other)).toEqual([
      expect.objectContaining({ workspaceId, role: "viewer" }),
    ]);
    // The sign-in's entry was replaced by the invitation's, and the
    // invitation's by the workspace's.
    await expectNotInHistory(other, invitationToken(link!).slice(0, 24));
  });
});

test("the used link says so", async ({ page, browser }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale);
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });
  // Accepted by the invitee in their own browser.
  await inSecondContext(browser, locale, (other) =>
    acceptThroughApi(other, locale, link!, invitee),
  );

  // Opened again, signed out: it says it was used, and offers nothing
  // but signing in.
  await page.context().clearCookies();
  await openInvitation(page, link!);
  const closed = page.getByTestId("invite-closed");
  await expect(
    closed.getByRole("heading", { level: 1, name: "Invite journey" }),
  ).toBeVisible();
  await expect(closed).toContainText(t.accepted);
  await expect(closed).not.toContainText(invitee.email);
  await expect(
    closed.getByRole("link", { name: t.signIn, exact: true }),
  ).toHaveAttribute("href", "/login");
  await expect(page.locator("form")).toHaveCount(0);
});

test("a signed-in other account signs out in place and goes on with the account form", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
  const { account, workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale);
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });
  // The owner (another address) opens the link.
  await openInvitation(page, link!);
  const warning = page.getByTestId("invite-other-account");
  await expect(warning).toContainText(
    fill(t.signedInAs, { signedIn: account.email }),
  );
  await expect(warning).toContainText(
    fill(t.invitationFor, { invited: invitee.email }),
  );
  await expect(page.getByRole("button", { name: t.accept })).toHaveCount(0);
  const signOut = page.getByRole("button", {
    name: t.signOutAndContinue,
    exact: true,
  });
  await hydrated(signOut);
  const signedOut = page.waitForResponse((response) =>
    response.url().includes("/api/auth/sign-out"),
  );
  await signOut.click();
  expect((await signedOut).ok()).toBe(true);
  // The next step is here, without a reload: the account form for the
  // invited address, its Name field focused, the button ready.
  await expect(page).toHaveURL(link!);
  const name = page.getByLabel(authText(locale).authFields.name, {
    exact: true,
  });
  await expect(name).toBeFocused();
  await expect(
    page.getByRole("button", { name: t.createAndJoin, exact: true }),
  ).toBeEnabled();
  await expect(page.getByTestId("entry-account")).toHaveCount(0);
  expect((await page.request.get("/v1/me")).status()).toBe(401);
  // And it works from there.
  await createAccountAndJoin(page, locale, {
    ...invitee,
    name: `Invited ${locale}`,
  });
  await expectInWorkspace(page, workspaceId);
});

test("a revoked link says so", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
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
  await openInvitation(page, link!);
  await expect(page.getByTestId("invite-closed")).toContainText(t.revoked);
  await expect(page.getByRole("button", { name: t.createAndJoin })).toHaveCount(
    0,
  );
});

test("a made-up, a cut-off and a malformed link show the same page, which names nobody", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = invitationText(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale).email;
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee,
    role: "viewer",
  });
  await page.context().clearCookies();
  const texts: string[] = [];
  for (const path of [
    "/invite/made-up-token",
    link!.slice(0, -6),
    // Not a token's characters (a malformed escape, `/invite/%E0%A4%A`,
    // is answered by Next.js's router with a plain 500 before any page).
    "/invite/%25%00%3Cb%3E",
  ]) {
    await openInvitation(page, path);
    const state = page.getByTestId("invite-not-found");
    await expect(
      state.getByRole("heading", { level: 1, name: t.notFoundTitle }),
    ).toBeVisible();
    texts.push(await state.innerText());
  }
  expect(new Set(texts).size).toBe(1);
  expect(texts[0]).not.toContain("@");
  expect(texts[0]).not.toContain("Invite journey");
});

// The states without a baseline (plan "Global Constraints"): signed in as
// the invited address, signed in as someone else, used, and not found,
// each checked by axe in the light and the dark theme, and at 320 px with
// no sideways scrolling and no cut text. In German, the entry pages'
// longest words; once, in the `de` project.
test("axe: accept, another account, used and not found, light and dark, at 320 px", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "de", "checked once, in German");
  test.setTimeout(120_000);
  const locale: Locale = "de";
  const t = invitationText(locale);
  const block = '[data-testid="entry-frame"]';
  const { workspaceId } = await owner(page, locale);
  // Ordinary-length addresses with a hyphen and dots, as people have.
  const id = newAccount(locale).email.slice(10, 18);
  const invitee = {
    ...newAccount(locale),
    email: `anna-lena.${id}@beispiel-firma.example`,
  };
  const { link } = await inviteMember(page, locale, {
    workspaceId,
    email: invitee.email,
    role: "viewer",
  });

  /** `show` brings the state up; then axe, 320 px, in both themes. */
  const check = async (target: Page, show: () => Promise<void>) => {
    await target.emulateMedia({ reducedMotion: "reduce" });
    for (const theme of ["light", "dark"] as const) {
      await target
        .context()
        .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
      await target.setViewportSize({ width: 1280, height: 800 });
      await show();
      await expect(target.locator("html")).toHaveAttribute("data-theme", theme);
      await expectNoA11yViolations(target, [], [block]);
      await target.setViewportSize({ width: 320, height: 700 });
      await expectNoHorizontalOverflow(target);
      await expectNothingCut(target, block);
    }
  };

  // Signed in as someone else (the owner).
  await check(page, async () => {
    await openInvitation(page, link!);
    await expect(page.getByTestId("invite-other-account")).toBeVisible();
  });

  await inSecondContext(browser, locale, async (other) => {
    await createAccount(other, locale, invitee);
    await signInThroughPage(other, locale, invitee);
    // Signed in as the invited address.
    await check(other, async () => {
      await openInvitation(other, link!);
      await expect(
        other.getByRole("button", { name: t.accept, exact: true }),
      ).toBeVisible();
    });
    await other.getByRole("button", { name: t.accept, exact: true }).click();
    await expectInWorkspace(other, workspaceId);
    // Used.
    await check(other, async () => {
      await openInvitation(other, link!);
      await expect(other.getByTestId("invite-closed")).toBeVisible();
    });
  });
  // Not found, signed out.
  await page.context().clearCookies();
  await check(page, async () => {
    await openInvitation(page, "/invite/made-up-token");
  });
});
