import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { clientRendered } from "./support/client-rendered.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { seedScreens } from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";

/**
 * Deleting a dashboard (#798, #839) asks in the app's own dialog, never
 * the browser's: the focus starts on Cancel and stays in the dialog,
 * Escape cancels and gives the focus back to the menu that asked, and only
 * the dialog's Delete removes the dashboard (and leaves for Dashboards).
 */
test("deleting a dashboard confirms in the app's dialog", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const common = (de ? commonDe : commonEn).common as typeof commonEn.common;
  const list = (de ? dashboardsDe : dashboardsEn)
    .dashboardsPage as typeof dashboardsEn.dashboardsPage;
  const exact = { exact: true } as const;
  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });

  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Sales board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const stored = async () =>
    (
      await page.request.get(
        `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
      )
    ).status();

  // The dashboard page's Delete lives in its header's overflow menu.
  const more = page
    .getByTestId("content")
    .locator("header")
    .first()
    .getByRole("button", { name: list.moreActions });
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await hydrated(more);
  const remove = {
    async click() {
      await more.click();
      await page.getByRole("menuitem", { name: list.menu.delete }).click();
    },
  };
  const question = page.getByRole("alertdialog", {
    name: fill(list.deleteTitle, { name: "Sales board" }),
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    ...exact,
  });
  const confirm = question.getByRole("button", {
    name: list.deleteConfirm,
    ...exact,
  });

  // 1. The dialog opens on Cancel; Tab never leaves it; Escape cancels and
  // the focus is back on the button that asked.
  await remove.click();
  await expect(question).toBeVisible();
  await expect(cancel).toBeFocused();
  // (A modal dialog makes the page behind it inert: after its last button
  // the focus goes to the browser's own controls, then back into it.)
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press("Tab");
    // Base UI's focus guards hold the focus for a frame when Tab wraps.
    await expect
      .poll(() =>
        question.evaluate((dialog) => {
          const active = document.activeElement;
          return dialog.contains(active) || active === document.body;
        }),
      )
      .toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  // The focus is back on the menu's button, which opened the question.
  await expect(more).toBeFocused();
  expect(await stored()).toBe(200);

  // 2. Enter right after it opens answers Cancel, not Delete.
  await remove.click();
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}`,
  );
  expect(await stored()).toBe(200);

  // 3. Delete in the dialog removes the dashboard.
  await remove.click();
  await confirm.click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/dashboards`);
  expect(await stored()).toBe(404);
  expect(native).toEqual([]);
});

/** The `other` branch of a `{count, plural, …}` message, `#` as `count`. */
const otherOf = (message: string, count: number) =>
  /other \{((?:[^{}]|\{[^{}]*\})*)\}/
    .exec(message)![1]!
    .replace("#", String(count));

/**
 * Delete from the Dashboards list (stage 3, plan Task 13): a card's menu
 * asks first, saying how many screens will show nothing; after Delete the
 * card leaves the grid and the focus moves to the next card's link.
 */
test("Delete in a card's menu asks, naming the two screens that will show nothing; the card leaves the grid", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const list = (de ? dashboardsDe : dashboardsEn)
    .dashboardsPage as typeof dashboardsEn.dashboardsPage;
  const { workspaceId } = await startWorkspace(page, locale);
  // Lobby, on two screens (and one revoked screen that does not count).
  const { dashboardId } = await seedScreens(page, workspaceId);
  const other = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Sales board" } },
  );
  expect(other.status(), await other.text()).toBe(200);

  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  const grid = page.getByRole("list", { name: list.list });
  // The list's own render, not loading.tsx's skeleton streamed first.
  await clientRendered(grid);
  const lobby = grid.getByRole("article", { name: "Lobby", exact: true });
  await expect(lobby).toContainText(otherOf(list.card.onScreens, 2));
  await lobby
    .getByRole("button", { name: fill(list.menuLabel, { name: "Lobby" }) })
    .click();
  await page.getByRole("menuitem", { name: list.menu.delete }).click();
  const question = page.getByRole("alertdialog", {
    name: fill(list.deleteTitle, { name: "Lobby" }),
  });
  await expect(question).toBeVisible();
  await expect(question).toContainText(otherOf(list.deleteOnScreens, 2));
  await question
    .getByRole("button", { name: list.deleteConfirm, exact: true })
    .click();
  await expect(lobby).toHaveCount(0);
  await expect(grid.getByRole("article")).toHaveCount(1);
  await expect(
    grid.getByRole("link", { name: "Sales board", exact: true }),
  ).toBeFocused();
  expect(
    (
      await page.request.get(
        `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
      )
    ).status(),
  ).toBe(404);
});
