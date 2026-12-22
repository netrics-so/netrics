import { expect, type Page } from "@playwright/test";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../../apps/web/src/messages/settings/en.ts";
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
 * The invite form's and the open invitations' strings in `locale`
 * (`settings.members`, until Task 21 rebuilds them).
 */
export function teamText(locale: Locale) {
  return (locale === "de" ? settingsDe : settingsEn).members;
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

/**
 * Invites `email` as `role` on the workspace's Team page and answers the
 * link the page shows once, or null when the invitation was mailed.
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
  const t = teamText(locale);
  await gotoReady(page, `/workspaces/${input.workspaceId}/team`);
  const submit = page.getByRole("button", { name: t.invite, exact: true });
  await hydrated(submit);
  await page.getByLabel(t.inviteEmail, { exact: true }).fill(input.email);
  await page
    .getByLabel(t.role, { exact: true })
    .selectOption({ value: input.role });
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response
        .url()
        .endsWith(`/v1/workspaces/${input.workspaceId}/invitations`),
  );
  await submit.click();
  expect((await created).status()).toBe(200);
  const link = page.getByLabel(t.inviteLink, { exact: true });
  const sent = page.getByText(t.sent.replace("{email}", input.email));
  await expect(link.or(sent)).toBeVisible();
  if (await sent.isVisible()) return { link: null };
  return { link: await link.inputValue() };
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
