import { expect, test, type Page } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { MENU_COOKIE } from "../apps/web/src/lib/preferences.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The shell (ADR 0033, spec "Shell"): areas and their menus, the menu's
 * three toggles and its cookie, the Studio's forced menu, TV mode without
 * a shell, the phone drawer, a restricted role, and long German text at
 * 320 px (plan Review Focus 1, 2, 3 and 5).
 */

const text = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

const menu = (page: Page) => page.getByTestId("shell");

async function menuCookie(page: Page): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === MENU_COOKIE)?.value;
}

async function createDashboard(
  page: Page,
  workspaceId: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Shell board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

test("each area shows its menu and opens its first item", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/workspaces/${workspaceId}`;
  await page.goto(base);

  const areas = page.getByRole("navigation", { name: t.areasNav });
  await expect(areas).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByTestId("area-build")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByTestId("nav-overview")).toHaveAttribute(
    "aria-current",
    "page",
  );

  for (const [area, first, path] of [
    ["data", "sources", "/sources"],
    ["admin", "team", "/team"],
    ["build", "overview", ""],
  ] as const) {
    await page.getByTestId(`area-${area}`).click();
    await expect(page).toHaveURL(`${ORIGIN}${base}${path}`);
    await expect(page.getByTestId(`area-${area}`)).toHaveAttribute(
      "aria-current",
      "true",
    );
    for (const other of ["build", "data", "admin"].filter((a) => a !== area))
      await expect(page.getByTestId(`area-${other}`)).not.toHaveAttribute(
        "aria-current",
      );
    const nav = page.getByRole("navigation", {
      name: t.menuNav.replace("{area}", t.areas[area]),
    });
    await expect(nav).toBeVisible();
    await expect(nav.getByTestId(`nav-${first}`)).toHaveAttribute(
      "aria-current",
      "page",
    );
  }

  // A page below an item marks the item, not as its page.
  const dashboardId = await createDashboard(page, workspaceId);
  await page.goto(`${base}/dashboards/${dashboardId}`);
  await expect(page.getByTestId("nav-dashboards")).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("the menu toggles by the logo, the edge and Cmd/Ctrl+B, and a reload keeps it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${workspaceId}`);
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  expect(await menuCookie(page)).toBeUndefined();

  // 1. The logo.
  const logo = page.getByTestId("logo-toggle");
  await expect(logo).toHaveAccessibleName(`${t.brand}, ${t.minimizeMenu}`);
  await logo.click();
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  await expect(logo).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => menuCookie(page)).toBe("minimized");

  // Minimized: the label is a tooltip, the link keeps its name.
  const dashboards = page.getByTestId("nav-dashboards");
  await expect(dashboards).toHaveAccessibleName(t.items.dashboards);
  // The tooltip opens on a hover that starts after the item rendered
  // minimized (the item is wrapped in it then): move in from outside.
  const tooltip = page.locator('[data-slot="tooltip-content"]', {
    hasText: t.items.dashboards,
  });
  await expect(async () => {
    await page.mouse.move(640, 400);
    await dashboards.hover();
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
  }).toPass();

  // The server renders the stored state: no flash of the full menu.
  const response = await page.request.get(`/workspaces/${workspaceId}`);
  expect(await response.text()).toContain('data-menu="minimized"');
  await page.reload();
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");

  // 2. The edge toggle: the arrow shows on hover and on focus.
  const edge = page.getByTestId("menu-edge-toggle");
  await expect(edge).toHaveAccessibleName(t.expandMenu);
  await edge.hover();
  await edge.click();
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  await expect.poll(() => menuCookie(page)).toBe("full");

  // 3. The shortcut, from the page (not a field): the focus is on the
  // edge toggle now.
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  await page.reload();
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  await expect.poll(() => menuCookie(page)).toBe("full");
});

test("a garbage menu cookie gives the full menu", async ({
  page,
  context,
}, testInfo) => {
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  await context.addCookies([
    { name: MENU_COOKIE, value: "sideways", url: ORIGIN },
  ]);
  await page.goto(`/workspaces/${workspaceId}`);
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  await expect(page.getByTestId("logo-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("Cmd/Ctrl+B typed in a field does not toggle the menu", async ({
  page,
}, testInfo) => {
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  await page.goto(`/workspaces/${workspaceId}/settings`);
  const field = page.getByRole("main").getByRole("textbox").first();
  await field.click();
  await page.keyboard.press("ControlOrMeta+b");
  await page.waitForTimeout(300);
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  expect(await menuCookie(page)).toBeUndefined();
  await expect(field).toBeFocused();
});

test("the Studio minimizes the menu without storing it, and still saves on Cmd/Ctrl+S", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createDashboard(page, workspaceId);
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  await expect(menu(page)).toHaveAttribute("data-menu", "full");

  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  // Forced: no toggles, and the shortcut does nothing.
  await expect(page.getByTestId("logo-toggle")).toHaveCount(0);
  await expect(page.getByTestId("menu-edge-toggle")).toHaveCount(0);
  await expect(page.getByTestId("nav-dashboards")).toHaveAttribute(
    "aria-current",
    "true",
  );

  // Every write the Studio sends.
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });
  await page
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(
    page.getByText(studio.editor.unsaved, { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  writes.length = 0;
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  await expect(
    page.getByText(studio.editor.unsaved, { exact: true }),
  ).toHaveCount(0);
  expect(await menuCookie(page)).toBeUndefined();

  // Leaving gives the user's own setting back.
  await page.getByTestId("nav-dashboards").click();
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards`,
  );
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  expect(await menuCookie(page)).toBeUndefined();
});

test("TV mode shows no shell", async ({ page }, testInfo) => {
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  const dashboardId = await createDashboard(page, workspaceId);
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
  await expect(page.locator(".slide-screen, .tv").first()).toBeVisible();
  await expect(page.getByTestId("shell")).toHaveCount(0);
  await expect(page.getByTestId("area-switcher")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the menu is a drawer behind the menu button", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    await page.goto(`/workspaces/${workspaceId}`);
    await expect(
      page.getByRole("navigation", { name: t.areasNav }),
    ).toBeVisible();
    await expect(page.getByTestId("side-nav")).toBeHidden();
    const button = page.getByTestId("menu-button");
    await expect(button).toHaveAccessibleName(t.openMenu);
    const box = await button.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const drawer = page.getByRole("dialog", {
      name: t.menuNav.replace("{area}", t.areas.build),
    });

    // Escape closes it; the focus is back on the button.
    await button.click();
    await expect(drawer).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const overview = drawer.getByTestId("nav-overview");
    await expect(overview).toHaveAttribute("aria-current", "page");
    expect((await overview.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(button).toBeFocused();

    // So does the backdrop, right of the drawer.
    await button.click();
    await expect(drawer).toBeVisible();
    await page.mouse.click(360, 600);
    await expect(drawer).toHaveCount(0);
    await expect(button).toBeFocused();

    // And choosing an entry, which opens its page.
    await button.click();
    await drawer.getByTestId("nav-goals").click();
    await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/goals`);
    await expect(drawer).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test("a role without devices:view sees no Screens", async ({
  page,
}, testInfo) => {
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  await becomeViewer(workspaceId);
  await page.goto(`/workspaces/${workspaceId}`);
  await expect(page.getByTestId("nav-overview")).toBeVisible();
  await expect(page.getByTestId("nav-screens")).toHaveCount(0);
  await page.getByTestId("area-data").click();
  await expect(page.getByTestId("nav-sources")).toBeVisible();
  // Nor what the role cannot do in the Data area.
  await expect(page.getByTestId("nav-addSource")).toHaveCount(0);
  await expect(page.getByTestId("nav-data")).toHaveCount(0);
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("a 60-character workspace name and German labels do not overflow", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    const name = "Ausgesprochen langer Workspace-Name für Überlaufprüfungen 60";
    expect(name).toHaveLength(60);
    const renamed = await page.request.patch(`/v1/workspaces/${workspaceId}`, {
      headers: { origin: ORIGIN },
      data: { name },
    });
    expect(renamed.status(), await renamed.text()).toBe(200);

    for (const path of ["", "/sources", "/team"]) {
      await page.goto(`/workspaces/${workspaceId}${path}`);
      await expect(page.getByTestId("area-switcher")).toBeVisible();
      await expectNoHorizontalOverflow(page);
      // The areas stay on one row, inside the bar.
      const tops = await page
        .getByTestId("area-switcher")
        .getByRole("link")
        .evaluateAll((links) =>
          links.map((link) => link.getBoundingClientRect().top),
        );
      expect(new Set(tops).size).toBe(1);
    }

    await page.getByTestId("menu-button").click();
    const drawer = page.getByRole("dialog", {
      name: t.menuNav.replace("{area}", t.areas.admin),
    });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(name)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const box = (await drawer.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  });
});
