import { expect, type Page } from "@playwright/test";

import { settingsDe } from "../../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../../apps/web/src/messages/settings/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { gotoReady } from "./ready.ts";

/**
 * The one place a journey invites someone through the Team page, as an
 * owner or admin does (stage 4 of milestone 18): the journeys that invite
 * call this, so the page's rebuild changes this helper and not them.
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
