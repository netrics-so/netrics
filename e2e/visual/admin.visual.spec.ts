import { expect, type BrowserContext, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";
import postgres from "postgres";
import { workspaceDe } from "../../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { ownerUrl } from "../support/owner-db.ts";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { clientRendered } from "../support/client-rendered.ts";
import { hydrated } from "../support/hydrated.ts";
import { teamWords } from "../support/team.ts";

import {
  seedAdminWorkspace,
  seedTag,
  type AdminSeedOptions,
  type AdminWorkspace,
} from "./admin-seed.ts";
import { shellEn } from "../../apps/web/src/messages/shell/en.ts";
import { shellDe } from "../../apps/web/src/messages/shell/de.ts";
import { authText, newWorkspaceText } from "../support/entry.ts";
import { ENTRY_TARGET, checkAdminPage, openAdminPage } from "./admin-page.ts";
import {
  entryVariants,
  forEachPageVariant,
  pageVariants,
  useSize,
  type Variant,
} from "./variants.ts";
import { mailSubject } from "../mail/fixtures.ts";
import { waitForMail } from "../support/mail.ts";
import { ORIGIN } from "../support/origin.ts";
import { settingsDe } from "../../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../../apps/web/src/messages/settings/en.ts";

/**
 * The Admin area's pages, the entry pages and the pages outside the shell
 * (stage 4 of milestone 18), each state on its own seed (admin-seed.ts),
 * opened and snapped through admin-page.ts. Each task of the stage adds
 * its states as its own top-level `test.describe` at the end of this
 * file. Entry states are declared with entryVariants and snapped as the
 * window shows them; every other state with forEachPageVariant or
 * pageVariants.
 */

async function read<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(path);
  expect(response.status(), `${path}: ${await response.text()}`).toBe(200);
  return (await response.json()) as T;
}

/**
 * What a seed left, read back through the API as the signed-in account
 * sees it: ids, tokens and times left out, and the seed's tag in the
 * addresses replaced, so two seeds compare equal.
 */
async function readBack(page: Page, seed: AdminWorkspace, tag: string) {
  const address = (email: string) => email.replace(tag, "<tag>");
  const ws = `/v1/workspaces/${seed.workspaceId}`;
  type Me = {
    user: { email: string; displayName: string; locale: string | null };
    memberships: { workspaceName: string; role: string }[];
  };
  const me = await read<Me>(page, "/v1/me");
  const { members } = await read<{
    members: { email: string; displayName: string; role: string }[];
  }>(page, `${ws}/members`);
  const { invitations } = await read<{
    invitations: {
      email: string;
      role: string;
      delivery: string;
      invitedByName: string | null;
    }[];
  }>(page, `${ws}/invitations`);
  const { projects } = await read<{
    projects: { name: string; archivedAt: string | null }[];
  }>(page, `${ws}/projects`);
  const byEmail = <T extends { email: string }>(items: T[]) =>
    [...items].sort((a, b) => a.email.localeCompare(b.email));
  return {
    me: {
      email: address(me.user.email),
      displayName: me.user.displayName,
      locale: me.user.locale,
      memberships: me.memberships.map((m) => ({
        workspace: m.workspaceName,
        role: m.role,
      })),
    },
    members: byEmail(members).map((m) => ({
      email: address(m.email),
      name: m.displayName,
      role: m.role,
    })),
    invitations: byEmail(invitations).map((i) => ({
      email: address(i.email),
      role: i.role,
      delivery: i.delivery,
      invitedBy: i.invitedByName,
    })),
    projects: projects
      .map((p) => ({ name: p.name, archived: p.archivedAt !== null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const FULL: AdminSeedOptions = {
  members: true,
  invitations: true,
  projects: true,
};

test("the admin seed is the same twice", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  // Each read straight after its seed: the second seed signs another
  // account in on the page.
  const first = await seedAdminWorkspace(page, testInfo, {
    ...FULL,
    salt: "a",
  });
  const firstRead = await readBack(page, first, seedTag(testInfo, "a"));
  const second = await seedAdminWorkspace(page, testInfo, {
    ...FULL,
    salt: "b",
  });
  const secondRead = await readBack(page, second, seedTag(testInfo, "b"));

  expect(second.workspaceId).not.toBe(first.workspaceId);
  expect(second.email).not.toBe(first.email);
  expect(secondRead).toEqual(firstRead);
  // What the states count on, read back, not taken from the seed's ids.
  expect(firstRead.me.email).toBe("robin.<tag>@example.org");
  expect(firstRead.me.memberships).toEqual([
    { workspace: first.names.workspace, role: "owner" },
  ]);
  expect(firstRead.members.map((m) => [m.name, m.role])).toEqual(
    expect.arrayContaining([
      [first.names.owner, "owner"],
      [first.names.admin, "admin"],
      [first.names.editor, "editor"],
      [first.names.viewer, "viewer"],
    ]),
  );
  expect(firstRead.members).toHaveLength(4);
  expect(firstRead.invitations).toEqual([
    {
      email: "jo.<tag>@example.org",
      role: "editor",
      delivery: expect.any(String),
      invitedBy: first.names.owner,
    },
  ]);
  expect(
    firstRead.projects.filter((p) => !p.archived).map((p) => p.name),
  ).toEqual(
    expect.arrayContaining([first.names.projectApps, first.names.projectWeb]),
  );
  expect(firstRead.projects.filter((p) => p.archived)).toEqual([
    { name: first.names.projectArchived, archived: true },
  ]);
  expect(first.members).not.toBeNull();
  expect(first.invitations).not.toBeNull();
  expect(first.projects).not.toBeNull();
});

test("the seed runs again on a database that holds its addresses", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const first = await seedAdminWorkspace(page, testInfo, FULL);
  const firstRead = await readBack(page, first, seedTag(testInfo));
  // The same addresses again: the first seed's accounts are retired, and
  // the second signs up under them.
  const second = await seedAdminWorkspace(page, testInfo, FULL);
  const secondRead = await readBack(page, second, seedTag(testInfo));

  expect(second.addresses).toEqual(first.addresses);
  expect(second.workspaceId).not.toBe(first.workspaceId);
  expect(second.members).not.toEqual(first.members);
  expect(secondRead).toEqual(firstRead);
  const me = await read<{ user: { email: string } }>(page, "/v1/me");
  expect(me.user.email).toBe(first.addresses.owner);
});

/*
 * Task 9: the deployment notice outside the shell. The watcher never says
 * it in a build without a real commit (every build the baselines come
 * from), so the waiting notice is shown on /gallery/outside-shell, a bare
 * page under the root provider. No seed and no account: the gallery takes
 * its theme and language from the query. The bar is the layer: the
 * viewport is snapped with it, and axe checks the bar (the bare page has
 * no content element).
 */
test.describe("deploy-notice", () => {
  forEachPageVariant((v) => {
    test(`deploy-notice ${v.id}`, async ({ page }) => {
      await useSize(page, v);
      await page.goto(
        `/gallery/outside-shell?theme=${v.theme}&locale=${v.locale}`,
      );
      await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
      const waiting = page.getByTestId("deploy-notice-waiting");
      await hydrated(waiting);
      await waiting.click();
      const bar = page.getByTestId("bottom-notice");
      await expect(bar.getByTestId("notice")).toHaveAttribute(
        "data-state",
        "notice",
      );
      // The pointer rests on the button, not on the bar.
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "deploy-notice", v, {
        layer: bar,
        target: bar,
      });
    });
  });
});

/*
 * Task 20: the Team page's members; Task 21 its invitations. `team`: the
 * owner's page on the seed (four members, one open invitation made
 * without mail, so it carries the "Link, shown once" chip). Joined and
 * Expires are fixed by the seed (JOINED_DAYS, INVITATION_DAYS: days
 * before and after the clock), so nothing is masked. `member-flyout`:
 * the editor's flyout, opened by the owner (the layer).
 */
test.describe("team", () => {
  forEachPageVariant((v) => {
    test(`team ${v.id}`, async ({ page, context }) => {
      await openAdminPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/team`,
        { members: true, invitations: true },
      );
      const table = page.getByRole("table", {
        name: teamWords(v.locale).tableLabel,
        exact: true,
      });
      await expect(table.locator("tbody tr")).toHaveCount(4);
      await hydrated(table);
      const invitations = page.getByRole("table", {
        name: teamWords(v.locale).invitations.tableLabel,
        exact: true,
      });
      await expect(invitations.locator("tbody tr")).toHaveCount(1);
      // Joined and Expires in the browser's (the paused) clock.
      await clientRendered(table);
      await clientRendered(invitations);
      await checkAdminPage(page, "team", v);
    });

    test(`member-flyout ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/team?member=${s.members!.editor}`,
        { members: true, invitations: true },
      );
      const layer = page.getByRole("dialog", {
        name: seed.names.editor,
        exact: true,
      });
      await expect(layer).toBeVisible();
      await expect(layer).not.toHaveAttribute("data-starting-style");
      await hydrated(layer.getByRole("radio").first());
      const roles = (v.locale === "de" ? commonDe : commonEn).common;
      await expect(layer).toContainText(roles.roleSentences.owner);
      await clientRendered(page.getByTestId("content"));
      await checkAdminPage(page, "member-flyout", v, { layer });
    });
  });
});

/*
 * Task 16: "Name your workspace" (`/`) and the shell's New workspace
 * flyout.
 *
 * - "name-workspace": a confirmed account without a workspace on `/`,
 *   in the entry frame: the title, the sentence, the name with the focus
 *   (its placeholder shown), the demo box ticked, Create workspace, the
 *   line on what comes next, and the footer's "Signed in as" with the
 *   seed's address (fixed per test title) and Sign out. Snapped as the
 *   window shows it; its checks run in German.
 * - "new-workspace-flyout": Acme's owner on the Dashboards list (a Build
 *   page that no later task of this stage rebuilds), the flyout opened
 *   from the palette's "Create workspace", nothing typed. The flyout is
 *   the layer.
 */
test.describe("name-workspace", () => {
  entryVariants((v) => {
    test(`name-workspace ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/", {
        account: "confirmed",
        workspace: false,
      });
      const form = newWorkspaceText(v.locale);
      const name = page.getByLabel(form.name, { exact: true });
      await hydrated(page.getByRole("button", { name: form.create }));
      await expect(name).toBeFocused();
      await expect(page.getByTestId("entry-account")).toBeVisible();
      await checkAdminPage(page, "name-workspace", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("new-workspace-flyout", () => {
  forEachPageVariant((v) => {
    test(`new-workspace-flyout ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/dashboards`,
      );
      const shell = (v.locale === "de" ? shellDe : shellEn)
        .shell as typeof shellEn.shell;
      const search = page.getByTestId("search-open");
      await hydrated(search);
      await search.click();
      const palette = page.getByTestId("command-palette");
      await palette
        .getByRole("combobox")
        .fill(`>${shell.palette.actions.createWorkspace}`);
      await palette
        .getByRole("option", { name: shell.palette.actions.createWorkspace })
        .click();
      const flyout = page.getByTestId("new-workspace-flyout");
      await expect(flyout).toBeVisible();
      const form = newWorkspaceText(v.locale);
      await expect(flyout.getByLabel(form.name, { exact: true })).toBeFocused();
      await expect(page).toHaveURL(
        new RegExp(`/workspaces/${seed.workspaceId}/dashboards$`),
      );
      await checkAdminPage(page, "new-workspace-flyout", v, {
        layer: flyout,
      });
    });
  });
});

/*
 * Task 11: sign in and create account, signed out (account "none"). The
 * `admin` suite's stack names terms (e2e/support/stack.ts), so the
 * sign-up form carries the box. The fields hold fixed, invented values;
 * the pointer rests outside the form.
 *
 * - sign-in: the empty form.
 * - sign-in-error: a wrong password for an address without an account,
 *   submitted: the one Banner (the same as for a wrong password), focused,
 *   the password emptied and the address kept.
 * - sign-up: the empty form with the box unticked.
 * - sign-up-terms-error: filled in and submitted without the box: the
 *   box's error, the box focused, nothing sent.
 */
const ENTRY_ADDRESS = "dana.entry@example.org";

async function signInForm(page: Page) {
  const form = page.getByTestId("login-form");
  await hydrated(form.locator('button[type="submit"]'));
  return form;
}

test.describe("sign-in", () => {
  entryVariants((v) => {
    test(`sign-in ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/login", {
        account: "none",
      });
      await signInForm(page);
      await checkAdminPage(page, "sign-in", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("sign-in-error", () => {
  entryVariants((v) => {
    test(`sign-in-error ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/login", {
        account: "none",
      });
      const form = await signInForm(page);
      const inputs = form.locator("input");
      await inputs.nth(0).fill(ENTRY_ADDRESS);
      await inputs.nth(1).fill("not-the-password");
      await form.locator('button[type="submit"]').click();
      const alert = page.getByRole("main").getByRole("alert");
      await expect(alert).toBeFocused();
      await expect(inputs.nth(1)).toHaveValue("");
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "sign-in-error", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

async function signUpForm(page: Page) {
  const form = page.getByTestId("signup-form");
  await hydrated(form.locator('button[type="submit"]'));
  await expect(form.getByRole("checkbox")).toHaveAttribute(
    "aria-checked",
    "false",
  );
  return form;
}

test.describe("sign-up", () => {
  entryVariants((v) => {
    test(`sign-up ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/signup", {
        account: "none",
      });
      await signUpForm(page);
      await checkAdminPage(page, "sign-up", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("sign-up-terms-error", () => {
  entryVariants((v) => {
    test(`sign-up-terms-error ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/signup", {
        account: "none",
      });
      const form = await signUpForm(page);
      let sent = false;
      page.on("request", (request) => {
        if (request.url().includes("/api/auth/sign-up")) sent = true;
      });
      const inputs = form.locator('input:not([type="checkbox"])');
      await inputs.nth(0).fill("Dana Müller");
      await inputs.nth(1).fill(ENTRY_ADDRESS);
      await inputs.nth(2).fill("an-invented-password");
      await form.locator('button[type="submit"]').click();
      const box = form.getByRole("checkbox");
      await expect(box).toBeFocused();
      await expect(box).toHaveAttribute("aria-invalid", "true");
      expect(sent).toBe(false);
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "sign-up-terms-error", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * Forgot password and new password (Task 13). The sent state is the same
 * for every address (ENTRY_ADDRESS has no account here); the new-password
 * form is opened from the mailed link, as a person opens it; the invalid
 * state from the API's redirect for a refused link.
 */
test.describe("forgot-sent", () => {
  entryVariants((v) => {
    test(`forgot-sent ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/forgot-password", {
        account: "none",
      });
      const form = page.getByTestId("forgot-password-form");
      const submit = form.locator('button[type="submit"]');
      await hydrated(submit);
      await form.locator('input[name="email"]').fill(ENTRY_ADDRESS);
      await submit.click();
      await expect(page.getByTestId("forgot-password-sent")).toBeVisible();
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "forgot-sent", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("reset-ready", () => {
  entryVariants((v) => {
    test(`reset-ready ${v.id}`, async ({ page, context }) => {
      // An account without a workspace, signed in by the seed: it asks
      // for the link through the API, then signs out, so the page is the
      // signed-out one a person opens from the mail.
      const seed = await openAdminPage(
        page,
        context,
        v,
        () => "/forgot-password",
        { workspace: false },
      );
      const headers = { origin: ORIGIN };
      const asked = await page.request.post(
        "/api/auth/request-password-reset",
        {
          headers,
          data: { email: seed.email, redirectTo: `${ORIGIN}/reset-password` },
        },
      );
      expect(asked.status()).toBe(200);
      const mail = await waitForMail(seed.email, {
        subject: mailSubject(v.locale, "passwordReset"),
      });
      const out = await page.request.post("/api/auth/sign-out", { headers });
      expect(out.status()).toBe(200);
      await page.goto(mail.link);
      await expect(page).toHaveURL(/\/reset-password\?token=[^&]+$/);
      const form = page.getByTestId("reset-password-form");
      await hydrated(form.locator('button[type="submit"]'));
      await checkAdminPage(page, "reset-ready", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("reset-invalid", () => {
  entryVariants((v) => {
    test(`reset-invalid ${v.id}`, async ({ page, context }) => {
      await openAdminPage(
        page,
        context,
        v,
        () => "/reset-password?error=INVALID_TOKEN",
        { account: "none" },
      );
      const state = page.getByTestId("reset-password-invalid");
      await expect(state).toBeVisible();
      await hydrated(state.getByRole("link").first());
      await checkAdminPage(page, "reset-invalid", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * Task 22: the Projects page. `projects`: the owner's page on the seed
 * (two active projects and one archived), the Active tile, in English;
 * Created is fixed by the seed (PROJECT_DAYS), so it is not masked. The
 * wide dark picture is left out for `projects-archived`: the Archived
 * tile on the German phone, light only, where the long action
 * "Aus dem Archiv holen" takes its own line under the row (its checks,
 * axe and 320 px, run in German).
 */
test.describe("projects", () => {
  const open = async (
    page: Page,
    context: BrowserContext,
    v: Variant,
    query: string,
    rowCount: number,
  ) => {
    await openAdminPage(
      page,
      context,
      v,
      (s) => `/workspaces/${s.workspaceId}/settings/projects${query}`,
      { projects: true },
    );
    const table = page.getByRole("table");
    await expect(
      table.getByRole("rowgroup").last().getByRole("row"),
    ).toHaveCount(rowCount);
    await hydrated(table);
    await clientRendered(table);
  };

  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "tablet-en-dark",
      "laptop-en-light",
      "laptop-en-dark",
      "wide-en-light",
    ],
    (v) => {
      test(`projects ${v.id}`, async ({ page, context }) => {
        await open(page, context, v, "", 2);
        await checkAdminPage(page, "projects", v);
      });
    },
  );

  pageVariants(["phone-de-light"], (v) => {
    test(`projects-archived ${v.id}`, async ({ page, context }) => {
      await open(page, context, v, "?show=archived", 1);
      await checkAdminPage(page, "projects-archived", v);
    });
  });
});

/*
 * First setup (Task 14). Every stack here runs with open sign-up, where
 * `/setup` redirects to `/login`: the state is the app's own SetupBlock
 * on the entry frame's gallery page (`?example=setup`, on a pretend
 * sender), as an operator sees it with NETRICS_SETUP_TOKEN set (the
 * field empty).
 */
test.describe("setup", () => {
  entryVariants((v) => {
    test(`setup ${v.id}`, async ({ page, context }) => {
      await openAdminPage(
        page,
        context,
        v,
        () => "/gallery/entry-frame?example=setup",
        { account: "none" },
      );
      const form = page.getByTestId("setup-form");
      await hydrated(form.locator('button[type="submit"]'));
      await expect(form.locator('input[name="token"]')).toHaveAttribute(
        "autocomplete",
        "off",
      );
      await checkAdminPage(page, "setup", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * Confirm your address (Task 12). `confirm-step`: `/` for a signed-in
 * account whose address is not confirmed (the `admin` stack sends mail,
 * so the gate is on), "Wrong address?" open with the address selected.
 * `confirm-landing`: the mailed link (from the sink) opened signed out,
 * before the press; the token is in the URL only, never in the picture.
 * `confirm-done`: pressed in that signed-out context ("Sign in to go
 * on", the address named after the press).
 */
const confirmAddressText = (locale: Variant["locale"]) =>
  authText(locale).confirmAddress;

test.describe("confirm-step", () => {
  entryVariants((v) => {
    test(`confirm-step ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/", {
        account: "unconfirmed",
      });
      const t = confirmAddressText(v.locale);
      await hydrated(page.getByRole("button", { name: t.check, exact: true }));
      await page.getByText(t.wrongAddress, { exact: true }).click();
      await expect(page.getByRole("textbox")).toBeFocused();
      await expect(page.getByTestId("entry-account")).toBeVisible();
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "confirm-step", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/**
 * The signed-out page of the seed account's mailed link, before the
 * press: the seed signs up (the mail goes to the sink) and signs out.
 */
async function openConfirmLink(
  page: Page,
  context: BrowserContext,
  v: Variant,
  options: { longAddress?: boolean } = {},
) {
  const seed = await openAdminPage(page, context, v, () => "/confirm-email", {
    account: "unconfirmed",
    ...options,
  });
  const mail = await waitForMail(seed.email, {
    subject: mailSubject(v.locale, "verification"),
  });
  const out = await page.request.post("/api/auth/sign-out", {
    headers: { origin: ORIGIN },
  });
  expect(out.status()).toBe(200);
  await page.goto(mail.link);
  await expect(page).toHaveURL(/\/confirm-email\?token=[^&]+$/);
  const t = confirmAddressText(v.locale);
  const confirm = page.getByRole("button", { name: t.confirm, exact: true });
  await hydrated(confirm);
  return { seed, confirm, t };
}

test.describe("confirm-landing", () => {
  entryVariants((v) => {
    test(`confirm-landing ${v.id}`, async ({ page, context }) => {
      await openConfirmLink(page, context, v);
      await expect(page.getByTestId("entry-account")).toHaveCount(0);
      await checkAdminPage(page, "confirm-landing", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

test.describe("confirm-done", () => {
  entryVariants((v) => {
    test(`confirm-done ${v.id}`, async ({ page, context }) => {
      const { seed, confirm, t } = await openConfirmLink(page, context, v);
      await confirm.click();
      const done = page.getByTestId("confirm-done");
      await expect(done).toContainText(
        t.doneSignedOut.replace("{confirmed}", seed.email),
      );
      await expect(page).toHaveURL(`${ORIGIN}/confirm-email`);
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "confirm-done", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * The confirm flow in German with a long address on a phone (#1405):
 * German strings are the entry pages' longest, and an address has no
 * break of its own, so these show how the sentence, the footer's
 * "Angemeldet als" and the confirmed state wrap at 375 px, in both
 * themes. The seed's account has the long address (`longAddress`).
 *
 * - `confirm-step-long`: `/` for the signed-in, unconfirmed account
 *   (the sentence and the footer name the address);
 * - `confirm-done-long`: the mailed link pressed signed out ("… ist
 *   bestätigt. Melde dich an, um weiterzumachen.");
 * - `confirm-invalid-long`: the link's page without a token, signed in
 *   (the page names nobody; the footer names the account).
 *
 * The browser asks for German, so the signed-out page is German too.
 */
const CONFIRM_LONG = ["phone-de-light", "phone-de-dark"] as const;

test.describe("confirm-long", () => {
  test.use({ locale: "de-DE" });

  pageVariants(CONFIRM_LONG, (v) => {
    test(`confirm-step-long ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(page, context, v, () => "/", {
        account: "unconfirmed",
        longAddress: true,
      });
      const t = confirmAddressText(v.locale);
      await hydrated(page.getByRole("button", { name: t.check, exact: true }));
      await expect(page.getByTestId("entry-account")).toContainText(seed.email);
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "confirm-step-long", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });

    test(`confirm-done-long ${v.id}`, async ({ page, context }) => {
      const { seed, confirm, t } = await openConfirmLink(page, context, v, {
        longAddress: true,
      });
      await confirm.click();
      await expect(page.getByTestId("confirm-done")).toContainText(
        t.doneSignedOut.replace("{confirmed}", seed.email),
      );
      await expect(page).toHaveURL(`${ORIGIN}/confirm-email`);
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "confirm-done-long", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });

    test(`confirm-invalid-long ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(
        page,
        context,
        v,
        () => "/confirm-email",
        { account: "unconfirmed", longAddress: true },
      );
      const t = confirmAddressText(v.locale);
      const sendNew = page.getByRole("link", { name: t.sendNew, exact: true });
      await hydrated(sendNew);
      await expect(page.getByTestId("confirm-invalid")).toBeVisible();
      await expect(page.getByTestId("entry-account")).toContainText(seed.email);
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "confirm-invalid-long", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * Task 17: the first run on the Overview.
 *
 * - "overview-get-started": a workspace made with the demo data (the
 *   name page's default), its owner on the Overview: "Get started" first,
 *   above the link cards, with Connect a source the next step and its
 *   "Demo data added" chip, Create a dashboard done (the sample
 *   dashboard), Pair a screen open, and the card's menu; below, the cards,
 *   the empty screens and the sample dashboard under "Recently changed".
 *   The sample dashboard's change time is set to an hour before the
 *   paused clock (the server stamps it with the real time), so nothing
 *   is masked.
 */
test.describe("overview-get-started", () => {
  forEachPageVariant((v) => {
    test(`overview-get-started ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}`,
        { demo: true },
      );
      const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
      try {
        await sql`
          update dashboards
          set updated_at = ${new Date(seed.clock.getTime() - 60 * 60_000)}
          where workspace_id = ${seed.workspaceId}`;
      } finally {
        await sql.end({ timeout: 5 });
      }
      await page.reload();
      const t = (v.locale === "de" ? workspaceDe : workspaceEn).workspace.home
        .getStarted as typeof workspaceEn.workspace.home.getStarted;
      const card = page.getByRole("region", { name: t.title });
      await expect(card).toBeVisible();
      await expect(card.getByText(t.demo)).toBeVisible();
      await expect(page.getByTestId("dashboard-card")).toHaveCount(1);
      await hydrated(card.getByRole("button", { name: t.menuLabel }));
      // The change time in the browser's (the paused) clock.
      await clientRendered(page.getByTestId("dashboard-card"));
      await checkAdminPage(page, "overview-get-started", v, {
        unpinned: true,
      });
    });
  });
});

/*
 * The invitation (Task 15). `invitation`: the mailed link of the seed's
 * open invitation (Jo Fischer as editor, invited by the owner), opened
 * signed out: the account form for the invited address, with the terms
 * box (this stack names terms). The token is in the URL only, never in
 * the picture. The other blocks (accept, another account, used, not
 * found) have no baseline: invitation-journey's axe case checks them.
 */
test.describe("invitation", () => {
  entryVariants((v) => {
    test(`invitation ${v.id}`, async ({ page, context }) => {
      const seed = await openAdminPage(page, context, v, () => "/", {
        invitations: true,
      });
      const mail = await waitForMail(seed.addresses.invited);
      const out = await page.request.post("/api/auth/sign-out", {
        headers: { origin: ORIGIN },
      });
      expect(out.status()).toBe(200);
      await page.goto(mail.link);
      await expect(page).toHaveURL(/\/invite\/[^/?#]+$/);
      const t = authText(v.locale).invite;
      const submit = page.getByRole("button", {
        name: t.createAndJoin,
        exact: true,
      });
      await hydrated(submit);
      await expect(page.getByTestId("entry-account")).toHaveCount(0);
      await expect(page.getByTestId("terms-field")).toBeVisible();
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "invitation", v, {
        viewport: true,
        target: page.locator(ENTRY_TARGET),
      });
    });
  });
});

/*
 * Task 21: the Team page's invitations.
 *
 * - team-de: the owner's Team page in German on the phone (the members,
 *   the invitations table with the chip, Revoke on its own line).
 * - invite-flyout: the owner's invite flyout (`?invite=1`, the layer),
 *   a fixed address typed, Viewer chosen. The page behind it reads only
 *   the seed's fixed times, so nothing is masked.
 * - invite-link-once: the flyout's done state. The `admin` stack sends
 *   mail, so the one `POST …/invitations` is answered by the test with
 *   the contract's answer of an installation without mail: a made-up
 *   link with a fixed, invented token (never a live one).
 */
const INVITED = "sam.visual@example.org";
const MADE_UP_LINK =
  "https://app.example.org/invite/visual-made-up-token-0123456789abcdef";

async function openInvite(page: Page, context: BrowserContext, v: Variant) {
  await openAdminPage(
    page,
    context,
    v,
    (s) => `/workspaces/${s.workspaceId}/team?invite=1`,
    { members: true, invitations: true },
  );
  const words = teamWords(v.locale);
  const layer = page.getByRole("dialog", { name: words.invite, exact: true });
  await expect(layer).toBeVisible();
  await expect(layer).not.toHaveAttribute("data-starting-style");
  const email = layer.getByLabel(words.inviteFlyout.email, { exact: true });
  await hydrated(email);
  await email.fill(INVITED);
  await clientRendered(page.getByTestId("content"));
  return layer;
}

test.describe("team-de", () => {
  pageVariants(["phone-de-light"], (v) => {
    test(`team-de ${v.id}`, async ({ page, context }) => {
      await openAdminPage(
        page,
        context,
        v,
        (s) => `/workspaces/${s.workspaceId}/team`,
        { members: true, invitations: true },
      );
      const invitations = page.getByRole("table", {
        name: teamWords(v.locale).invitations.tableLabel,
        exact: true,
      });
      await expect(invitations.locator("tbody tr")).toHaveCount(1);
      await hydrated(invitations);
      await clientRendered(page.getByTestId("content"));
      await checkAdminPage(page, "team-de", v);
    });
  });
});

test.describe("invite-flyout", () => {
  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "laptop-en-dark",
      "wide-en-light",
      "laptop-de-light",
    ],
    (v) => {
      test(`invite-flyout ${v.id}`, async ({ page, context }) => {
        const layer = await openInvite(page, context, v);
        await checkAdminPage(page, "invite-flyout", v, { layer });
      });
    },
  );
});

test.describe("invite-link-once", () => {
  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "laptop-en-dark",
      "wide-en-light",
      "phone-de-light",
      "laptop-de-dark",
    ],
    (v) => {
      test(`invite-link-once ${v.id}`, async ({ page, context }) => {
        const words = teamWords(v.locale);
        await page.route("**/v1/workspaces/*/invitations", async (route) => {
          if (route.request().method() !== "POST") return route.fallback();
          const at = Date.parse("2026-01-01T00:00:00.000Z");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              invitation: {
                id: "00000000-0000-4000-8000-000000000021",
                email: INVITED,
                role: "viewer",
                delivery: "manual",
                invitedByName: "Robin Schmidt",
                createdAt: new Date(at).toISOString(),
                expiresAt: new Date(at + 7 * 86_400_000).toISOString(),
              },
              inviteUrl: MADE_UP_LINK,
            }),
          });
        });
        const layer = await openInvite(page, context, v);
        await layer.getByRole("button", { name: words.invite }).click();
        const link = layer.getByRole("region", {
          name: words.inviteFlyout.linkLabel,
          exact: true,
        });
        await expect(link).toHaveText(MADE_UP_LINK);
        await expect(layer).toContainText(
          words.inviteFlyout.linkSentence.replace("{email}", INVITED),
        );
        // The pointer rests outside the flyout (no hover on Copy).
        await page.mouse.move(0, 0);
        await checkAdminPage(page, "invite-link-once", v, { layer });
      });
    },
  );
});

/*
 * Task 23: the workspace's Settings. `settings`: the owner's form on the
 * seed (Acme, its only workspace, the time zone UTC as the seed's API
 * call leaves it; CI fetches no exchange rates, NETRICS_EXCHANGE_RATES
 * "off", so Currency is its one line), clean: Save disabled, and the danger card with its
 * button disabled and New workspace. `settings-delete-question`: the
 * same owner with a second workspace (Globex), the question opened from
 * the danger card, the name not typed (the modal is the layer; the top
 * bar with the logo lies behind its scrim). Both in English at every
 * size, wide in light only, and on the German phone (the long German
 * labels and the question's title), light.
 */
test.describe("settings", () => {
  const settingsText = (locale: Variant["locale"]) =>
    (locale === "de" ? settingsDe : settingsEn)
      .workspaceSettings as typeof settingsEn.workspaceSettings;

  const VARIANTS = [
    "phone-en-light",
    "phone-en-dark",
    "tablet-en-light",
    "tablet-en-dark",
    "laptop-en-light",
    "laptop-en-dark",
    "wide-en-light",
    "phone-de-light",
  ];

  /** Settings of the seed's Acme, hydrated. */
  async function open(
    page: Page,
    context: BrowserContext,
    v: Variant,
    second: boolean,
  ) {
    const seed = await openAdminPage(
      page,
      context,
      v,
      (s) => `/workspaces/${s.workspaceId}/settings`,
    );
    if (second) {
      const created = await page.request.post("/v1/workspaces", {
        headers: { origin: ORIGIN },
        data: { name: "Globex" },
      });
      expect(created.status(), await created.text()).toBe(200);
      await page.reload();
    }
    const t = settingsText(v.locale);
    await hydrated(page.getByLabel(t.general.name, { exact: true }));
    return { seed, t };
  }

  pageVariants(VARIANTS, (v) => {
    test(`settings ${v.id}`, async ({ page, context }) => {
      const { t } = await open(page, context, v, false);
      await expect(
        page.locator("#delete-workspace").getByRole("button", {
          name: t.deletion.newWorkspace,
          exact: true,
        }),
      ).toBeVisible();
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "settings", v);
    });
  });

  pageVariants(VARIANTS, (v) => {
    test(`settings-delete-question ${v.id}`, async ({ page, context }) => {
      const { seed, t } = await open(page, context, v, true);
      // The content above can still grow after the reload; the question
      // freezes whatever offset the page has behind it. So: the page's
      // rise-in over (it moves the page up to 8 px: a scroll measured
      // during it was off by that much once it ended, 7 to 8 px in WebKit
      // and less in Chromium, about 1 % of the picture), then the danger
      // card at the end of the view, and the offset settled on two frames
      // in a row, before the click opens the question.
      await page.getByTestId("content").evaluate((content) =>
        Promise.all(
          content
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.effect?.getComputedTiming().endTime !== Infinity,
            )
            .map((animation) => animation.finished),
        ).then(() => undefined),
      );
      await page
        .locator("#delete-workspace")
        .evaluate((card) =>
          card.scrollIntoView({ block: "end", behavior: "instant" }),
        );
      await expect
        .poll(() =>
          page.getByTestId("content").evaluate(
            (content) =>
              new Promise<boolean>((resolve) => {
                const at = [content.scrollTop, content.scrollHeight];
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    resolve(
                      at[0] === content.scrollTop &&
                        at[1] === content.scrollHeight,
                    );
                  }),
                );
              }),
          ),
        )
        .toBe(true);
      await page
        .locator("#delete-workspace")
        .getByRole("button", { name: t.deletion.button, exact: true })
        .click();
      const layer = page.getByRole("alertdialog", {
        name: t.deletion.confirmTitle.replace(
          "{workspace}",
          seed.names.workspace!,
        ),
      });
      await expect(layer).toBeVisible();
      await expect(layer).not.toHaveAttribute("data-starting-style");
      await expect(
        layer.getByRole("button", { name: t.deletion.confirm, exact: true }),
      ).toBeDisabled();
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "settings-delete-question", v, { layer });
    });
  });
});

/*
 * Task 19: the status page and the app's not-found page, both in the site
 * frame. The target is the whole frame, its bar included (the logo, "Sign
 * in" or "Back to the app" from 720 px, the account menu's avatar), so
 * the site frame's own bar is snapped, checked by axe in both themes and
 * at 320 px with each page.
 *
 * - "status": signed out (the seed signs nobody in), the API up. "Checked
 *   at" and the two versions are masked: the server stamps the first with
 *   the real time (its text is set to one fixed instant first, so the
 *   mask has one width), and the versions are the run's own build.
 * - "not-found": the seed's signed-in owner on an unknown URL (Someone
 *   else's workspace shows the same page: outside-shell-journey). Nothing
 *   stamped, nothing masked.
 *
 * 20 baselines: per state, Chromium in six English and two German
 * variants and laptop-en-light in WebKit and Firefox (pageVariants); a
 * signed-out page is in the browser's language, so its German variants
 * ask for German.
 */
const SITE_STATE_VARIANTS = [
  "phone-en-light",
  "phone-en-dark",
  "tablet-en-light",
  "laptop-en-light",
  "laptop-en-dark",
  "wide-en-light",
  "phone-de-light",
  "laptop-de-dark",
] as const;

test.describe("status", () => {
  pageVariants(SITE_STATE_VARIANTS, (v) => {
    if (v.locale === "de") test.use({ locale: "de-DE" });
    test(`status ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/status", {
        account: "none",
      });
      const t = (v.locale === "de" ? shellDe : shellEn).shell
        .status as typeof shellEn.shell.status;
      const site = (v.locale === "de" ? workspaceDe : workspaceEn)
        .site as typeof workspaceEn.site;
      const frame = page.getByTestId("site-frame");
      await expect(
        page.getByRole("heading", { level: 1, name: t.title }),
      ).toBeVisible();
      await expect(page.getByTestId("status-service")).toContainText(
        t.chips.up,
      );
      await expect(
        frame.getByRole("link", { name: site.signIn, exact: true }),
      ).toBeVisible();
      await hydrated(
        page.getByRole("button", { name: t.checkAgain, exact: true }),
      );
      // "Checked at" is the server's real time, and its width with it:
      // one fixed instant's words, then masked as well.
      const checkedAt = page.getByTestId("status-checked-at");
      await checkedAt.evaluate(
        (element, text) => {
          element.textContent = text;
        },
        t.checkedAt.replace("{time}", "1 Jan 2026, 00:00:00"),
      );
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "status", v, {
        target: frame,
        mask: [
          checkedAt,
          page.getByTestId("status-versions").getByRole("definition"),
        ],
      });
    });
  });
});

test.describe("not-found", () => {
  pageVariants(SITE_STATE_VARIANTS, (v) => {
    test(`not-found ${v.id}`, async ({ page, context }) => {
      await openAdminPage(page, context, v, () => "/no-such-page-at-all");
      const t = (v.locale === "de" ? shellDe : shellEn).shell
        .notFound as typeof shellEn.shell.notFound;
      const site = (v.locale === "de" ? workspaceDe : workspaceEn)
        .site as typeof workspaceEn.site;
      const state = page.getByTestId("not-found");
      await expect(
        state.getByRole("heading", { level: 1, name: t.title }),
      ).toBeVisible();
      await hydrated(
        state.getByRole("link", { name: site.backToApp, exact: true }),
      );
      await page.mouse.move(0, 0);
      await checkAdminPage(page, "not-found", v, {
        target: page.getByTestId("site-frame"),
      });
    });
  });
});
