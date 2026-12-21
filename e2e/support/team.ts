import { expect, type Page } from "@playwright/test";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../../apps/web/src/messages/settings/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { gotoReady } from "./ready.ts";

/**
 * The one place a journey works the Team page as a person does (stage 4
 * of milestone 18): invite, remove, and read which actions it offers. The
 * journeys call these, so the page's rebuild (Tasks 20 and 21) changes
 * this file and not them.
 */

/** The Team page's strings in `locale` (today `settings.members`). */
export function teamText(locale: Locale) {
  return (locale === "de" ? settingsDe : settingsEn).members;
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
 * Today's remove control of the member `email`: the "Remove" button in
 * the member's row (the innermost element holding both).
 */
function removeControl(page: Page, locale: Locale, email: string) {
  const remove = page.getByRole("button", {
    name: teamText(locale).remove,
    exact: true,
  });
  return page
    .locator("div")
    .filter({ hasText: email })
    .filter({ has: remove })
    .last()
    .getByRole("button", { name: teamText(locale).remove, exact: true });
}

/**
 * Removes the member `email` (shown as `name`) on the workspace's Team
 * page. The page must ask first: the question is opened, answered with
 * Cancel once, opened again and confirmed. Answers what happened on the
 * way, for the journey to assert: the question's text (null when none was
 * asked), the remove requests sent before it was answered, and whether
 * the member was still listed after Cancel.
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
  await gotoReady(page, `/workspaces/${input.workspaceId}/team`);
  let removes = 0;
  page.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      request.url().includes(`/v1/workspaces/${input.workspaceId}/members/`)
    )
      removes += 1;
  });
  const control = removeControl(page, locale, input.email);
  await hydrated(control);
  await control.click();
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

  await control.click();
  const removed = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().includes(`/v1/workspaces/${input.workspaceId}/members/`),
  );
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common(locale).remove, exact: true })
    .click();
  expect((await removed).status()).toBe(204);
  return { question: text, sentBeforeAnswer, keptOnCancel };
}

/**
 * What the workspace's Team page offers the signed-in person on other
 * members' rows and in the header: whether it may invite, and the
 * accessible names of the enabled controls that change or remove a
 * member. The own row is left out (the rebuilt page offers "Leave
 * workspace" there to every role).
 */
export async function teamActions(
  page: Page,
  locale: Locale,
  input: { workspaceId: string; ownName: string },
): Promise<{ invite: boolean; memberActions: string[] }> {
  const t = teamText(locale);
  await gotoReady(page, `/workspaces/${input.workspaceId}/team`);
  await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
  const invite = page.getByRole("button", { name: t.invite, exact: true });
  const enabled = async (locator: ReturnType<Page["getByRole"]>) => {
    const names: string[] = [];
    for (const control of await locator.all())
      if (await control.isEnabled())
        names.push(
          (await control.getAttribute("aria-label")) ??
            (await control.textContent())?.trim() ??
            "",
        );
    return names;
  };
  const roleSelects = await enabled(
    page.getByRole("combobox", { name: t.roleOf.split("{name}")[0] }),
  );
  const removes: string[] = [];
  for (const control of await page
    .getByRole("button", { name: t.remove, exact: true })
    .all()) {
    // Today's row is the button's nearest enclosing div.
    const row =
      (await control.locator("xpath=ancestor::div[1]").textContent()) ?? "";
    if ((await control.isEnabled()) && !row.includes(input.ownName))
      removes.push(`${t.remove}: ${row.trim()}`);
  }
  return {
    invite: (await invite.count()) > 0 && (await invite.isEnabled()),
    memberActions: [
      ...roleSelects.filter(
        (name) => name !== t.roleOf.replace("{name}", input.ownName),
      ),
      ...removes,
    ],
  };
}
