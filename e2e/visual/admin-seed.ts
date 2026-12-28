import { createHash } from "node:crypto";

import { expect, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";

import type { Locale } from "../support/labels.ts";
import { confirmInDatabase } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { TERMS_HEADERS } from "../support/stack.ts";
import type { AreaSeed } from "./area-page.ts";

/**
 * The seeded workspace of the Admin area's and the entry pages' visual
 * states (stage 4, admin.visual.spec.ts): the same names and addresses in
 * every run of a test, so a page shows the same picture without masking
 * an address.
 *
 * Addresses are `<first name>.<seedTag>@example.org` (dana.3fa9c1d2@…):
 * the tag comes from the engine and the test's own title (seedTag), so
 * parallel variant tests never meet, and a second run of the same test on
 * the same database meets only its own earlier run, whose accounts the
 * seed first retires (renames out of the way). Names are fixed and not
 * unique ("Dana Müller", "Mobile apps", "Acme").
 *
 * What it seeds, each part only when asked (`options`):
 *
 * - `account`: the account signs up through the API with the terms
 *   accepted (TERMS_HEADERS: the `admin` suite's stack names terms and
 *   sends mail, e2e/support/stack.ts). "confirmed" (default) then marks its
 *   address confirmed straight in the database (confirmInDatabase) before
 *   it creates the workspace, as the gate asks; "unconfirmed" leaves it as
 *   sign-up left it and is a signed-in account without a workspace;
 *   "none" seeds nobody and signs nobody in (a signed-out entry page),
 *   with workspaceId "".
 * - `workspace` (default true): "Acme", made by the signed-in account
 *   (with the demo data when `demo`). false: an account without one.
 * - `role` (default "owner"): "viewer" signs the viewer's address in and
 *   makes the owner's address the workspace's owner (a users row).
 * - `members`: the other three roles as rows (`users` and `memberships`,
 *   through owner-db.ts, as e2e/support/viewer.ts does): no invitation, so
 *   the seed is the same whether the stack sends mail or not. Every
 *   membership's `created_at` (Joined) is set to a fixed number of days
 *   before the clock (JOINED_DAYS), the signed-in account's too.
 * - `invitations`: one open invitation for the `invited` address (editor),
 *   made through the API route and never accepted (on a stack with mail
 *   it is mailed to the sink, and nobody reads it); invited by the owner,
 *   also in a viewer seed. Made two days before the clock and expiring
 *   five days after it (INVITATION_DAYS), so "Expires" reads "in 5
 *   days" in every run; its delivery is "manual" (the link was shown
 *   once), whether the stack sends mail or not, so the page shows the
 *   same chip on every stack.
 * - `projects`: two active projects and one archived, each created a
 *   fixed number of days before the clock (PROJECT_DAYS), so "Created"
 *   reads the same in every run.
 * - `salt`: a second seed inside one test.
 */

export type AdminSeedOptions = {
  locale?: Locale;
  role?: "owner" | "viewer";
  members?: boolean;
  invitations?: boolean;
  projects?: boolean;
  /** The workspace is made with demo data. */
  demo?: boolean;
  /**
   * "unconfirmed": a signed-in account without a workspace; "none": no
   * account at all (signed-out states).
   */
  account?: "confirmed" | "unconfirmed" | "none";
  /** false: a signed-in account without a workspace (default true). */
  workspace?: boolean;
  /** A second seed inside one test. */
  salt?: string;
  /**
   * The signed-in account's address is a long one (LONG_OWNER_LOCAL): how
   * an address that has to wrap looks on a phone, in German.
   */
  longAddress?: boolean;
};

type Role = "owner" | "admin" | "editor" | "viewer";
type Person = Role | "invited";

export type AdminWorkspace = AreaSeed & {
  /** The signed-in account's address ("" for account "none" too: see addresses). */
  email: string;
  /** User ids (users.id, as `?member=` takes them); null without `members`. */
  members: {
    owner: string;
    admin: string;
    editor: string;
    viewer: string;
  } | null;
  invitations: { open: string } | null;
  projects: { active: [string, string]; archived: string } | null;
  addresses: Record<Person, string>;
  names: Record<string, string>;
};

/** The password of every account the seed signs up. */
export const ADMIN_SEED_PASSWORD = "admin-seed-password";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How many days before the clock each person joined. */
const JOINED_DAYS: Record<Role, number> = {
  owner: 30,
  admin: 21,
  editor: 9,
  viewer: 2,
};

/** The invitation: made this many days before the clock, expiring after. */
const INVITATION_DAYS = { created: 2, expires: 5 } as const;

/** How many days before the clock each project was created. */
const PROJECT_DAYS = { apps: 60, web: 14, archived: 120 } as const;

/** The people of the seed: a first name for the address, a display name. */
const PEOPLE: Record<Person, { local: string; name: string }> = {
  owner: { local: "robin", name: "Robin Schmidt" },
  admin: { local: "kim", name: "Kim Becker" },
  editor: { local: "dana", name: "Dana Müller" },
  viewer: { local: "lee", name: "Lee Wagner" },
  invited: { local: "jo", name: "Jo Fischer" },
};

/** The seed's names in `locale`; nothing else in the seed differs by it. */
export function adminNames(locale: Locale = "en") {
  const de = locale === "de";
  return {
    workspace: "Acme",
    projectApps: de ? "Mobile Apps" : "Mobile apps",
    projectWeb: "Website",
    projectArchived: de ? "Alte Marke" : "Old brand",
    owner: PEOPLE.owner.name,
    admin: PEOPLE.admin.name,
    editor: PEOPLE.editor.name,
    viewer: PEOPLE.viewer.name,
    invited: PEOPLE.invited.name,
  };
}

/**
 * The first 8 hex digits of sha256(project name + the test's title path +
 * salt): unique per test and engine, the same in every run.
 */
export function seedTag(testInfo: TestInfo, salt = ""): string {
  return createHash("sha256")
    .update(
      JSON.stringify([testInfo.project.name, ...testInfo.titlePath, salt]),
    )
    .digest("hex")
    .slice(0, 8);
}

/**
 * The local part of the owner's long address (`longAddress`): an invented
 * double first name and double surname, as long German addresses are.
 */
export const LONG_OWNER_LOCAL = "alexandra-katharina.schneider-hohenzollern";

/** The seed's addresses for `tag`; the owner's a long one with `longAddress`. */
export function adminAddresses(
  tag: string,
  options: { longAddress?: boolean } = {},
): Record<Person, string> {
  const entries = Object.entries(PEOPLE).map(([person, { local }]) => {
    const name =
      person === "owner" && options.longAddress ? LONG_OWNER_LOCAL : local;
    return [person, `${name}.${tag}@example.org`] as const;
  });
  return Object.fromEntries(entries) as Record<Person, string>;
}

const acceptLanguage = (locale: Locale) =>
  locale === "de" ? "de-DE,de;q=0.9" : "en-US,en;q=0.9";

async function send<T>(
  page: Page,
  method: "POST" | "PATCH",
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    ...(data === undefined ? {} : { data }),
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(
    true,
  );
  return (await response.json()) as T;
}

export async function seedAdminWorkspace(
  page: Page,
  testInfo: TestInfo,
  options: AdminSeedOptions = {},
): Promise<AdminWorkspace> {
  const locale = options.locale ?? "en";
  const account = options.account ?? "confirmed";
  const role = options.role ?? "owner";
  const withWorkspace = (options.workspace ?? true) && account === "confirmed";
  // Resolved first: a run without its own database fails before anything.
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  const addresses = adminAddresses(seedTag(testInfo, options.salt), {
    longAddress: options.longAddress ?? false,
  });
  const names = adminNames(locale);
  // A whole minute, so "5 minutes ago" never rounds differently.
  const clock = new Date(Math.floor(Date.now() / MINUTE) * MINUTE);
  const signedIn: Role = role === "viewer" ? "viewer" : "owner";
  const seeded: AdminWorkspace = {
    workspaceId: "",
    clock,
    email: account === "none" ? "" : addresses[signedIn],
    members: null,
    invitations: null,
    projects: null,
    addresses,
    names,
  };
  try {
    // What an earlier run on this database left under these addresses.
    const all = Object.values(addresses);
    await sql`
      update auth."user" set email = 'retired-' || gen_random_uuid() || '@example.org'
      where email in ${sql(all)}`;
    await sql`
      update users set email = 'retired-' || gen_random_uuid() || '@example.org'
      where email in ${sql(all)}`;
    if (account === "none") return seeded;

    const headers = {
      origin: ORIGIN,
      "accept-language": acceptLanguage(locale),
    };
    const signUp = await page.request.post("/api/auth/sign-up/email", {
      headers: { ...headers, ...TERMS_HEADERS },
      data: {
        name: PEOPLE[signedIn].name,
        email: addresses[signedIn],
        password: ADMIN_SEED_PASSWORD,
      },
    });
    expect(signUp.status(), await signUp.text()).toBe(200);
    if (account === "confirmed") await confirmInDatabase(addresses[signedIn]);
    if (!withWorkspace) return seeded;

    const created = await page.request.post("/v1/workspaces", {
      headers,
      data: { name: names.workspace, withDemo: options.demo ?? false },
    });
    expect(created.status(), await created.text()).toBe(200);
    const workspaceId = (
      (await created.json()) as { workspace: { id: string } }
    ).workspace.id;
    seeded.workspaceId = workspaceId;
    const ws = `/v1/workspaces/${workspaceId}`;

    if (options.projects) {
      const project = async (name: string) =>
        (
          await send<{ project: { id: string } }>(
            page,
            "POST",
            `${ws}/projects`,
            {
              name,
            },
          )
        ).project.id;
      const apps = await project(names.projectApps);
      const web = await project(names.projectWeb);
      const archived = await project(names.projectArchived);
      await send(page, "POST", `${ws}/projects/${archived}/archive`);
      seeded.projects = { active: [apps, web], archived };
      // Created: at a fixed time before the clock (the database stamps
      // the real time, after it).
      for (const [id, days] of [
        [apps, PROJECT_DAYS.apps],
        [web, PROJECT_DAYS.web],
        [archived, PROJECT_DAYS.archived],
      ] as const)
        await sql`
          update projects
          set created_at = ${new Date(clock.getTime() - days * DAY)}
          where id = ${id}`;
    }

    if (options.invitations) {
      const { invitation } = await send<{ invitation: { id: string } }>(
        page,
        "POST",
        `${ws}/invitations`,
        { email: addresses.invited, role: "editor" },
      );
      seeded.invitations = { open: invitation.id };
    }

    // Rows straight in the database: the other people of the workspace.
    const [self] = await sql<{ id: string }[]>`
      select id from users where email = ${addresses[signedIn]}`;
    const insert = async (person: Role, memberRole: Role) => {
      const [user] = await sql<{ id: string }[]>`
        insert into users (email, display_name)
        values (${addresses[person]}, ${PEOPLE[person].name})
        returning id`;
      await sql`
        insert into memberships (workspace_id, user_id, role)
        values (${workspaceId}, ${user!.id}, ${memberRole})`;
      return user!.id;
    };
    let owner = self!.id;
    if (role === "viewer") {
      owner = await insert("owner", "owner");
      await sql`
        update memberships set role = 'viewer'
        where workspace_id = ${workspaceId} and user_id = ${self!.id}`;
    }
    if (options.members) {
      const admin = await insert("admin", "admin");
      const editor = await insert("editor", "editor");
      const viewer =
        role === "viewer" ? self!.id : await insert("viewer", "viewer");
      seeded.members = { owner, admin, editor, viewer };
    }
    // Joined: every membership at a fixed time before the clock (the
    // database stamps the real time, after it), so "Joined" reads the
    // same in every run.
    const people: [string, Role][] = [
      [owner, "owner"],
      ...(seeded.members
        ? ([
            [seeded.members.admin, "admin"],
            [seeded.members.editor, "editor"],
            [seeded.members.viewer, "viewer"],
          ] as [string, Role][])
        : []),
    ];
    if (role === "viewer" && !seeded.members) people.push([self!.id, "viewer"]);
    for (const [userId, person] of people)
      await sql`
        update memberships
        set created_at = ${new Date(clock.getTime() - JOINED_DAYS[person] * DAY)}
        where workspace_id = ${workspaceId} and user_id = ${userId}`;
    // The invitation is the owner's, as it would be: in a viewer seed the
    // signed-in account made it before it was made a viewer.
    if (role === "viewer" && seeded.invitations)
      await sql`
        update invitations set invited_by_user_id = ${owner}
        where id = ${seeded.invitations.open}`;
    // Its times and delivery fixed (the server stamps the real time and
    // the stack's way of delivery).
    if (seeded.invitations)
      await sql`
        update invitations
        set created_at = ${new Date(clock.getTime() - INVITATION_DAYS.created * DAY)},
            expires_at = ${new Date(clock.getTime() + INVITATION_DAYS.expires * DAY)},
            delivery = 'manual'
        where id = ${seeded.invitations.open}`;
    return seeded;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
