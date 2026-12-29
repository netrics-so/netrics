import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { chooseImageFlyout, imageField, openStudio } from "./support/studio.ts";

/**
 * The Studio on a tablet (768 px): opening the inspector's sheet leaves the shell where it is.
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

/** Waits until `region` runs no transition (a sheet done changing height). */
async function settled(region: Locator) {
  await expect
    .poll(() =>
      region.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: false })
            .filter((animation) => animation.playState === "running").length,
      ),
    )
    .toBe(0);
}

/**
 * The tablet sheet behind Choose image (stage 5's open line): its scroll
 * differed from run to run in the visual suite. The cause: a click on
 * "Change" scrolls it into sight, and when the click comes while the
 * sheet still grows to half (its 250 ms height transition after the
 * handle), how far it scrolls depends on how far the sheet has grown.
 * Opening, choosing in and closing Choose image never move it: the sheet
 * stays where it was, and the focus goes back to Change.
 */
test("at 768 px Choose image leaves the sheet's scroll where it was", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Tablet board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const picture = await page.request.post(
    `/v1/workspaces/${workspaceId}/images`,
    {
      headers: {
        origin: ORIGIN,
        "content-type": "image/png",
        "x-netrics-image-name": "Wall.png",
      },
      data: readFileSync(
        path.join(
          import.meta.dirname,
          "..",
          "apps/server/src/images/fixtures/plain.png",
        ),
      ),
    },
  );
  expect(picture.status(), await picture.text()).toBe(200);
  await page.setViewportSize({ width: 768, height: 1024 });
  await openStudio(page, workspaceId, dashboardId);

  const sheet = page.getByRole("complementary", {
    name: studio.editor.inspector,
    exact: true,
  });
  const handle = page.getByRole("button", {
    name: studio.bar.sheetHandle,
    exact: true,
  });
  await handle.click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  await settled(sheet);
  const change = imageField(page, studio.slideTab.background).getByRole(
    "button",
    { name: studio.images.change, exact: true },
  );
  await change.scrollIntoViewIfNeeded();
  const top = async () => (await change.boundingBox())!.y;
  const before = await top();

  // Choose the image: the flyout closes, the focus is on Change again,
  // and the sheet has not moved.
  await change.click();
  const flyout = chooseImageFlyout(page, locale);
  await expect(flyout).toBeVisible();
  await flyout.getByRole("button", { name: "Wall.png", exact: true }).click();
  await expect(flyout).toBeHidden();
  await expect(change).toBeFocused();
  await settled(sheet);
  expect(await top()).toBe(before);

  // Opened again and closed by Escape: the same.
  await change.click();
  await expect(flyout).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await expect(change).toBeFocused();
  await settled(sheet);
  expect(await top()).toBe(before);
});
