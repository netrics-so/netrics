import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { ownerUrl } from "./support/owner-db.ts";
import { gotoReady } from "./support/ready.ts";
import {
  inviteMember,
  removeMember,
  teamActions,
  teamText,
} from "./support/team.ts";
import { becomeRole } from "./support/viewer.ts";

// The Team page (stage 4 of milestone 18, spec "Testing", "Team"). Two
// cases run on today's page through the helpers of e2e/support/team.ts
// (removing a member, which asks first; what a viewer is offered), so
// Tasks 20 and 21 rebuild the page with them running and change only the
// helpers. The rest ask for what today's page cannot do (a question before
// a role change or a revoke, leaving, the member and invite flyouts as URL
// state), so each is written now as `test.fixme` with the task that turns
// it on in its title (Tasks 20 and 21); Task 24 fails on any left. The
// words the rebuilt page says come from the spec's "Team" section until
// the task names their catalog keys (SPEC below); each task replaces them
// with its catalog.

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

/**
 * The spec's words for the rebuilt Team page, until Tasks 20 and 21 name
 * their catalog keys. The spec gives German for the first question only;
 * the rest are the spec's English until then.
 */
const SPEC_EN = {
  makeAdmin: (name: string) => `Make ${name} an admin?`,
  makeAdminButton: "Make admin",
  makeOwner: (name: string) => `Make ${name} an owner?`,
  makeOwnerButton: "Make owner",
  remove: (name: string, workspace: string) =>
    `Remove ${name} from ${workspace}?`,
  removeButton: "Remove member",
  leave: (workspace: string) => `Leave ${workspace}?`,
  leaveButton: "Leave workspace",
  onlyOwner: "You are the only owner. Make someone else an owner first.",
  revoke: (email: string) => `Revoke the invitation for ${email}?`,
  revokeButton: "Revoke invitation",
  actionsFor: (name: string) => `Actions for ${name}`,
  changeRole: "Change role",
  inviteMember: "Invite member",
};
const SPEC: Record<Locale, typeof SPEC_EN> = {
  en: SPEC_EN,
  de: { ...SPEC_EN, makeAdmin: (name) => `${name} zum Admin machen?` },
};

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

/** Opens a member's row menu on the Team page. */
async function rowMenu(page: Page, locale: Locale, name: string) {
  await page
    .getByRole("button", { name: SPEC[locale].actionsFor(name) })
    .click();
  return page.getByRole("menu");
}

test.fixme("(Task 20) change a role with the question; Cancel changes nothing", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const before = await roles(page, workspaceId);

  // Editor to admin: the flyout, the role, the question; Cancel first.
  const menu = await rowMenu(page, locale, people.editor.name);
  await menu.getByRole("menuitem", { name: words.changeRole }).click();
  const flyout = page.getByRole("dialog", { name: people.editor.name });
  await flyout
    .getByRole("radio", { name: new RegExp(common(locale).roles.admin) })
    .check();
  await flyout.getByRole("button", { name: words.changeRole }).click();
  let question = page.getByRole("alertdialog", {
    name: words.makeAdmin(people.editor.name),
  });
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  expect(await roles(page, workspaceId)).toEqual(before);

  // Again, confirmed.
  await flyout.getByRole("button", { name: words.changeRole }).click();
  question = page.getByRole("alertdialog", {
    name: words.makeAdmin(people.editor.name),
  });
  await question.getByRole("button", { name: words.makeAdminButton }).click();
  await expect
    .poll(async () => (await roles(page, workspaceId))[people.editor.id])
    .toBe("admin");
});

test.fixme("(Task 20) grant owner", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const { workspaceId, people } = await team(page, locale);
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/team?member=${people.viewer.id}`,
  );
  const flyout = page.getByRole("dialog", { name: people.viewer.name });
  await flyout
    .getByRole("radio", { name: new RegExp(common(locale).roles.owner) })
    .check();
  await flyout.getByRole("button", { name: words.changeRole }).click();
  const question = page.getByRole("alertdialog", {
    name: words.makeOwner(people.viewer.name),
  });
  // A destructive question: the focus starts on Cancel.
  await expect(
    question.getByRole("button", { name: common(locale).cancel, exact: true }),
  ).toBeFocused();
  await question.getByRole("button", { name: words.makeOwnerButton }).click();
  await expect
    .poll(async () => (await roles(page, workspaceId))[people.viewer.id])
    .toBe("owner");
});

test.fixme("(Task 20) the only owner cannot leave", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const { account, workspaceId } = await team(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const menu = await rowMenu(page, locale, account.name);
  const leave = menu.getByRole("menuitem", { name: words.leaveButton });
  await expect(leave).toBeDisabled();
  await expect(page.getByText(words.onlyOwner)).toBeVisible();
});

test.fixme("(Task 20) an editor leaves and lands on /", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const words = SPEC[locale];
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: WORKSPACE,
  });
  await signInThroughPage(page, locale, account);
  await becomeRole(workspaceId!, "editor");
  await gotoReady(page, `/workspaces/${workspaceId}/team`);

  const menu = await rowMenu(page, locale, account.name);
  await menu.getByRole("menuitem", { name: words.leaveButton }).click();
  const question = page.getByRole("alertdialog", {
    name: words.leave(WORKSPACE),
  });
  // A full load of `/` follows, and nothing of the workspace is read after.
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(`/workspaces/${workspaceId}`))
      reads.push(request.url());
  });
  await question.getByRole("button", { name: words.leaveButton }).click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  expect(reads.filter((url) => !url.includes("/members/"))).toEqual([]);
  const me = await page.request.get("/v1/me");
  expect(((await me.json()) as { memberships: unknown[] }).memberships).toEqual(
    [],
  );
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

test.fixme("(Task 20) ?member= on reload and Back with unsaved input", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId, people } = await team(page, locale);
  const url = `/workspaces/${workspaceId}/team?member=${people.editor.id}`;
  await gotoReady(page, url);
  const flyout = page.getByRole("dialog", { name: people.editor.name });
  await expect(flyout).toBeVisible();
  // A reload opens it again.
  await page.reload();
  await expect(
    page.getByRole("dialog", { name: people.editor.name }),
  ).toBeVisible();
  // Unsaved input: Back asks first; staying keeps the choice.
  await page
    .getByRole("dialog", { name: people.editor.name })
    .getByRole("radio", { name: new RegExp(common(locale).roles.viewer) })
    .check();
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}${url}`);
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
