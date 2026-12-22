import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import {
  fill,
  inviteMember,
  memberLink,
  memberMenuButton,
  memberRow,
  membersReady,
  openMemberMenu,
  removeMember,
  teamActions,
  teamText,
  teamWords,
} from "./support/team.ts";
import { becomeRole } from "./support/viewer.ts";

// The Team page (stage 4 of milestone 18, spec "Testing", "Team"). The
// members part is Task 20's (its words are `workspace.team`, the role
// sentences `common.roleSentences`); the invitations part is still the
// old form until Task 21, whose cases stay `test.fixme` with the task in
// their title (Task 24 fails on any left). Every case works the page as a
// person does, through e2e/support/team.ts where another journey needs
// the same steps.

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

/** The spec's words for the invitations part, until Task 21 names its keys. */
const SPEC_EN = {
  revoke: (email: string) => `Revoke the invitation for ${email}?`,
  revokeButton: "Revoke invitation",
  inviteMember: "Invite member",
};
const SPEC: Record<Locale, typeof SPEC_EN> = { en: SPEC_EN, de: SPEC_EN };

const WORKSPACE = "Team journey";

/**
 * An owner signed in on `page`, with an editor (Dana Müller) and a viewer
 * as rows in the database (as e2e/support/viewer.ts adds people).
 */
async function team(page: Page, locale: Locale) {
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: WORKSPACE,
  });
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  const people: Record<"editor" | "viewer", { id: string; name: string }> = {
    editor: { id: "", name: "Dana Müller" },
    viewer: { id: "", name: "Lee Wagner" },
  };
  const emails: Record<"editor" | "viewer", string> = {
    editor: newAccount(locale).email,
    viewer: newAccount(locale).email,
  };
  try {
    for (const role of ["editor", "viewer"] as const) {
      const [user] = await sql<{ id: string }[]>`
        insert into users (email, display_name)
        values (${emails[role]}, ${people[role].name})
        returning id`;
      await sql`
        insert into memberships (workspace_id, user_id, role)
        values (${workspaceId!}, ${user!.id}, ${role})`;
      people[role].id = user!.id;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  await signInThroughPage(page, locale, account);
  return { account, workspaceId: workspaceId!, people, emails };
}

/** The roles each member holds, read through the API. */
async function roles(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/members`,
  );
  const { members } = (await response.json()) as {
    members: { userId: string; role: string }[];
  };
  return Object.fromEntries(members.map((m) => [m.userId, m.role]));
}

/** Counts the member PATCH (role change) requests `page` sends from now on. */
function countRoleChanges(page: Page, workspaceId: string) {
  const sent = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      request.url().includes(`/v1/workspaces/${workspaceId}/members/`)
    )
      sent.count += 1;
  });
  return sent;
}

/** Whether the text `email` in `row` is cut (wider than its box). */
async function emailCut(row: Locator, email: string) {
  return row
    .getByText(email, { exact: true })
    .first()
    .evaluate((element) => element.scrollWidth > element.clientWidth + 1);
}

/** The member flyout of `name`. */
const memberFlyout = (page: Page, name: string) =>
  page.getByRole("dialog", { name, exact: true });

/** Opens `name`'s flyout from their row menu's "Change role". */
async function openChangeRole(page: Page, locale: Locale, name: string) {
  const menu = await openMemberMenu(page, locale, name);
  await menu
    .getByRole("menuitem", { name: teamWords(locale).changeRole })
    .click();
  const flyout = memberFlyout(page, name);
  await expect(flyout).toBeVisible();
  return flyout;
}

/** Picks `role` in a member flyout and presses "Change role". */
async function pickAndChange(
  page: Page,
  locale: Locale,
  flyout: ReturnType<typeof memberFlyout>,
  role: "owner" | "admin" | "editor" | "viewer",
) {
  const words = teamWords(locale);
  await flyout
    .getByRole("radio", { name: words.roleNames[role], exact: true })
    .check();
  await flyout
    .getByRole("button", { name: words.flyout.save, exact: true })
    .click();
}

test("changing a role asks; Cancel changes nothing and sends no request; confirming updates the row and notifies", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const before = await roles(page, workspaceId);
  const sent = countRoleChanges(page, workspaceId);

  // Editor to admin: the flyout, the role, the question; Cancel first.
  const flyout = await openChangeRole(page, locale, people.editor.name);
  await pickAndChange(page, locale, flyout, "admin");
  const title = fill(words.questions.raiseTitle, {
    name: people.editor.name,
  }).replace(/\{role, select, admin \{([^}]*)\}.*\}/, "$1");
  let question = page.getByRole("dialog", { name: title });
  await expect(question).toContainText(common(locale).roleSentences.admin);
  await expect(question).toContainText(
    fill(words.questions.now, { role: words.roleNames.editor }),
  );
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  expect(sent.count).toBe(0);
  expect(await roles(page, workspaceId)).toEqual(before);
  // The choice stays in the open flyout.
  await expect(flyout).toBeVisible();

  // Again, confirmed.
  await flyout
    .getByRole("button", { name: words.flyout.save, exact: true })
    .click();
  question = page.getByRole("dialog", { name: title });
  const changed = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes(`/members/${people.editor.id}`),
  );
  await question
    .getByRole("button", {
      name: words.questions.raiseConfirm.replace(
        /\{role, select, admin \{([^}]*)\}.*\}/,
        "$1",
      ),
    })
    .click();
  expect((await changed).status()).toBe(200);
  expect(sent.count).toBe(1);
  expect((await roles(page, workspaceId))[people.editor.id]).toBe("admin");
  // The notice, the row, and the flyout closed.
  await expect(
    page
      .getByText(
        locale === "de"
          ? `${people.editor.name} ist jetzt Admin.`
          : `${people.editor.name} is now an admin.`,
      )
      .first(),
  ).toBeVisible();
  await expect(memberFlyout(page, people.editor.name)).toHaveCount(0);
  await expect(memberRow(page, locale, people.editor.name)).toContainText(
    words.roleNames.admin,
  );
});

test("granting owner opens on Cancel and says only an owner can undo it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/team?member=${people.viewer.id}`,
  );
  const flyout = memberFlyout(page, people.viewer.name);
  await expect(flyout).toBeVisible();
  await hydrated(flyout.getByRole("radio").first());
  await pickAndChange(page, locale, flyout, "owner");
  const question = page.getByRole("alertdialog", {
    name: fill(words.questions.ownerTitle, { name: people.viewer.name }),
  });
  // A destructive question: the focus starts on Cancel.
  await expect(
    question.getByRole("button", { name: common(locale).cancel, exact: true }),
  ).toBeFocused();
  await expect(question).toContainText(words.questions.ownerUndo);
  await expect(question).toContainText(common(locale).roleSentences.owner);
  await question
    .getByRole("button", { name: words.questions.ownerConfirm })
    .click();
  await expect
    .poll(async () => (await roles(page, workspaceId))[people.viewer.id])
    .toBe("owner");
});

test("the only owner cannot leave or be removed: Leave is disabled with the reason, there is no Remove on the own row, and a forced PATCH that answers 409 shows the Banner", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { account, workspaceId, people } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const menu = await openMemberMenu(page, locale, account.name);
  // The own row's one item: Leave, disabled with the reason.
  await expect(menu.getByRole("menuitem")).toHaveText([words.leave]);
  const leave = menu.getByRole("menuitem", { name: words.leave, exact: true });
  await expect(leave).toBeDisabled();
  await expect(leave).toHaveAccessibleDescription(words.onlyOwner);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // The server is the last word: a change it answers with 409 last_owner
  // (forced here) is the flyout's Banner, the flyout stays with the choice.
  await page.route(
    `**/v1/workspaces/${workspaceId}/members/${people.editor.id}`,
    (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 409, json: { error: "last_owner" } })
        : route.continue(),
  );
  const flyout = await openChangeRole(page, locale, people.editor.name);
  await pickAndChange(page, locale, flyout, "viewer");
  await page
    .getByRole("dialog", {
      name: fill(words.questions.lowerTitle, {
        name: people.editor.name,
        role: common(locale).roles.viewer,
      }),
    })
    .getByRole("button", {
      name: fill(words.questions.lowerConfirm, {
        role: common(locale).roles.viewer,
      }),
    })
    .click();
  await expect(flyout.getByRole("alert")).toContainText(words.failed.lastOwner);
  await expect(flyout).toBeVisible();
  await expect(
    flyout.getByRole("radio", { name: words.roleNames.viewer, exact: true }),
  ).toBeChecked();
  expect((await roles(page, workspaceId))[people.editor.id]).toBe("editor");
});

test("an editor leaves and lands on / after a full load; no request to the workspace is sent after the answer", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: WORKSPACE,
  });
  await signInThroughPage(page, locale, account);
  await becomeRole(workspaceId!, "editor");
  await gotoReady(page, `/workspaces/${workspaceId}/team`);

  const menu = await openMemberMenu(page, locale, account.name);
  await menu.getByRole("menuitem", { name: words.leave, exact: true }).click();
  const question = page.getByRole("alertdialog", {
    name: fill(words.questions.leaveTitle, { workspace: WORKSPACE }),
  });
  await expect(question).toContainText(words.questions.leaveText);
  // A mark that only this document carries: gone after a full load.
  await page.evaluate(() => {
    (window as { teamJourney?: boolean }).teamJourney = true;
  });
  const reads: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().includes(`/workspaces/${workspaceId}`) &&
      !(
        request.method() === "DELETE" &&
        request.url().includes(`/v1/workspaces/${workspaceId}/members/`)
      )
    )
      reads.push(`${request.method()} ${request.url()}`);
  });
  await question
    .getByRole("button", { name: words.questions.leaveConfirm })
    .click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as { teamJourney?: boolean }).teamJourney ?? false,
      ),
    )
    .toBe(false);
  expect(reads).toEqual([]);
  const me = await page.request.get("/v1/me");
  expect(((await me.json()) as { memberships: unknown[] }).memberships).toEqual(
    [],
  );
});

test("remove asks and names the workspace; the focus lands on the next row", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people, emails } = await team(page, locale);
  // Owner, Dana Müller, Lee Wagner: removing Dana moves the focus to Lee.
  const removed = await removeMember(page, locale, {
    workspaceId,
    name: people.editor.name,
    email: emails.editor,
  });
  expect(removed.question).toContain(
    fill(words.questions.removeTitle, {
      name: people.editor.name,
      workspace: WORKSPACE,
    }),
  );
  expect(removed.question).toContain(emails.editor);
  await expect(memberLink(page, locale, people.editor.name)).toHaveCount(0);
  await expect(memberLink(page, locale, people.viewer.name)).toBeFocused();
  await expect(
    page
      .getByText(fill(words.done.removed, { name: people.editor.name }))
      .first(),
  ).toBeVisible();
});

test("a member removed elsewhere while their flyout is open: Save answers 404, a notice says it changed, the row is gone", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const flyout = await openChangeRole(page, locale, people.editor.name);
  // Someone else removes Dana meanwhile.
  const gone = await page.request.delete(
    `/v1/workspaces/${workspaceId}/members/${people.editor.id}`,
    { headers: { origin: ORIGIN } },
  );
  expect(gone.status()).toBe(204);
  await pickAndChange(page, locale, flyout, "viewer");
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes(`/members/${people.editor.id}`),
  );
  await page
    .getByRole("dialog", {
      name: fill(words.questions.lowerTitle, {
        name: people.editor.name,
        role: common(locale).roles.viewer,
      }),
    })
    .getByRole("button", {
      name: fill(words.questions.lowerConfirm, {
        role: common(locale).roles.viewer,
      }),
    })
    .click();
  expect((await answered).status()).toBe(404);
  await expect(
    page
      .getByText(fill(words.failed.gone, { name: people.editor.name }))
      .first(),
  ).toBeVisible();
  await expect(memberLink(page, locale, people.editor.name)).toHaveCount(0);
  await expect(memberFlyout(page, people.editor.name)).toHaveCount(0);
});

test("a viewer sees no menu but their own Leave", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { account, workspaceId, people } = await team(page, locale);
  await becomeRole(workspaceId, "viewer");
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await membersReady(page, locale);
  for (const name of [people.editor.name, people.viewer.name, "Other owner"])
    await expect(memberMenuButton(page, locale, name)).toHaveCount(0);
  const menu = await openMemberMenu(page, locale, account.name);
  await expect(menu.getByRole("menuitem")).toHaveText([words.leave]);
  await page.keyboard.press("Escape");
  // Invite member: there, disabled with the reason.
  const invite = page
    .getByRole("button", { name: words.invite, exact: true })
    .first();
  await expect(invite).toBeDisabled();
  await expect(invite).toHaveAccessibleDescription(words.inviteReason);
  // A row opens the member read-only.
  await memberLink(page, locale, people.editor.name).click();
  const flyout = memberFlyout(page, people.editor.name);
  await expect(flyout).toBeVisible();
  await expect(flyout.getByRole("radio")).toHaveCount(0);
  await expect(flyout).toContainText(words.flyout.readOnly);
});

test("?member=<unknown id> shows the list, a notice and no parameter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId } = await team(page, locale);
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/team?member=00000000-0000-4000-8000-000000000999`,
  );
  await membersReady(page, locale);
  await expect(page.getByText(words.memberGone).first()).toBeVisible();
  await expect
    .poll(() => new URL(page.url()).searchParams.has("member"))
    .toBe(false);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("?member= on reload opens the flyout; Back with a changed role asks", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people } = await team(page, locale);
  const url = `/workspaces/${workspaceId}/team?member=${people.editor.id}`;
  await gotoReady(page, url);
  await expect(memberFlyout(page, people.editor.name)).toBeVisible();
  // A reload opens it again.
  await page.reload();
  const flyout = memberFlyout(page, people.editor.name);
  await expect(flyout).toBeVisible();
  // Unsaved input: Back asks first; staying keeps the choice.
  const viewer = flyout.getByRole("radio", {
    name: words.roleNames.viewer,
    exact: true,
  });
  await hydrated(viewer);
  await viewer.check();
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}${url}`);
});

test("a double click on the question's button sends one request", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const sent = countRoleChanges(page, workspaceId);
  const flyout = await openChangeRole(page, locale, people.viewer.name);
  await pickAndChange(page, locale, flyout, "editor");
  const changed = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes(`/members/${people.viewer.id}`),
  );
  await page
    .getByRole("dialog", {
      name: fill(
        words.questions.raiseTitle.replace(
          /\{role, select, admin \{[^}]*\} other \{([^}]*)\}\}/,
          "$1",
        ),
        { name: people.viewer.name },
      ),
    })
    .getByRole("button", {
      name: words.questions.raiseConfirm.replace(
        /\{role, select, admin \{[^}]*\} other \{([^}]*)\}\}/,
        "$1",
      ),
    })
    .dblclick();
  expect((await changed).status()).toBe(200);
  // Time for a second request, if one were sent.
  await expect(memberFlyout(page, people.viewer.name)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(sent.count).toBe(1);
  expect((await roles(page, workspaceId))[people.viewer.id]).toBe("editor");
});

test("at 375 px a row reads name and menu, then email and role, and the flyout is a bottom sheet", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { account, workspaceId, people, emails } = await team(page, locale);
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    expect(found).not.toBeNull();
    return found!;
  };
  const row = memberRow(page, locale, people.editor.name);
  const name = await box(
    row.getByText(people.editor.name, { exact: true }).first(),
  );
  const email = await box(
    row.getByText(emails.editor, { exact: true }).first(),
  );
  // The row's line: "Role: Editor".
  const role = await box(
    row
      .getByText(
        new RegExp(`^${words.columns.role}:\\s*${words.roleNames.editor}$`),
      )
      .first(),
  );
  const menu = await box(memberMenuButton(page, locale, people.editor.name));
  // First the name and the menu, side by side; then the email, then the role.
  expect(menu.y).toBeLessThan(name.y + name.height);
  expect(menu.y + menu.height).toBeGreaterThan(name.y);
  expect(email.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
  expect(role.y).toBeGreaterThanOrEqual(email.y + email.height - 1);
  // The email whole: nothing cut (it may wrap at a hyphen or a dot, as
  // these long journey addresses do; the seed's short ones keep a line).
  await expect(row).toContainText(emails.editor);
  expect(await emailCut(row, emails.editor)).toBe(false);

  // The own row: "You" right after the name, the email still on one line.
  const own = memberRow(page, locale, account.name);
  const ownName = await box(
    own.getByText(account.name, { exact: true }).first(),
  );
  const you = await box(own.getByText(words.you, { exact: true }).first());
  const ownEmail = await box(
    own.getByText(account.email, { exact: true }).first(),
  );
  expect(you.x).toBeGreaterThan(ownName.x + ownName.width - 1);
  expect(you.x - (ownName.x + ownName.width)).toBeLessThan(40);
  expect(
    Math.abs(you.y + you.height / 2 - (ownName.y + ownName.height / 2)),
  ).toBeLessThan(6);
  expect(await emailCut(own, account.email)).toBe(false);
  // The chip squeezes nothing: the email has the line's whole width.
  expect(ownEmail.width).toBeGreaterThan(ownName.width);

  await memberLink(page, locale, people.editor.name).click();
  const flyout = memberFlyout(page, people.editor.name);
  await expect(flyout).toBeVisible();
  // The sheet rises from the bottom, full width.
  await expect
    .poll(async () => {
      const sheet = await flyout.boundingBox();
      return sheet
        ? [
            Math.round(sheet.x),
            Math.round(sheet.width),
            Math.round(sheet.y + sheet.height),
          ]
        : null;
    })
    .toEqual([0, 375, 812]);
});

test("remove a member", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId, people, emails } = await team(page, locale);
  const removed = await removeMember(page, locale, {
    workspaceId,
    name: people.viewer.name,
    email: emails.viewer,
  });
  // The page asks first, naming the member; nothing is sent before the
  // answer, and Cancel keeps them.
  expect(removed.question).toContain(people.viewer.name);
  expect(removed.sentBeforeAnswer).toBe(0);
  expect(removed.keptOnCancel).toBe(true);
  // Gone afterwards: from the page and from the workspace.
  await expect(page.getByText(emails.viewer)).toHaveCount(0);
  expect(await roles(page, workspaceId)).not.toHaveProperty(people.viewer.id);
  // The others stay.
  expect(await roles(page, workspaceId)).toHaveProperty(
    people.editor.id,
    "editor",
  );
});

test.fixme("(Task 21) revoke an invitation", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const { workspaceId } = await team(page, locale);
  const invitee = newAccount(locale).email;
  await inviteMember(page, locale, {
    workspaceId,
    email: invitee,
    role: "viewer",
  });
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await page
    .getByRole("row", { name: new RegExp(invitee) })
    .getByRole("button", { name: teamText(locale).revoke })
    .click();
  // Revoking asks; Cancel keeps it.
  const question = page.getByRole("alertdialog", {
    name: words.revoke(invitee),
  });
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(page.getByText(invitee)).toBeVisible();
  await page
    .getByRole("row", { name: new RegExp(invitee) })
    .getByRole("button", { name: teamText(locale).revoke })
    .click();
  await page
    .getByRole("alertdialog", { name: words.revoke(invitee) })
    .getByRole("button", { name: words.revokeButton })
    .click();
  await expect(page.getByText(invitee)).toHaveCount(0);
});

test("a viewer sees no actions", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { account, workspaceId } = await team(page, locale);
  // As the owner the page offers actions (so the empty list below means
  // something).
  const asOwner = await teamActions(page, locale, {
    workspaceId,
    ownName: account.name,
  });
  expect(asOwner.invite).toBe(true);
  expect(asOwner.memberActions.length).toBeGreaterThan(0);

  await becomeRole(workspaceId, "viewer");
  const asViewer = await teamActions(page, locale, {
    workspaceId,
    ownName: account.name,
  });
  expect(asViewer).toEqual({ invite: false, memberActions: [] });
});

test.fixme("(Task 21) ?invite=1 on reload and Back with unsaved input", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const { workspaceId } = await team(page, locale);
  const url = `/workspaces/${workspaceId}/team?invite=1`;
  await gotoReady(page, url);
  const flyout = page.getByRole("dialog", { name: words.inviteMember });
  await expect(flyout).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("dialog", { name: words.inviteMember }),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: words.inviteMember })
    .getByRole("textbox")
    .first()
    .fill(newAccount(locale).email);
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}${url}`);
});
