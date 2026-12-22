import type { Page } from "@playwright/test";

import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "../support/entry.ts";
import type { Locale } from "../support/labels.ts";
import { confirmInDatabase, waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  fill,
  invitationRow,
  inviteFlyout,
  openInviteFlyout,
  shownLink,
  teamWords,
} from "../support/team.ts";
import { expect, localeOf, mailSubject, test } from "./fixtures.ts";

// The invite flyout with mail (stage 4 of milestone 18, Task 21): the
// server mails the invitation, so the flyout closes with a notice, shows
// no link, and the row has no "Link, shown once" chip. The link-only
// invitation is the default stack's (team-journey).

/** A confirmed owner with a workspace, signed in on `page`. */
async function owner(page: Page, locale: Locale) {
  const account = newAccount(locale);
  await createAccount(page, locale, account);
  await confirmInDatabase(account.email);
  await signInThroughPage(page, locale, account);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Invite flyout" },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { workspace } = (await created.json()) as {
    workspace: { id: string };
  };
  return { workspaceId: workspace.id };
}

test('with mail the flyout closes with "Invitation sent to …", shows no link, and the row has no "Link, shown once" chip', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const words = teamWords(locale);
  const { workspaceId } = await owner(page, locale);
  const invitee = newAccount(locale).email;
  const flyout = await openInviteFlyout(page, locale, workspaceId);
  await flyout
    .getByLabel(words.inviteFlyout.email, { exact: true })
    .fill(invitee);
  await flyout
    .getByRole("radio", { name: words.roleNames.editor, exact: true })
    .check();
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith(`/v1/workspaces/${workspaceId}/invitations`),
  );
  await flyout.getByRole("button", { name: words.invite, exact: true }).click();
  const answer = await created;
  expect(answer.status()).toBe(200);
  expect(
    ((await answer.json()) as { inviteUrl: string | null }).inviteUrl,
  ).toBe(null);
  await expect(
    page.getByText(fill(words.inviteFlyout.sent, { email: invitee })).first(),
  ).toBeVisible();
  await expect(inviteFlyout(page, locale)).toHaveCount(0);
  await expect(shownLink(page, locale)).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  const row = invitationRow(page, locale, invitee);
  await expect(row).toContainText(words.roleNames.editor);
  await expect(row).not.toContainText(words.invitations.manual);

  // The mail holds the link; the page never did.
  const mail = await waitForMail(invitee, {
    subject: mailSubject(locale, "invitation"),
  });
  const token = new URL(mail.link).pathname.split("/").pop()!;
  expect(await page.content()).not.toContain(token);
});
