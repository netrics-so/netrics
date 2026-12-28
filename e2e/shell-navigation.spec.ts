import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { MENU_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { shortcutReady } from "./support/shortcuts.ts";
import {
  openStudio,
  stateText,
  studioBar,
  studioRail,
} from "./support/studio.ts";
import { becomeViewer } from "./support/viewer.ts";
import { gotoReady } from "./support/ready.ts";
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
  await gotoReady(page, base);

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
  // The current item is raised (shadow-raised: 0 1px 3px 0 and
  // 0 1px 2px -1px), beside its ring.
  expect(
    await page
      .getByTestId("nav-overview")
      .evaluate((item) => getComputedStyle(item).boxShadow),
  ).toContain("0px 1px 3px 0px");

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

  // Sync health is a page of its own and marks its item (not Connected).
  await page.getByTestId("area-data").click();
  await page.getByTestId("nav-syncHealth").click();
  await expect(page).toHaveURL(`${ORIGIN}${base}/sync`);
  await expect(page.getByTestId("nav-syncHealth")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByTestId("nav-sources")).not.toHaveAttribute(
    "aria-current",
  );

  // A page below an item marks the item, not as its page.
  const dashboardId = await createDashboard(page, workspaceId);
  await gotoReady(page, `${base}/dashboards/${dashboardId}`);
  await expect(page.getByTestId("nav-dashboards")).toHaveAttribute(
    "aria-current",
    "true",
  );

  // Templates is its own index; the template pages below Dashboards mark
  // it, not Dashboards.
  await page.getByTestId("area-build").click();
  await page.getByTestId("nav-templates").click();
  await expect(page).toHaveURL(`${ORIGIN}${base}/templates`);
  await expect(page.getByTestId("nav-templates")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await gotoReady(page, `${base}/dashboards/stores`);
  await expect(page.getByTestId("nav-templates")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByTestId("nav-dashboards")).not.toHaveAttribute(
    "aria-current",
  );
});

test("the menu toggles by the logo, the edge and Cmd/Ctrl+B, and a reload keeps it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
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

  // 2. The edge toggle: its line and arrow show on hover and on keyboard
  // focus only.
  const edge = page.getByTestId("menu-edge-toggle");
  await expect(edge).toHaveAccessibleName(t.expandMenu);
  const shown = () =>
    edge.evaluate((button) => ({
      line: getComputedStyle(button, "::before").opacity,
      arrow: getComputedStyle(button.querySelector("span")!).opacity,
    }));
  await page.mouse.move(640, 400);
  await expect.poll(shown).toEqual({ line: "0", arrow: "0" });
  await edge.hover();
  await expect.poll(shown).toEqual({ line: "0.15", arrow: "1" });
  await page.mouse.move(640, 400);
  await expect.poll(shown).toEqual({ line: "0", arrow: "0" });
  // Keyboard focus: away and back with Tab.
  await edge.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(edge).toBeFocused();
  await expect.poll(shown).toEqual({ line: "0.15", arrow: "1" });
  await edge.click();
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  await expect.poll(() => menuCookie(page)).toBe("full");

  // 3. The shortcut, from the page (not a field): the focus is on the
  // edge toggle now.
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  await page.reload();
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  await shortcutReady(page, "menu");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  await expect.poll(() => menuCookie(page)).toBe("full");
});

test("a focused menu item keeps the focus when Cmd/Ctrl+B toggles the menu", async ({
  page,
}, testInfo) => {
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  await gotoReady(page, `/workspaces/${workspaceId}`);
  await shortcutReady(page, "menu");
  const goals = page.getByTestId("nav-goals");
  // By keyboard, as someone using the shortcut would.
  await page.getByTestId("nav-themes").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(goals).toBeFocused();
  await goals.evaluate((link) => {
    (link as HTMLElement & { __mark?: boolean }).__mark = true;
  });
  for (const state of ["minimized", "full", "minimized"]) {
    await page.keyboard.press("ControlOrMeta+b");
    await expect(menu(page)).toHaveAttribute("data-menu", state);
    await expect(goals).toBeFocused();
    // The same element, not a new one in its place.
    expect(
      await goals.evaluate(
        (link) => (link as HTMLElement & { __mark?: boolean }).__mark,
      ),
    ).toBe(true);
  }
});

/**
 * Presses `keys` and waits until the page has handled the last key's
 * press and drawn twice since: a press that changes nothing shows so by
 * then (the app handles a key at once and React renders a discrete
 * event's update before the next frame). A condition, not a fixed wait.
 */
async function pressHandled(page: Page, keys: string) {
  const key = keys.split("+").at(-1)!;
  await page.evaluate((key) => {
    const w = window as unknown as { keyDrawn?: boolean };
    w.keyDrawn = false;
    const heard = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key.toLowerCase()) return;
      window.removeEventListener("keydown", heard, true);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          w.keyDrawn = true;
        }),
      );
    };
    // Capture on the window: heard whatever the page does with the key.
    window.addEventListener("keydown", heard, true);
  }, key);
  await page.keyboard.press(keys);
  await page.waitForFunction(
    () => (window as unknown as { keyDrawn?: boolean }).keyDrawn === true,
  );
}

test("Cmd/Ctrl+B does nothing behind a native modal dialog", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // The Data editors ask in a Modal of the layer stack now; the legacy
  // pages (the Studio, a store update's review) still open native
  // <dialog>s with showModal(). One of those, opened on a plain page.
  await gotoReady(page, `/workspaces/${workspaceId}/data`);
  await page.evaluate((title) => {
    const native = document.createElement("dialog");
    native.setAttribute("aria-label", title);
    native.textContent = title;
    document.body.append(native);
    native.showModal();
  }, t.title);
  const dialog = page.getByRole("dialog", { name: t.title });
  await expect(dialog).toBeVisible();
  expect(
    await page.evaluate(() => document.querySelector("dialog:modal") !== null),
  ).toBe(true);
  // The shortcut listens (else this would pass for the wrong reason).
  await shortcutReady(page, "menu");
  await pressHandled(page, "ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "full");
  expect(await menuCookie(page)).toBeUndefined();
  await expect(dialog).toBeVisible();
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
  await gotoReady(page, `/workspaces/${workspaceId}`);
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
  await gotoReady(page, `/workspaces/${workspaceId}/settings`);
  // The shortcut listens (else this would pass for the wrong reason).
  await shortcutReady(page, "menu");
  const field = page.getByRole("main").getByRole("textbox").first();
  await field.click();
  await pressHandled(page, "ControlOrMeta+b");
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
  const common = (locale === "de" ? commonDe : commonEn)
    .common as typeof commonEn.common;
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createDashboard(page, workspaceId);
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  await expect(menu(page)).toHaveAttribute("data-menu", "full");

  await openStudio(page, workspaceId, dashboardId);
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
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+b");
  await expect(menu(page)).toHaveAttribute("data-menu", "minimized");
  // The save's answer is held, so its in-flight moment is certain.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    `**/v1/workspaces/${workspaceId}/dashboards/**`,
    async (route) => {
      if (route.request().method() !== "GET") await held;
      await route.fallback();
    },
  );
  writes.length = 0;
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  await expect(stateText(page, locale, "saving")).toBeVisible();
  await expect(
    studioBar(page).getByRole("button", { name: common.save, exact: true }),
  ).toHaveAttribute("aria-disabled", "true");
  expect(await menuCookie(page)).toBeUndefined();
  // While the save is in flight the changes are not saved yet: leaving
  // asks (the save finishes on its own), and Stay keeps the Studio (the CI
  // failure was the test clicking here and waiting for the URL behind
  // this question).
  await page.getByTestId("nav-dashboards").click();
  const leave = page.getByRole("alertdialog", {
    name: studio.session.leaveSaving,
  });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay, exact: true }).click();
  await expect(leave).toHaveCount(0);
  release();
  // Saved: leaving goes straight on.
  await expect(stateText(page, locale, "saved")).toBeVisible();
  await page.unroute(`**/v1/workspaces/${workspaceId}/dashboards/**`);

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
    await gotoReady(page, `/workspaces/${workspaceId}`);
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
  await gotoReady(page, `/workspaces/${workspaceId}`);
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
      await gotoReady(page, `/workspaces/${workspaceId}${path}`);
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
    await expect(drawer.getByTestId("workspace-switcher-name")).toHaveText(
      name,
    );
    await expectNoHorizontalOverflow(page);
    const box = (await drawer.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  });
});

test("the first Tab stop skips to the content", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  // The Overview streams in after its skeleton (loading.tsx): the content
  // has something to Tab to once its New dashboard is there (the
  // skeleton has an h1 too, nothing to Tab to).
  await expect(
    page
      .getByTestId("content")
      .getByTestId("new-dashboard")
      .filter({ visible: true }),
  ).toBeVisible();
  const skip = page.getByTestId("skip-link");
  // Out of sight until it has the keyboard focus.
  await expect(skip).toHaveCSS("opacity", "0");
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toHaveText(text(locale).skipToContent);
  await expect(skip).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("content")).toBeFocused();
  // The next Tab goes on inside the content, not back to the top bar.
  await page.keyboard.press("Tab");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getElementById("main")?.contains(document.activeElement) ??
          false,
      ),
    )
    .toBe(true);
});
