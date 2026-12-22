import { expect, type Page } from "@playwright/test";

import { authText, termsBox, type Account } from "./entry.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { ORIGIN } from "./origin.ts";

/**
 * The invitee's half of an invitation (stage 4 of milestone 18, Task 15,
 * spec "Invitation"): the page a link opens, worked as a person does. The
 * admin's half (inviting on the Team page) is `inviteMember` in team.ts.
 */

/** The invitation page's strings in `locale` (`auth.invite`). */
export function invitationText(locale: Locale) {
  return authText(locale).invite;
}

/** The token of an invitation link (its last path segment, decoded). */
export function invitationToken(link: string): string {
  return decodeURIComponent(new URL(link, ORIGIN).pathname.split("/").pop()!);
}

/**
 * Opens `link` and waits until the page answers: the block's one primary
 * button (whichever block the session decides) or the state's link is
 * hydrated.
 */
export async function openInvitation(page: Page, link: string): Promise<void> {
  await page.goto(link);
  const control = page
    .getByTestId("entry-frame")
    .locator('button[type="submit"], [data-testid="invite-closed"] a')
    .first();
  if (await control.count()) await hydrated(control);
  else await expect(page.getByTestId("invite-not-found")).toBeVisible();
}

/**
 * The signed-out block's form, filled for `account` (the address is the
 * invitation's own and is only checked), with the terms box ticked where
 * there is one; submitted unless `submit` is false. Waits for nothing
 * after the click.
 */
export async function createAccountAndJoin(
  page: Page,
  locale: Locale,
  account: Pick<Account, "name" | "email" | "password">,
  options: { submit?: boolean; tick?: boolean } = {},
): Promise<void> {
  const t = authText(locale);
  const submit = page.getByRole("button", {
    name: t.invite.createAndJoin,
    exact: true,
  });
  await hydrated(submit);
  await expect(
    page.getByLabel(t.authFields.email, { exact: true }),
  ).toHaveValue(account.email.toLowerCase());
  await page.getByLabel(t.authFields.name, { exact: true }).fill(account.name);
  await page
    .getByLabel(t.authFields.password, { exact: true })
    .fill(account.password);
  const terms = termsBox(page, locale);
  if ((options.tick ?? true) && (await terms.count())) await terms.check();
  if (options.submit ?? true) await submit.click();
}

/** Waits for the workspace's Overview, where an accepted invitation lands. */
export async function expectInWorkspace(
  page: Page,
  workspaceId: string,
): Promise<void> {
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
}
