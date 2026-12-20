import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { BREAKPOINTS } from "../../packages/ui/src/lib/breakpoints.ts";
import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { ORIGIN } from "../support/origin.ts";
import { startWorkspace } from "../support/session.ts";
import { ownerUrl } from "../support/store-template.ts";
import {
  expectLayerOpen,
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  forEachVariant,
  snap,
  useSize,
  type Variant,
} from "./variants.ts";

/**
 * The shell's chrome (ADR 0033, spec "Testing") in every size, language
 * and theme, on a new workspace's Overview: menu full, menu minimized,
 * each area, the drawer open on phones, the three menus open: the
 * workspace switcher (in the drawer on phones), the account menu and the
 * bell, and the command palette (nothing typed, results, no result). The workspace has a project and a source that needs attention, so
 * the switcher lists projects and the bell has its dot and a row. The page inside the content
 * container is masked: it is checked when its stage rebuilds it. Axe on
 * each state, the content container left out for the same reason. Test
 * ids and CSS locators only (the container's Firefox crashes on role
 * queries, gallery.visual.spec.ts).
 *
 * The workspace and the account are both named "Journey <locale>" by
 * startWorkspace, so names and initials are the same in every run.
 *
 * The search pill's notifications are checked on the gallery's
 * notifications section (its own provider and trigger buttons): the pill
 * at rest and with a success, an error and progress from the compact
 * breakpoint up, the bar at the bottom below it. The page's clock is
 * Playwright's and stands still from just before each notice until its
 * snapshot is taken, so neither the notice's own time nor the "Sync all"
 * demo (progress turning into success after 8 s) can change the picture;
 * it runs again for axe, while the pointer rests on the notice, which
 * holds its time (no hover style).
 */
const CONTENT = '[data-testid="content"]';

/** The pointer off the chrome: no hover state in the picture. */
async function rest(page: Page, v: Variant) {
  await page.mouse.move(v.size.width - 2, v.size.height - 2);
}

async function snapShell(page: Page, name: string, v: Variant) {
  await rest(page, v);
  await snap(page, name, v, undefined, [page.getByTestId("content")]);
  await expectNoA11yViolations(page, [CONTENT]);
}

/** One project and one failing source, the same in every run. */
async function seedMenus(page: Page, workspaceId: string) {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/projects`,
    { headers: { origin: ORIGIN }, data: { name: "Marketing" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'railway', 'Railway apps', false,
        ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
      returning id`;
    await sql`
      insert into connection_state
        (connection_id, workspace_id, next_due_at, auth_state)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years',
        'auth_failed')`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Opens a menu's popover and snaps the popover itself (the content mask
 * would paint over it where it overlaps the page), runs axe on the whole
 * page with it open, closes it with Escape.
 */
async function snapMenu(
  page: Page,
  v: Variant,
  name: string,
  trigger: Locator,
  popoverId: string,
) {
  await trigger.click();
  const popover = page.getByTestId(popoverId);
  await expectLayerOpen(popover);
  await expect
    .poll(() => popover.evaluate((element) => getComputedStyle(element).scale))
    .toMatch(/^(1|none)$/);
  await rest(page, v);
  await snap(page, name, v, popover);
  await expectNoA11yViolations(page, [CONTENT]);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.blur();
}

/**
 * The palette, opened from the pill's magnifier: with nothing typed
 * (pages and actions; a new browser has no recent items), with results
 * ("dash": a page and an action) once the workspace's lists are in, and
 * with no result. Each snapped on its own card, axe with it open; Escape
 * closes it and the focus is back on the magnifier.
 */
async function snapPalette(page: Page, v: Variant) {
  const opener = page.getByTestId("search-open");
  await opener.click();
  const palette = page.getByTestId("command-palette");
  await expectLayerOpen(palette);
  await expect
    .poll(() => palette.evaluate((element) => getComputedStyle(element).scale))
    .toMatch(/^(1|none)$/);
  const field = palette.locator('[data-slot="command-input"]');
  await expect(field).toBeFocused();
  // The workspace's lists are in (the source is found by name).
  await field.fill("railway");
  await expect(palette.locator('[data-value^="sources:"]')).toHaveCount(1);
  for (const [name, query] of [
    ["palette-empty", ""],
    ["palette-results", "dash"],
    ["palette-none", "qqqq"],
  ] as const) {
    await field.fill(query);
    await expect(palette.locator('[data-slot="command-loading"]')).toHaveCount(
      0,
    );
    if (query === "qqqq") {
      await expect(palette.locator('[data-slot="command-empty"]')).toHaveCount(
        1,
      );
    } else {
      await expect(
        palette.locator('[role="option"][aria-selected="true"]'),
      ).toHaveCount(1);
    }
    await rest(page, v);
    await snap(page, name, v, palette);
    await expectNoA11yViolations(page, [CONTENT]);
  }
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.blur();
}

forEachVariant({}, (v) => {
  test(`shell ${v.id}`, async ({ page, context }) => {
    const phone = v.size.name === "phone";
    await useSize(page, v);
    const { workspaceId } = await startWorkspace(page, v.locale);
    await seedMenus(page, workspaceId);
    await context.addCookies([
      { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
    ]);
    await page.goto(`/workspaces/${workspaceId}`);
    // The Overview streams in after its skeleton: the shell is snapped
    // over the page itself, which shows at the edges of the open layers
    // and changes how Chromium draws their text (#1313: the layers are to
    // open over a fixed page instead). Its New dashboard says it has
    // arrived (the skeleton has an h1 too).
    await expect(
      page
        .getByTestId("content")
        .getByTestId("new-dashboard")
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
    const shell = page.getByTestId("shell");
    await expect(shell).toHaveAttribute("data-menu", "full");
    await expect(page.getByTestId("area-build")).toHaveAttribute(
      "aria-current",
      "true",
    );

    // Build, the menu full.
    await snapShell(page, "shell-full", v);

    // The command palette: nothing typed, results, no result.
    await snapPalette(page, v);

    // The account menu and the bell, open (the switcher below).
    await snapMenu(
      page,
      v,
      "shell-account-open",
      page.getByTestId("account-menu"),
      "account-menu-popover",
    );
    await snapMenu(
      page,
      v,
      "shell-bell-open",
      page.getByTestId("bell"),
      "bell-popover",
    );
    if (!phone) {
      await snapMenu(
        page,
        v,
        "shell-switcher-open",
        page.getByTestId("workspace-switcher"),
        "workspace-switcher-popover",
      );
    }

    // The menu minimized (beside the content from the phone breakpoint up).
    if (!phone) {
      await page.getByTestId("logo-toggle").click();
      await expect(shell).toHaveAttribute("data-menu", "minimized");
      await snapShell(page, "shell-minimized", v);
      await page.getByTestId("logo-toggle").click();
      await expect(shell).toHaveAttribute("data-menu", "full");
    }

    // The other areas.
    for (const area of ["data", "admin"] as const) {
      await page.getByTestId(`area-${area}`).click();
      await expect(page.getByTestId(`area-${area}`)).toHaveAttribute(
        "aria-current",
        "true",
      );
      await page.waitForLoadState("networkidle");
      await snapShell(page, `shell-area-${area}`, v);
    }

    // Phones: the drawer, open over the dimmed page.
    if (phone) {
      await page.getByTestId("menu-button").click();
      const drawer = page.locator('[data-slot="drawer"]');
      await expectLayerOpen(drawer);
      await rest(page, v);
      await snap(page, "shell-drawer", v, drawer);
      await expectNoA11yViolations(page, [CONTENT]);
      // Its own workspace switcher, open above it.
      await snapMenu(
        page,
        v,
        "shell-switcher-open",
        drawer.getByTestId("workspace-switcher"),
        "workspace-switcher-popover",
      );
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
    }

    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
});

forEachVariant({}, (v) => {
  test(`notifications ${v.id}`, async ({ page }) => {
    const wide = v.size.width >= BREAKPOINTS.compact;
    await useSize(page, v);
    await page.clock.install();
    const response = await page.goto(
      `/gallery?theme=${v.theme}&locale=${v.locale}`,
    );
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
    /**
     * Stops the page's time (a second ahead, firing what is due). Under
     * load more than that second can pass between reading the time and
     * pausing, which Playwright refuses; then it reads the time again.
     */
    const pause = async () => {
      for (let attempt = 0; ; attempt += 1) {
        const at = (await page.evaluate(() => Date.now())) + 1000;
        try {
          await page.clock.pauseAt(at);
          return;
        } catch (error) {
          if (attempt >= 2 || !String(error).includes("to the past")) {
            throw error;
          }
        }
      }
    };
    // Every gallery section after this one (checked in
    // gallery.visual.spec.ts) is hidden, without moving anything: the
    // phone's bar is fixed over the page and its rounded edges show what
    // lies behind it, which must stay the empty page, as when this was
    // the last section; and the axe runs here stay short. Any section
    // added below Notifications is covered without listing it here.
    await page.getByTestId("gallery-notifications").evaluate((own) => {
      const sections = document.querySelectorAll<HTMLElement>(
        'section[data-testid^="gallery-"]',
      );
      for (const section of sections)
        if (
          own.compareDocumentPosition(section) &
            Node.DOCUMENT_POSITION_FOLLOWING &&
          !own.contains(section)
        )
          section.style.visibility = "hidden";
    });
    const strip = page.getByTestId("gallery-notifications-bar");
    await strip.scrollIntoViewIfNeeded();
    const pill = page.getByTestId("search-pill");
    const bottom = page.getByTestId("bottom-notice").getByTestId("notice");
    await expect(pill).toHaveAttribute("data-state", "rest");

    if (wide) {
      // The shortcut hint (⌘K or Ctrl+K) is written only after hydration
      // (useShortcutLabel); under load the picture was once taken first.
      // A count, not toBeVisible: in the container's Firefox the
      // visibility check here made the later axe run crash the page.
      await expect(pill.locator('[data-slot="kbd"]')).toHaveCount(1);
      await rest(page, v);
      await snap(page, "notice-rest", v, strip);
    }
    const states = wide
      ? [
          ["notice-success", "success", "success"],
          ["notice-error", "error", "error"],
          ["notice-progress", "sync", "progress"],
        ]
      : [
          ["notice-bar-success", "success", "success"],
          ["notice-bar-error", "error", "error"],
        ];
    for (const [name, trigger, kind] of states) {
      await pause();
      await page.getByTestId(`notify-${trigger}`).click();
      const shown = wide ? pill : bottom;
      await expect(shown).toHaveAttribute("data-kind", kind!);
      // On the notice: it holds its time once the clock runs again.
      await shown.hover();
      await snap(page, name!, v, wide ? strip : bottom);
      // Axe needs the page's timers.
      await page.clock.resume();
      await expectNoA11yViolations(page);
      // Dismiss it, if it is still there. The hover hold lasts only while
      // the pointer is on the notice, and axe scrolls the page under the
      // pointer (the pill here sits in the page, not fixed): on a long
      // page the notice can run out during the axe run, and a press on
      // the pill at rest opens the command palette instead. The clock
      // stands still between looking and pressing.
      await pause();
      if ((await shown.getAttribute("data-state")) !== "rest")
        await shown.click();
      await page.clock.resume();
      await expect(shown).toHaveAttribute("data-state", "rest");
    }
  });
});
