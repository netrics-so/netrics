import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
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
  invitationRow,
  invitationsTable,
  inviteFlyout,
  memberLink,
  memberMenuButton,
  memberRow,
  membersReady,
  openMemberMenu,
  removeMember,
  openInviteFlyout,
  revokeButton,
  shownLink,
  teamActions,
  teamWords,
} from "./support/team.ts";
import { becomeRole } from "./support/viewer.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The Team page (stage 4 of milestone 18, spec "Testing", "Team"). The
// members part is Task 20's (its words are `workspace.team`, the role
// sentences `common.roleSentences`); the invitations part and the invite
// flyout are Task 21's (`workspace.team.invitations`, `.inviteFlyout`).
// This stack sends no mail, so an invitation's link is shown once; the
// mailed one is e2e/mail's. Every case works the page as a person does,
// through e2e/support/team.ts where another journey needs the same steps.

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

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
  // The page rises in as it opens: the boxes are measured on what stands
  // (they were read at different moments of the rise, 0.4 px apart).
  await page.emulateMedia({ reducedMotion: "reduce" });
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

/** Invites `email` as `role` through the API (the setup of a case). */
async function invite(
  page: Page,
  workspaceId: string,
  email: string,
  role: "owner" | "admin" | "editor" | "viewer" = "viewer",
) {
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/invitations`,
    { headers: { origin: ORIGIN }, data: { email, role } },
  );
  expect(response.status(), await response.text()).toBe(200);
}

test("Revoke asks; Cancel keeps the row; confirming revokes it and the focus lands on the next row", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale).invitations;
  const { workspaceId } = await team(page, locale);
  // The row after the revoked one is read from the table, not assumed.
  const first = `ada.${newAccount(locale).email}`;
  const second = `bo.${newAccount(locale).email}`;
  await invite(page, workspaceId, first);
  await invite(page, workspaceId, second);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await membersReady(page, locale);
  const rows = invitationsTable(page, locale).getByRole("row");
  await expect(rows).toHaveCount(3);
  const order = [
    (await rows.nth(1).textContent()) ?? "",
    (await rows.nth(2).textContent()) ?? "",
  ];
  const [revoked, kept] = order[0]!.includes(first)
    ? [first, second]
    : [second, first];
  let deletes = 0;
  page.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      request.url().includes(`/v1/workspaces/${workspaceId}/invitations/`)
    )
      deletes += 1;
  });

  const button = revokeButton(page, locale, revoked);
  await hydrated(button);
  await button.click();
  const question = page.getByRole("alertdialog", {
    name: fill(words.questions.revokeTitle, { email: revoked }),
  });
  await expect(question).toContainText(words.questions.revokeText);
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  await expect(invitationRow(page, locale, revoked)).toBeVisible();
  expect(deletes).toBe(0);

  await button.click();
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().includes(`/v1/workspaces/${workspaceId}/invitations/`),
  );
  await page
    .getByRole("alertdialog", {
      name: fill(words.questions.revokeTitle, { email: revoked }),
    })
    .getByRole("button", { name: words.questions.revokeConfirm, exact: true })
    .click();
  expect((await answered).status()).toBe(204);
  await expect(page.getByText(words.done.revoked).first()).toBeVisible();
  await expect(invitationRow(page, locale, revoked)).toHaveCount(0);
  await expect(revokeButton(page, locale, kept)).toBeFocused();
  const { invitations } = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/invitations`)
  ).json()) as { invitations: { email: string }[] };
  expect(invitations.map((i) => i.email)).toEqual([kept]);
  expect(deletes).toBe(1);
});

test("?invite=1 on reload opens the flyout; Back with a typed address asks", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId } = await team(page, locale);
  // Opened from the list: Back from it is a step of this page.
  const flyout = await openInviteFlyout(page, locale, workspaceId);
  const url = `${ORIGIN}/workspaces/${workspaceId}/team?invite=1`;
  await expect(page).toHaveURL(url);
  await page.reload();
  await expect(inviteFlyout(page, locale)).toBeVisible();
  const email = flyout.getByLabel(words.inviteFlyout.email, { exact: true });
  await expect(email).toBeFocused();
  await hydrated(email);
  await email.fill(newAccount(locale).email);
  await page.goBack();
  // The leave question; Stay keeps the flyout and what was typed.
  const leave = page.getByRole("alertdialog");
  await expect(leave).toContainText(common(locale).leaveUnsaved);
  await expect(page).toHaveURL(url);
  await leave
    .getByRole("button", { name: common(locale).stay, exact: true })
    .click();
  await expect(inviteFlyout(page, locale)).toBeVisible();
  await expect(email).not.toHaveValue("");
});

test("a viewer who opens ?invite=1 gets no flyout, a notice, and no parameter", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const { workspaceId } = await team(page, locale);
  await becomeRole(workspaceId, "viewer");
  await gotoReady(page, `/workspaces/${workspaceId}/team?invite=1`);
  await membersReady(page, locale);
  await expect(page.getByText(words.inviteReason).first()).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  await expect(inviteFlyout(page, locale)).toHaveCount(0);
  await expect(invitationsTable(page, locale)).toHaveCount(0);
});

test("team#invite-email lands on ?invite=1", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await team(page, locale);
  await page.goto(`/workspaces/${workspaceId}/team#invite-email`);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/team?invite=1`,
  );
  await expect(inviteFlyout(page, locale)).toBeVisible();
});

test('the link is shown once; a reload shows the row with "Link, shown once" and no link anywhere in the page', async ({
  page,
  context,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { workspaceId } = await team(page, locale);
  const invitee = newAccount(locale).email;
  const flyout = await openInviteFlyout(page, locale, workspaceId);
  await flyout.getByLabel(t.email, { exact: true }).fill(invitee);
  await flyout.getByRole("button", { name: words.invite, exact: true }).click();
  const shown = shownLink(page, locale);
  await expect(shown).toBeVisible();
  const link = ((await shown.textContent()) ?? "").trim();
  expect(link).toMatch(new RegExp(`^${ORIGIN}/invite/[^/?#]+$`));
  const token = new URL(link).pathname.split("/").pop()!;
  await expect(flyout).toContainText(fill(t.linkSentence, { email: invitee }));
  // Nowhere but in the flyout's text: not in the URL, the history's
  // state, a storage or an attribute.
  expect(page.url()).not.toContain(token);
  const traces = await page.evaluate(
    (secret) => ({
      state: JSON.stringify(history.state ?? null).includes(secret),
      session: JSON.stringify({ ...sessionStorage }).includes(secret),
      local: JSON.stringify({ ...localStorage }).includes(secret),
      attributes: [...document.querySelectorAll("*")].some((element) =>
        [...element.attributes].some((a) => a.value.includes(secret)),
      ),
    }),
    token,
  );
  expect(traces).toEqual({
    state: false,
    session: false,
    local: false,
    attributes: false,
  });

  // Copy, then Done: no question.
  await flyout.getByRole("button", { name: t.copy, exact: true }).click();
  await expect(
    flyout.getByRole("button", { name: t.copied, exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await flyout.getByRole("button", { name: t.done, exact: true }).click();
  await expect(flyout).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  await expect(page.getByText(token)).toHaveCount(0);

  // Reloaded: the row, with its chip, and the link nowhere.
  await page.reload();
  await membersReady(page, locale);
  const row = invitationRow(page, locale, invitee);
  await expect(row).toContainText(words.invitations.manual);
  expect(await page.content()).not.toContain(token);
  // Opened again: a new form, no link.
  const again = await openInviteFlyout(page, locale, workspaceId);
  await expect(shownLink(page, locale)).toHaveCount(0);
  await expect(again.getByLabel(t.email, { exact: true })).toHaveValue("");
});

test("closing the shown link before Copy asks; Back to the link keeps it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  const { workspaceId, emails } = await team(page, locale);
  const flyout = await openInviteFlyout(page, locale, workspaceId);
  // A member's address first: the field's error.
  const email = flyout.getByLabel(t.email, { exact: true });
  await email.fill(emails.editor);
  await flyout.getByRole("button", { name: words.invite, exact: true }).click();
  await expect(email).toHaveAccessibleDescription(
    fill(t.memberExists, { email: emails.editor }),
  );
  const invitee = newAccount(locale).email;
  await email.fill(invitee);
  await flyout.getByRole("button", { name: words.invite, exact: true }).click();
  await expect(shownLink(page, locale)).toBeVisible();
  await page.keyboard.press("Escape");
  const question = page.getByRole("alertdialog", { name: t.uncopiedTitle });
  await expect(question).toContainText(t.uncopiedText);
  await question
    .getByRole("button", { name: t.uncopiedCancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  await expect(shownLink(page, locale)).toBeVisible();
  await flyout.getByRole("button", { name: t.done, exact: true }).click();
  await page
    .getByRole("alertdialog", { name: t.uncopiedTitle })
    .getByRole("button", { name: t.uncopiedConfirm, exact: true })
    .click();
  await expect(flyout).toHaveCount(0);
  await expect(invitationRow(page, locale, invitee)).toBeVisible();
});

/** Counts the invitation POSTs `page` sends from now on. */
function countInvites(page: Page, workspaceId: string) {
  const sent = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith(`/v1/workspaces/${workspaceId}/invitations`)
    )
      sent.count += 1;
  });
  return sent;
}

test("inviting an address with an open invitation asks; Cancel keeps it; confirming replaces it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  const { workspaceId } = await team(page, locale);
  const invitee = newAccount(locale).email;
  await invite(page, workspaceId, invitee, "editor");
  const before = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/invitations`)
  ).json()) as { invitations: { id: string; email: string }[] };
  const earlier = before.invitations.find((i) => i.email === invitee)!;
  const sent = countInvites(page, workspaceId);

  const flyout = await openInviteFlyout(page, locale, workspaceId);
  await flyout.getByLabel(t.email, { exact: true }).fill(invitee);
  const submit = flyout.getByRole("button", {
    name: words.invite,
    exact: true,
  });
  await submit.click();
  const question = page.getByRole("alertdialog", {
    name: fill(t.replaceTitle, { email: invitee }),
  });
  await expect(question).toContainText(
    fill(t.replaceText, { email: invitee, role: words.roleNames.editor }),
  );
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  await expect(flyout).toBeVisible();
  expect(sent.count).toBe(0);

  await submit.click();
  await page
    .getByRole("alertdialog", {
      name: fill(t.replaceTitle, { email: invitee }),
    })
    .getByRole("button", { name: t.replaceConfirm, exact: true })
    .click();
  await expect(shownLink(page, locale)).toBeVisible();
  expect(sent.count).toBe(1);
  const after = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/invitations`)
  ).json()) as { invitations: { id: string; email: string; role: string }[] };
  const now = after.invitations.filter((i) => i.email === invitee);
  expect(now).toHaveLength(1);
  expect(now[0]!.id).not.toBe(earlier.id);
  expect(now[0]!.role).toBe("viewer");
});

test("an admin cannot replace an owner invitation: the field says why, nothing is sent; a newer one the page did not know is refused by the server", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  const { workspaceId } = await team(page, locale);
  const ownerInvitee = newAccount(locale).email;
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/invitations`,
    {
      headers: { origin: ORIGIN },
      data: { email: ownerInvitee, role: "owner" },
    },
  );
  expect(response.status()).toBe(200);
  await becomeRole(workspaceId, "admin");
  const sent = countInvites(page, workspaceId);

  // The owner invitation's row offers no Revoke to an admin.
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  await membersReady(page, locale);
  await expect(invitationRow(page, locale, ownerInvitee)).toBeVisible();
  await expect(revokeButton(page, locale, ownerInvitee)).toHaveCount(0);
  // Known to the page: refused before sending.
  const flyout = await openInviteFlyout(page, locale, workspaceId);
  const email = flyout.getByLabel(t.email, { exact: true });
  await email.fill(ownerInvitee);
  const submit = flyout.getByRole("button", {
    name: words.invite,
    exact: true,
  });
  await submit.click();
  await expect(email).toHaveAccessibleDescription(
    fill(t.notReplaceable, { email: ownerInvitee }),
  );
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(sent.count).toBe(0);

  // Made elsewhere after the page read its list: the server refuses.
  const later = newAccount(locale).email;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into invitations
        (workspace_id, email, role, token_hash, delivery, expires_at)
      values (${workspaceId}, ${later}, 'owner',
        ${`journey-${later}`}, 'manual', now() + interval '7 days')`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  await email.fill(later);
  const refused = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.url().endsWith(`/v1/workspaces/${workspaceId}/invitations`),
  );
  await submit.click();
  const answer = await refused;
  expect(answer.status()).toBe(403);
  expect(await answer.json()).toEqual({ error: "invitation_not_replaceable" });
  await expect(email).toHaveAccessibleDescription(
    fill(t.notReplaceable, { email: later }),
  );
  // Closed: the list is read again, and shows the newer invitation.
  await flyout
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common(locale).discard, exact: true })
    .click();
  await expect(flyout).toHaveCount(0);
  await expect(invitationRow(page, locale, later)).toBeVisible();
  const { invitations } = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/invitations`)
  ).json()) as { invitations: { email: string; role: string }[] };
  expect(
    invitations.filter((i) => i.email === ownerInvitee || i.email === later),
  ).toEqual([
    expect.objectContaining({ email: later, role: "owner" }),
    expect.objectContaining({ email: ownerInvitee, role: "owner" }),
  ]);
});

// The states without a baseline (plan "Global Constraints"), each checked
// by axe in the light and the dark theme and at 320 px: the invite flyout
// with a field error, its "shown once" state, the empty invitations
// state, the revoke and replace questions (Task 21), and Task 20's role, remove and
// leave questions and the member flyout with a refusal.
test("axe: the invite flyout with an error, the shown link, the empty invitations, and the questions of the Team page, light and dark", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const locale = testInfo.project.name as Locale;
  const words = teamWords(locale);
  const t = words.inviteFlyout;
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: WORKSPACE,
  });
  await signInThroughPage(page, locale, account);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const content = '[data-testid="content"]';
  const dialog = '[role="dialog"], [role="alertdialog"]';
  const check = async (parts: string) => {
    await expectNoA11yViolations(page, [], [parts]);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  const useTheme = async (theme: "light" | "dark") => {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  const closeQuestion = async () => {
    const question = page.getByRole("alertdialog");
    await question
      .getByRole("button", { name: common(locale).cancel, exact: true })
      .click();
    await expect(question).toHaveCount(0);
  };

  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    // One member: the empty invitations state.
    await gotoReady(page, `/workspaces/${workspaceId}/team`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(
      page.getByText(words.invitations.emptyDescription),
    ).toBeVisible();
    await check(content);
  }

  // From here on a second owner (so the own row's Leave asks), and an
  // invitation per theme.
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  const dana = { id: "", name: "Dana Müller" };
  try {
    const [user] = await sql<{ id: string }[]>`
      insert into users (email, display_name)
      values (${newAccount(locale).email}, ${dana.name}) returning id`;
    await sql`
      insert into memberships (workspace_id, user_id, role)
      values (${workspaceId!}, ${user!.id}, 'owner')`;
    dana.id = user!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }

  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    const invitee = newAccount(locale).email;
    await invite(page, workspaceId!, invitee);

    // The invite flyout with the field's error.
    const flyout = await openInviteFlyout(page, locale, workspaceId!);
    await flyout
      .getByRole("button", { name: words.invite, exact: true })
      .click();
    await expect(flyout.getByText(t.emailEmpty)).toBeVisible();
    await check(dialog);
    // The shown link.
    await flyout
      .getByLabel(t.email, { exact: true })
      .fill(newAccount(locale).email);
    await flyout
      .getByRole("button", { name: words.invite, exact: true })
      .click();
    await expect(shownLink(page, locale)).toBeVisible();
    await check(dialog);
    await flyout.getByRole("button", { name: t.done, exact: true }).click();
    // The question before closing it uncopied.
    const uncopied = page.getByRole("alertdialog", { name: t.uncopiedTitle });
    await expect(uncopied).toBeVisible();
    await check(dialog);
    await uncopied
      .getByRole("button", { name: t.uncopiedConfirm, exact: true })
      .click();
    await expect(flyout).toHaveCount(0);
    await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);

    // The revoke question.
    await revokeButton(page, locale, invitee).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await check(dialog);
    await closeQuestion();

    // The replace question (Task 21): the same address invited again,
    // opened over the invite flyout as at "replacing an open invitation".
    const again = await openInviteFlyout(page, locale, workspaceId!);
    await again.getByLabel(t.email, { exact: true }).fill(invitee);
    await again
      .getByRole("button", { name: words.invite, exact: true })
      .click();
    await expect(
      page.getByRole("alertdialog", {
        name: fill(t.replaceTitle, { email: invitee }),
      }),
    ).toBeVisible();
    await check(dialog);
    await closeQuestion();
    // The typed address is unsaved: closing asks, Discard closes.
    await page.keyboard.press("Escape");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: common(locale).discard, exact: true })
      .click();
    await expect(again).toHaveCount(0);

    // Task 20's questions: change role (lower), remove, leave.
    // (Also after the shown link closed: the list is read again only
    // then, and `?member=` still opens the member flyout.)
    const changing = await openChangeRole(page, locale, dana.name);
    await pickAndChange(page, locale, changing, "viewer");
    await expect(
      page.getByRole("dialog", {
        name: fill(words.questions.lowerTitle, {
          name: dana.name,
          role: common(locale).roles.viewer,
        }),
      }),
    ).toBeVisible();
    await check(dialog);
    await page
      .getByRole("dialog", {
        name: fill(words.questions.lowerTitle, {
          name: dana.name,
          role: common(locale).roles.viewer,
        }),
      })
      .getByRole("button", { name: common(locale).cancel, exact: true })
      .click();
    // The member flyout with a refusal (409 last_owner, as the API says
    // it): its Banner.
    await page.route(
      `**/v1/workspaces/${workspaceId}/members/${dana.id}`,
      (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 409, json: { error: "last_owner" } })
          : route.continue(),
    );
    await changing
      .getByRole("button", { name: words.flyout.save, exact: true })
      .click();
    await page
      .getByRole("dialog", {
        name: fill(words.questions.lowerTitle, {
          name: dana.name,
          role: common(locale).roles.viewer,
        }),
      })
      .getByRole("button", {
        name: fill(words.questions.lowerConfirm, {
          role: common(locale).roles.viewer,
        }),
      })
      .click();
    await expect(changing.getByRole("alert")).toContainText(
      words.failed.lastOwner,
    );
    await check(dialog);
    await page.unroute(`**/v1/workspaces/${workspaceId}/members/${dana.id}`);
    await changing
      .getByRole("button", { name: common(locale).cancel, exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: common(locale).discard, exact: true })
      .click();
    await expect(changing).toHaveCount(0);

    const removing = await openMemberMenu(page, locale, dana.name);
    await removing
      .getByRole("menuitem", { name: words.remove, exact: true })
      .click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await check(dialog);
    await closeQuestion();

    // Two owners: the own row's Leave asks.
    const leaving = await openMemberMenu(page, locale, account.name);
    await leaving
      .getByRole("menuitem", { name: words.leave, exact: true })
      .click();
    await expect(
      page.getByRole("alertdialog", {
        name: fill(words.questions.leaveTitle, { workspace: WORKSPACE }),
      }),
    ).toBeVisible();
    await check(dialog);
    await closeQuestion();
  }
});
