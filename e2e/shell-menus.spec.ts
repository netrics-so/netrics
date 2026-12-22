import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { LOCALE_NAMES } from "../packages/domain/src/i18n/locale.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { newWorkspaceText } from "./support/entry.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The shell's three menus (spec "Workspace switcher", "Bell", "Themes"):
 * the workspace switcher at the bottom of the menu, the
 * account menu behind the avatar, and the bell with the sources that need
 * attention. Also the theme without a flash (Review Focus 5) and a long
 * workspace name (Review Focus 1).
 */

const text = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;
const healthText = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn)
    .health as typeof workspaceEn.health;

async function post<T = unknown>(
  page: Page,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    ...(data === undefined ? {} : { data }),
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

async function createProject(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const body = await post<{ project: { id: string } }>(
    page,
    `/v1/workspaces/${workspaceId}/projects`,
    { name },
  );
  return body.project.id;
}

async function renameWorkspace(page: Page, workspaceId: string, name: string) {
  const renamed = await page.request.patch(`/v1/workspaces/${workspaceId}`, {
    headers: { origin: ORIGIN },
    data: { name },
  });
  expect(renamed.status(), await renamed.text()).toBe(200);
}

/** The active project stored with the membership; null is All projects. */
async function activeProject(
  page: Page,
  workspaceId: string,
): Promise<string | null> {
  const response = await page.request.get("/v1/workspaces");
  const body = (await response.json()) as {
    workspaces: { id: string; activeProjectId: string | null }[];
  };
  return body.workspaces.find((w) => w.id === workspaceId)!.activeProjectId;
}

/** Waits until a popover has popped to its full size (from 94 %). */
async function settled(popover: Locator) {
  await expect
    .poll(() => popover.evaluate((element) => getComputedStyle(element).scale))
    .toMatch(/^(1|none)$/);
}

/** Opens the workspace switcher (in `scope`: the menu or the drawer). */
async function openSwitcher(page: Page, scope: Page | Locator = page) {
  await scope.getByTestId("workspace-switcher").click();
  const popover = page.getByTestId("workspace-switcher-popover");
  await expect(popover).toBeVisible();
  await settled(popover);
  return popover;
}

async function openAccount(page: Page) {
  await page.getByTestId("account-menu").click();
  const popover = page.getByTestId("account-menu-popover");
  await expect(popover).toBeVisible();
  await settled(popover);
  return popover;
}

async function openBell(page: Page) {
  await page.getByTestId("bell").click();
  const popover = page.getByTestId("bell-popover");
  await expect(popover).toBeVisible();
  await settled(popover);
  return popover;
}

async function themeCookie(page: Page): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === THEME_COOKIE)?.value;
}

/** A Railway connection whose token the provider rejected (never due). */
async function seedFailingSource(
  workspaceId: string,
  name: string,
): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'railway', ${name}, false,
        ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
      returning id`;
    await sql`
      insert into connection_state
        (connection_id, workspace_id, next_due_at, auth_state)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years',
        'auth_failed')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("the switcher changes the workspace", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const second = await post<{ workspace: { id: string } }>(
    page,
    "/v1/workspaces",
    { name: "Second studio" },
  ).then((body) => body.workspace.id);

  await gotoReady(page, `/workspaces/${workspaceId}`);
  const trigger = page.getByTestId("workspace-switcher");
  await expect(trigger).toContainText(`Journey ${locale}`);
  const popover = await openSwitcher(page);
  await expect(popover).toHaveAccessibleName(t.switcher.popover);
  // The current workspace is marked, the other is not.
  await expect(
    popover.getByRole("link", { name: `Journey ${locale}` }),
  ).toHaveAttribute("aria-current", "true");
  const other = popover.getByRole("link", { name: "Second studio" });
  await expect(other).not.toHaveAttribute("aria-current");
  // New workspace opens the shell's flyout: a button, no link.
  await expect(
    popover.getByRole("button", { name: t.switcher.newWorkspace }),
  ).toBeVisible();
  await expect(
    popover.getByRole("link", { name: t.switcher.newWorkspace }),
  ).toHaveCount(0);
  // No projects yet: no project list, only the way to them.
  await expect(
    popover.getByRole("button", { name: t.allProjects }),
  ).toHaveCount(0);
  await expect(
    popover.getByRole("link", { name: t.manageProjects }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/settings/projects`);

  await other.click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${second}`);
  await expect(popover).toHaveCount(0);
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    "Second studio",
  );
});

test('"New workspace" in the switcher opens the flyout; creating lands on the new workspace\'s Overview', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const form = newWorkspaceText(locale);
  const common = (locale === "de" ? commonDe : commonEn)
    .common as typeof commonEn.common;
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/v1/workspaces"))
      requests.push(request.url());
  });

  // The switcher's New workspace: the flyout, the focus in its name.
  let popover = await openSwitcher(page);
  await popover.getByRole("button", { name: t.switcher.newWorkspace }).click();
  await expect(popover).toHaveCount(0);
  const flyout = page.getByTestId("new-workspace-flyout");
  await expect(flyout).toBeVisible();
  await expect(
    flyout.getByRole("heading", { name: t.newWorkspace.title }),
  ).toBeVisible();
  // Not URL state: the page's URL is as it was.
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
  const name = flyout.getByLabel(form.name, { exact: true });
  await expect(name).toBeFocused();
  await expect(flyout.getByRole("checkbox", { name: form.demo })).toBeChecked();
  await expect(name).toHaveAttribute("autocomplete", "organization");

  // A name of spaces is the field's error and sends nothing.
  await name.fill("   ");
  await page.keyboard.press("Enter");
  await expect(flyout.getByText(form.nameRequired)).toBeVisible();
  await expect(name).toBeFocused();

  // Cancel with a typed name asks; Keep editing keeps it, Discard closes.
  await name.fill("Third studio");
  await flyout
    .getByRole("button", { name: common.cancel, exact: true })
    .click();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: common.keepEditing }).click();
  await expect(flyout).toBeVisible();
  await expect(name).toHaveValue("Third studio");
  await flyout
    .getByRole("button", { name: common.cancel, exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common.discard })
    .click();
  await expect(flyout).toHaveCount(0);

  // Each opening is a new form; Enter creates it, once.
  popover = await openSwitcher(page);
  await popover.getByRole("button", { name: t.switcher.newWorkspace }).click();
  await expect(name).toHaveValue("");
  await name.fill("Third studio");
  await flyout.getByRole("checkbox", { name: form.demo }).uncheck();
  // Enter in the name field submits.
  await name.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  const created = /\/workspaces\/([0-9a-f-]{36})$/.exec(page.url())![1]!;
  expect(created).not.toBe(workspaceId);
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    "Third studio",
  );
  expect(requests).toHaveLength(1);
});

test("a refused creation in the flyout says why at the top and keeps the name", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const form = newWorkspaceText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  let calls = 0;
  await page.route("**/v1/workspaces", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    calls += 1;
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "too_many_requests" }),
    });
  });
  const popover = await openSwitcher(page);
  await popover.getByRole("button", { name: t.switcher.newWorkspace }).click();
  const flyout = page.getByTestId("new-workspace-flyout");
  await flyout.getByLabel(form.name, { exact: true }).fill("Refused");
  await flyout.getByRole("button", { name: form.create }).click();
  const failure = flyout.getByTestId("form-failure");
  await expect(failure).toHaveText(form.tooMany);
  await expect(failure).toBeFocused();
  await expect(flyout.getByLabel(form.name, { exact: true })).toHaveValue(
    "Refused",
  );
  // The network gone: its own words, the name still kept.
  await page.unroute("**/v1/workspaces");
  await page.route("**/v1/workspaces", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await flyout.getByRole("button", { name: form.create }).click();
  await expect(failure).toHaveText(form.unreachable);
  await expect(failure).toBeFocused();
  expect(calls).toBe(1);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
});

test("the switcher changes the project and back to all projects", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const projectId = await createProject(page, workspaceId, "Marketing");
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const trigger = page.getByTestId("workspace-switcher");
  await expect(trigger).toContainText(t.allProjects);

  let popover = await openSwitcher(page);
  await expect(
    popover.getByRole("button", { name: t.allProjects }),
  ).toHaveAttribute("aria-current", "true");
  await popover.getByRole("button", { name: "Marketing" }).click();
  // Chosen: the popover closes, the trigger names the project.
  await expect(popover).toHaveCount(0);
  await expect(trigger).toContainText("Marketing");
  await expect(trigger).toBeFocused();
  await expect.poll(() => activeProject(page, workspaceId)).toBe(projectId);

  popover = await openSwitcher(page);
  await expect(
    popover.getByRole("button", { name: "Marketing" }),
  ).toHaveAttribute("aria-current", "true");
  await popover.getByRole("button", { name: t.allProjects }).click();
  await expect(popover).toHaveCount(0);
  await expect(trigger).toContainText(t.allProjects);
  await expect.poll(() => activeProject(page, workspaceId)).toBeNull();
});

test("choosing a project archived meanwhile says so", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const projectId = await createProject(page, workspaceId, "Archived soon");
  await createProject(page, workspaceId, "Staying");
  await gotoReady(page, `/workspaces/${workspaceId}`);

  const popover = await openSwitcher(page);
  const archived = popover.getByRole("button", { name: "Archived soon" });
  await expect(archived).toBeVisible();
  await post(
    page,
    `/v1/workspaces/${workspaceId}/projects/${projectId}/archive`,
  );
  await archived.click();
  // The popover stays with the reason; the refreshed list drops it.
  await expect(popover.getByRole("alert")).toHaveText(t.projectArchived);
  await expect(archived).toHaveCount(0);
  await expect(
    popover.getByRole("button", { name: t.allProjects }),
  ).toHaveAttribute("aria-current", "true");
  expect(await activeProject(page, workspaceId)).toBeNull();
  // Escape closes it; the trigger has the focus again.
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(page.getByTestId("workspace-switcher")).toBeFocused();
});

test("the only project, archived meanwhile, still says why", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const projectId = await createProject(page, workspaceId, "Only one");
  await gotoReady(page, `/workspaces/${workspaceId}`);

  const popover = await openSwitcher(page);
  const only = popover.getByRole("button", { name: "Only one" });
  await expect(only).toBeVisible();
  await post(
    page,
    `/v1/workspaces/${workspaceId}/projects/${projectId}/archive`,
  );
  await only.click();
  // The refresh leaves no project to list; the reason stays.
  await expect(
    popover.getByRole("button", { name: t.allProjects }),
  ).toHaveCount(0);
  await expect(popover.getByRole("alert")).toHaveText(t.projectArchived);
  await expect(page.getByTestId("workspace-switcher")).toContainText(
    t.workspaceKind,
  );
});

/** A popover with many rows stays in the viewport and scrolls inside. */
async function expectScrollsInside(
  page: Page,
  popover: Locator,
  last: Locator,
) {
  const viewport = page.viewportSize()!;
  const box = (await popover.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(
    await popover.evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true);
  await expect(last).not.toBeInViewport();
  // By keyboard: End on a row focuses the last one, scrolled into view.
  await popover.locator('[data-slot="popover-item"]').first().focus();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  // By scrolling: back to the top, then the wheel over the popover.
  await page.keyboard.press("Home");
  await expect(last).not.toBeInViewport();
  await popover.hover();
  await page.mouse.wheel(0, 10_000);
  await expect(last).toBeInViewport();
  await expectNoHorizontalOverflow(page);
}

for (const size of [
  { name: "phone", width: 375, height: 667 },
  { name: "laptop", width: 1280, height: 800 },
] as const) {
  test.describe(`many rows, ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test("the switcher and the bell scroll inside their popovers", async ({
      page,
    }, testInfo) => {
      const locale = testInfo.project.name as Locale;
      const t = text(locale);
      const { workspaceId } = await startWorkspace(page, locale);
      for (let i = 1; i <= 30; i += 1) {
        await post(page, "/v1/workspaces", { name: `Workspace ${i}` });
        await createProject(page, workspaceId, `Project ${i}`);
      }
      for (let i = 1; i <= 30; i += 1)
        await seedFailingSource(workspaceId, `Source ${i}`);
      await gotoReady(page, `/workspaces/${workspaceId}`);

      const phone = size.name === "phone";
      if (phone) await page.getByTestId("menu-button").click();
      const drawer = page.locator('[data-slot="drawer"]');
      const switcher = await openSwitcher(page, phone ? drawer : page);
      await expectScrollsInside(
        page,
        switcher,
        switcher.getByRole("link", { name: t.manageProjects }),
      );
      await page.keyboard.press("Escape");
      await expect(switcher).toHaveCount(0);
      if (phone) {
        await page.keyboard.press("Escape");
        await expect(drawer).toHaveCount(0);
      }

      const bell = await openBell(page);
      await expectScrollsInside(
        page,
        bell,
        bell.getByRole("link", { name: t.bell.syncHealth }),
      );
    });
  });
}

test("the theme is kept per browser without a flash", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const url = `/workspaces/${workspaceId}`;
  const html = page.locator("html");
  const corner = { x: 0, y: 0, width: 8, height: 8 };
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto(url);
  await expect(html).toHaveAttribute("data-theme", "system");
  const light = await page.screenshot({ clip: corner });

  const popover = await openAccount(page);
  const system = popover.getByRole("radio", { name: t.account.themes.system });
  await expect(system).toBeChecked();
  await popover.getByRole("radio", { name: t.account.themes.dark }).click();
  // At once, without a reload.
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await themeCookie(page)).toBe("dark");
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);

  // The server renders it: the first frame is already dark.
  const served = await page.request.get(url);
  expect(await served.text()).toContain('data-theme="dark"');
  await page.reload({ waitUntil: "domcontentloaded" });
  const early = await page.screenshot({ clip: corner });
  await page.waitForLoadState("load");
  await expect(html).toHaveAttribute("data-theme", "dark");
  const settled = await page.screenshot({ clip: corner });
  expect(early.equals(settled), "the first frame is the dark one").toBe(true);
  expect(early.equals(light), "dark differs from light").toBe(false);

  // Back to the system's.
  const again = await openAccount(page);
  await expect(
    again.getByRole("radio", { name: t.account.themes.dark }),
  ).toBeChecked();
  await again.getByRole("radio", { name: t.account.themes.system }).click();
  await expect(html).toHaveAttribute("data-theme", "system");
  expect(await themeCookie(page)).toBe("system");
});

test("a garbage theme cookie gives the system theme, which follows the system live", async ({
  page,
  context,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await context.addCookies([
    { name: THEME_COOKIE, value: "purple<script>", url: ORIGIN },
  ]);
  await page.emulateMedia({ colorScheme: "light" });
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "system");
  const popover = await openAccount(page);
  await expect(
    popover.getByRole("radio", { name: t.account.themes.system }),
  ).toBeChecked();
  await page.keyboard.press("Escape");

  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  let loads = 0;
  page.on("load", () => (loads += 1));
  const lightColour = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(lightColour);
  const darkColour = await background();
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(background).toBe(lightColour);
  expect(darkColour).not.toBe(lightColour);
  expect(loads).toBe(0);
});

test("the account menu: links, language, keyboard and sign out", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const trigger = page.getByTestId("account-menu");
  await expect(trigger).toHaveAccessibleName(
    fill(t.account.label, { name: `Journey ${locale}` }),
  );

  // Keyboard: Enter opens it on its first entry, the arrows move, Escape
  // closes it and gives the focus back.
  await trigger.focus();
  await page.keyboard.press("Enter");
  const popover = page.getByTestId("account-menu-popover");
  await expect(popover).toBeVisible();
  const settings = popover.getByRole("link", { name: t.account.settings });
  const status = popover.getByRole("link", { name: t.account.status });
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute("href", "/settings/account");
  await expect(status).toHaveAttribute("href", "/status");
  await page.keyboard.press("ArrowDown");
  await expect(status).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(settings).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // The language: the user's setting (set at sign-up from the browser's
  // language), marked; changing it re-renders the page in it, the menu
  // included; Auto goes back to the browser's.
  const other: Locale = locale === "de" ? "en" : "de";
  const menu = await openAccount(page);
  await expect(
    menu.getByRole("radio", { name: LOCALE_NAMES[locale] }),
  ).toBeChecked();
  await menu.getByRole("radio", { name: LOCALE_NAMES[other] }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", other);
  const tOther = text(other);
  await expect(
    menu.getByRole("radio", { name: LOCALE_NAMES[other] }),
  ).toBeChecked();
  await expect(menu.getByText(tOther.account.appearance)).toBeVisible();
  await menu.getByRole("radio", { name: tOther.account.languageAuto }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  await expect(
    menu.getByRole("radio", { name: t.account.languageAuto }),
  ).toBeChecked();

  // Sign out.
  await menu.getByRole("button", { name: t.account.signOut }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the bell lists the sources that need attention", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const health = healthText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);

  // Nothing failing: no dot, and the list says so.
  const bell = page.getByTestId("bell");
  await expect(bell).toHaveAccessibleName(t.bell.label);
  await expect(page.getByTestId("bell-dot")).toHaveCount(0);
  let popover = await openBell(page);
  await expect(popover).toHaveAccessibleName(t.bell.title);
  await expect(popover).toContainText(t.bell.none);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);

  const connectionId = await seedFailingSource(workspaceId, "Railway apps");
  await page.reload();
  await expect(page.getByTestId("bell-dot")).toBeVisible();
  const attention =
    locale === "de"
      ? "1 Quelle braucht Aufmerksamkeit"
      : "1 source needs attention";
  await expect(bell).toHaveAccessibleName(
    fill(t.bell.labelAttention, { attention }),
  );
  popover = await openBell(page);
  const row = popover.getByRole("link", { name: /Railway apps/ });
  await expect(row).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/connections/${connectionId}`,
  );
  await expect(row).toContainText(health.states.auth_failed);
  await expect(
    popover.getByRole("link", { name: t.bell.syncHealth }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/sync`);
  await row.click();
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/connections/${connectionId}`,
  );
  await expect(popover).toHaveCount(0);
});

test("Sync health and the bell open the Sync health page", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedFailingSource(workspaceId, "Railway apps");
  const heading = page.getByRole("heading", {
    level: 1,
    name: t.items.syncHealth,
  });

  // From the Overview, the Data area's Sync health item.
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await page.getByTestId("area-data").click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/sources`);
  await page.getByTestId("nav-syncHealth").click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/sync`);
  await expect(heading).toBeVisible();

  // From the bell, on another page.
  await gotoReady(page, `/workspaces/${workspaceId}/team`);
  const popover = await openBell(page);
  await popover.getByRole("link", { name: t.bell.syncHealth }).click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/sync`);
  await expect(heading).toBeVisible();
  await expect(popover).toHaveCount(0);
});

test("minimized, the switcher shows the initial and still opens", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await createProject(page, workspaceId, "Marketing");
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await page.getByTestId("logo-toggle").click();
  await expect(page.getByTestId("shell")).toHaveAttribute(
    "data-menu",
    "minimized",
  );
  const trigger = page.getByTestId("workspace-switcher");
  await expect(trigger.getByTestId("workspace-switcher-initial")).toHaveText(
    "J",
  );
  await expect(trigger.getByTestId("workspace-switcher-name")).toHaveCSS(
    "opacity",
    "0",
  );
  await expect
    .poll(async () => (await trigger.boundingBox())?.width)
    .toBeLessThanOrEqual(44);
  const popover = await openSwitcher(page);
  await popover.getByRole("button", { name: "Marketing" }).click();
  await expect(popover).toHaveCount(0);
  await expect(trigger).toHaveAccessibleName(
    fill(t.switcher.label, {
      workspace: `Journey ${locale}`,
      context: "Marketing",
    }),
  );
});

test("a 60-character workspace name is cut, with the full name in a tooltip", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const name = "Ausgesprochen langer Workspace-Name für Überlaufprüfungen 60";
  expect(name).toHaveLength(60);
  await renameWorkspace(page, workspaceId, name);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const trigger = page.getByTestId("workspace-switcher");
  const shown = trigger.getByTestId("workspace-switcher-name");
  await expect(shown).toHaveText(name);
  expect(
    await shown.evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    ),
  ).toBe(true);
  await trigger.hover();
  const tooltip = page.getByTestId("workspace-switcher-tooltip");
  await expect(tooltip).toContainText(name);
  // One tooltip at a time: no native title on either line.
  await expect(shown).not.toHaveAttribute("title");
  await expect(
    trigger.getByTestId("workspace-switcher-context"),
  ).not.toHaveAttribute("title");
  // In the popover the name wraps instead: all of it can be read.
  const popover = await openSwitcher(page);
  await expect(popover.getByRole("link", { name })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test("the switcher works inside the drawer; Escape closes only the popover", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const projectId = await createProject(page, workspaceId, "Marketing");
    await gotoReady(page, `/workspaces/${workspaceId}`);

    await page.getByTestId("menu-button").click();
    const drawer = page.locator('[data-slot="drawer"]');
    await expect(drawer).toBeVisible();
    const trigger = drawer.getByTestId("workspace-switcher");
    const box = (await trigger.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);

    let popover = await openSwitcher(page, drawer);
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(trigger).toBeFocused();

    popover = await openSwitcher(page, drawer);
    const marketing = popover.getByRole("button", { name: "Marketing" });
    // Measured once the popover has grown to its size (it pops from 94 %).
    await expect
      .poll(async () => (await marketing.boundingBox())!.height)
      .toBeGreaterThanOrEqual(44);
    await marketing.click();
    await expect(popover).toHaveCount(0);
    await expect(trigger).toContainText("Marketing");
    await expect.poll(() => activeProject(page, workspaceId)).toBe(projectId);
    await expect(drawer).toBeVisible();

    // The bell and the account menu: 44 px targets, inside the viewport.
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    for (const id of ["bell", "account-menu"]) {
      const target = (await page.getByTestId(id).boundingBox())!;
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
    }
    const account = await openAccount(page);
    const panel = (await account.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(375);
    await expect(
      account.getByRole("link", { name: t.account.settings }),
    ).toBeVisible();
  });
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the three menus fit with a long name and German labels", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { workspaceId } = await startWorkspace(page, locale);
    const name = "Ausgesprochen langer Workspace-Name für Überlaufprüfungen 60";
    await renameWorkspace(page, workspaceId, name);
    await createProject(page, workspaceId, name);
    await seedFailingSource(workspaceId, name);
    await gotoReady(page, `/workspaces/${workspaceId}`);

    for (const open of [openAccount, openBell] as const) {
      const popover = await open(page);
      const box = (await popover.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
    }
    await page.getByTestId("menu-button").click();
    const drawer = page.locator('[data-slot="drawer"]');
    const popover = await openSwitcher(page, drawer);
    const box = (await popover.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await expectNoHorizontalOverflow(page);
  });
});
