import { expect, type Page } from "@playwright/test";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { workspaceDe } from "../../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { gotoReady } from "./ready.ts";

/**
 * The one place a journey works the Team page as a person does (stage 4
 * of milestone 18): invite, remove, and read which actions it offers. The
 * journeys call these, so the page's rebuild (Tasks 20 and 21) changes
 * this file and not them.
 */

/**
 * The invite flyout's strings in `locale` (`workspace.team.inviteFlyout`),
 * with the link's label under the name the invitation journeys read
 * (`inviteLink`) and the table's Revoke.
 */
export function teamText(locale: Locale) {
  const words = teamWords(locale);
  return {
    ...words.inviteFlyout,
    inviteLink: words.inviteFlyout.linkLabel,
    revoke: words.invitations.revoke,
  };
}

/** The Team page's own strings in `locale` (`workspace.team`). */
export function teamWords(locale: Locale) {
  return (locale === "de" ? workspaceDe : workspaceEn).workspace.team;
}

/** `{name}` in a catalog string, filled. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The members table. */
export function membersTable(page: Page, locale: Locale) {
  return page.getByRole("table", {
    name: teamWords(locale).tableLabel,
    exact: true,
  });
}

/** A member's row link (it opens the member flyout), by their name. */
export function memberLink(page: Page, locale: Locale, name: string) {
  return membersTable(page, locale).getByRole("link", {
    name: new RegExp(`^${escape(name)}\\b`),
  });
}

/**
 * The members table once the page has arrived (not loading.tsx's
 * skeleton, which has the same name and no rows) and is hydrated.
 */
export async function membersReady(page: Page, locale: Locale) {
  const table = membersTable(page, locale);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  const first = table.getByRole("link").first();
  await expect(first).toBeVisible();
  await hydrated(first);
  return table;
}

/** A member's row of the members table, by their name. */
export function memberRow(page: Page, locale: Locale, name: string) {
  return membersTable(page, locale)
    .getByRole("row")
    .filter({
      has: page.getByRole("link", {
        name: new RegExp(`^${escape(name)}\\b`),
      }),
    });
}

/** A member's row menu button ("Actions for {name}"). */
export function memberMenuButton(page: Page, locale: Locale, name: string) {
  return page.getByRole("button", {
    name: fill(teamWords(locale).menuLabel, { name }),
    exact: true,
  });
}

/** Opens a member's row menu; the menu. */
export async function openMemberMenu(page: Page, locale: Locale, name: string) {
  const button = memberMenuButton(page, locale, name);
  await hydrated(button);
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  return menu;
}

/** The invite flyout (`?invite=1`), by its title. */
export function inviteFlyout(page: Page, locale: Locale) {
  return page.getByRole("dialog", {
    name: teamWords(locale).invite,
    exact: true,
  });
}

/** The invitation link the flyout shows once (its CodeBlock's region). */
export function shownLink(page: Page, locale: Locale) {
  return page.getByRole("region", {
    name: teamWords(locale).inviteFlyout.linkLabel,
    exact: true,
  });
}

/**
 * Opens the invite flyout on the workspace's Team page from the header's
 * "Invite member"; the flyout, its Email field focused and hydrated.
 */
export async function openInviteFlyout(
  page: Page,
  locale: Locale,
  workspaceId: string,
) {
  const words = teamWords(locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await membersReady(page, locale);
  const invite = page.getByRole("link", { name: words.invite, exact: true });
  await hydrated(invite.first());
  await invite.first().click();
  const flyout = inviteFlyout(page, locale);
  await expect(flyout).toBeVisible();
  const email = flyout.getByLabel(words.inviteFlyout.email, { exact: true });
  await expect(email).toBeFocused();
  await hydrated(email);
  return flyout;
}

/** The open invitations table. */
export function invitationsTable(page: Page, locale: Locale) {
  return page.getByRole("table", {
    name: teamWords(locale).invitations.tableLabel,
    exact: true,
  });
}

/** An open invitation's row, by its address. */
export function invitationRow(page: Page, locale: Locale, email: string) {
  return invitationsTable(page, locale)
    .getByRole("row")
    .filter({ hasText: email });
}

/** An open invitation's Revoke ("Revoke the invitation for {email}"). */
export function revokeButton(page: Page, locale: Locale, email: string) {
  return page.getByRole("button", {
    name: fill(teamWords(locale).invitations.revokeLabel, { email }),
    exact: true,
  });
}

/**
 * Invites `email` as `role` from the Team page's invite flyout and
 * answers the link it showed once, or null when the invitation was mailed
 * (the flyout closed with "Invitation sent to …"). A shown link is read
 * from the flyout, which is then closed with Done and "Close without
 * copying" (nothing is on the clipboard), so the page is left as a person
 * leaves it.
 */
export async function inviteMember(
  page: Page,
  locale: Locale,
  input: {
    workspaceId: string;
    email: string;
    role: "admin" | "editor" | "viewer";
  },
): Promise<{ link: string | null }> {
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  const flyout = await openInviteFlyout(page, locale, input.workspaceId);
  await flyout.getByLabel(t.email, { exact: true }).fill(input.email);
  await flyout
    .getByRole("radio", { name: words.roleNames[input.role], exact: true })
    .check();
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response
        .url()
        .endsWith(`/v1/workspaces/${input.workspaceId}/invitations`),
  );
  await flyout.getByRole("button", { name: words.invite, exact: true }).click();
  expect((await created).status()).toBe(200);
  const link = shownLink(page, locale);
  const sent = page.getByText(fill(t.sent, { email: input.email })).first();
  await expect(link.or(sent)).toBeVisible();
  if (await sent.isVisible()) {
    await expect(flyout).toHaveCount(0);
    return { link: null };
  }
  const shown = ((await link.textContent()) ?? "").trim();
  await flyout.getByRole("button", { name: t.done, exact: true }).click();
  await page
    .getByRole("alertdialog", { name: t.uncopiedTitle })
    .getByRole("button", { name: t.uncopiedConfirm, exact: true })
    .click();
  await expect(flyout).toHaveCount(0);
  return { link: shown };
}

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

/**
 * Removes the member `email` (shown as `name`) on the workspace's Team
 * page, from the row menu's "Remove from workspace". The page must ask
 * first: the question is opened, answered with Cancel once, opened again
 * and confirmed. Answers what happened on the way, for the journey to
 * assert: the question's text (null when none was asked), the remove
 * requests sent before it was answered, and whether the member was still
 * listed after Cancel.
 */
export async function removeMember(
  page: Page,
  locale: Locale,
  input: { workspaceId: string; name: string; email: string },
): Promise<{
  question: string | null;
  sentBeforeAnswer: number;
  keptOnCancel: boolean;
}> {
  const words = teamWords(locale);
  await gotoReady(page, `/workspaces/${input.workspaceId}/team`);
  let removes = 0;
  page.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      request.url().includes(`/v1/workspaces/${input.workspaceId}/members/`)
    )
      removes += 1;
  });
  const askToRemove = async () => {
    const menu = await openMemberMenu(page, locale, input.name);
    await menu
      .getByRole("menuitem", { name: words.remove, exact: true })
      .click();
  };
  await askToRemove();
  const question = page.getByRole("alertdialog");
  // Waits for the question (isVisible would check once, at once).
  const asked = await question
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!asked) {
    // Not asked: whatever the click did is the answer.
    return { question: null, sentBeforeAnswer: removes, keptOnCancel: false };
  }
  const text = (await question.textContent())?.trim() ?? "";
  const sentBeforeAnswer = removes;
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  const keptOnCancel =
    removes === 0 && (await page.getByText(input.email).count()) > 0;

  await askToRemove();
  const removed = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().includes(`/v1/workspaces/${input.workspaceId}/members/`),
  );
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: words.questions.removeConfirm, exact: true })
    .click();
  expect((await removed).status()).toBe(204);
  return { question: text, sentBeforeAnswer, keptOnCancel };
}

/**
 * What the workspace's Team page offers the signed-in person on other
 * members' rows and in the header: whether it may invite, and the enabled
 * items of each other member's row menu ("Change role: Dana Müller").
 * The own row is left out (it offers "Leave workspace" to every role).
 */
export async function teamActions(
  page: Page,
  locale: Locale,
  input: { workspaceId: string; ownName: string },
): Promise<{ invite: boolean; memberActions: string[] }> {
  const words = teamWords(locale);
  await gotoReady(page, `/workspaces/${input.workspaceId}/team`);
  const table = await membersReady(page, locale);
  // Invite member: a link for a role that may invite, else a button
  // disabled with the reason.
  const inviteLink = page
    .getByRole("link", { name: words.invite, exact: true })
    .first();
  const invite = (await inviteLink.count()) > 0;
  const memberActions: string[] = [];
  for (const row of await table.getByRole("row").all()) {
    const text = (await row.textContent()) ?? "";
    if (!text || text.includes(input.ownName)) continue;
    const button = row.getByRole("button", {
      name: new RegExp(`^${escape(words.menuLabel.split("{name}")[0]!)}`),
    });
    if ((await button.count()) === 0) continue;
    const name = ((await button.getAttribute("aria-label")) ?? "").slice(
      words.menuLabel.split("{name}")[0]!.length,
    );
    await hydrated(button);
    await button.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    for (const item of await menu.getByRole("menuitem").all())
      if ((await item.getAttribute("aria-disabled")) !== "true")
        memberActions.push(`${(await item.textContent())?.trim()}: ${name}`);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
  return { invite, memberActions };
}
