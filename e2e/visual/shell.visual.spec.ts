import { expect, test, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preferences.ts";
import { ORIGIN } from "../support/origin.ts";
import { startWorkspace } from "../support/session.ts";
import {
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
 * each area, and the drawer open on phones. The page inside the content
 * container is masked: it is checked when its stage rebuilds it. Axe on
 * each state, the content container left out for the same reason. Test
 * ids and CSS locators only (the container's Firefox crashes on role
 * queries, gallery.visual.spec.ts).
 *
 * The workspace and the account are both named "Journey <locale>" by
 * startWorkspace, so names and initials are the same in every run.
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

forEachVariant({}, (v) => {
  test(`shell ${v.id}`, async ({ page, context }) => {
    const phone = v.size.name === "phone";
    await useSize(page, v);
    const { workspaceId } = await startWorkspace(page, v.locale);
    await context.addCookies([
      { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
    ]);
    await page.goto(`/workspaces/${workspaceId}`);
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
      await expect(drawer).toBeVisible();
      await expect(drawer).not.toHaveAttribute("data-starting-style");
      await rest(page, v);
      await snap(page, "shell-drawer", v, drawer);
      await expectNoA11yViolations(page, [CONTENT]);
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
    }

    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  });
});
