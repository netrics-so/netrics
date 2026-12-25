import { expect, test } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { openStudio } from "./support/studio.ts";

/**
 * The Studio on a tablet (768 px, web UI redesign, stage 5, Task 13 fix
 * round 1): opening the inspector's sheet leaves the shell where it is.
 * Before, the Studio's live region, a Page child stretched to the shell's
 * width though it is absolutely placed after the menu, made the shell 67
 * px wider than the window, and the handle's focus scrolled the menu out
 * of sight.
 */
test("at 768 px the sheet's handle leaves the shell's menu in sight", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const shell = (de ? shellDe : shellEn).shell as typeof shellEn.shell;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Tablet board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await page.setViewportSize({ width: 768, height: 1024 });
  await openStudio(page, workspaceId, dashboardId);
  const menu = page.getByRole("navigation", {
    name: shell.menuNav.replace("{area}", shell.areas.build),
  });
  await expect(menu).toBeInViewport({ ratio: 1 });
  // Nothing in the shell is wider than the window: nothing can scroll
  // it sideways (a focus, a scroll into view).
  const shellBox = page.getByTestId("shell");
  // The shell's body (the menu and the content): no wider than the window.
  const overflow = () =>
    shellBox.evaluate((element) => {
      const body = element.lastElementChild?.previousElementSibling;
      return (
        [...element.children].some(
          (child) => child.scrollWidth > element.clientWidth,
        ) || (body?.scrollWidth ?? 0) > element.clientWidth
      );
    });
  expect(await overflow()).toBe(false);
  const handle = page.getByRole("button", {
    name: studio.bar.sheetHandle,
    exact: true,
  });
  await handle.click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await handle.press("Enter");
  await expect(menu).toBeInViewport({ ratio: 1 });
  expect(await overflow()).toBe(false);
});
