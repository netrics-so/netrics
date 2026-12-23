import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  openStudio,
  stateText,
  studioBar,
  studioRail,
} from "./support/studio.ts";

/**
 * In the Studio, the confirmation keeps Ctrl/Cmd+S from saving behind it
 * (moved from shell-layers.spec.ts).
 */

test("Studio shortcuts do not save behind an open confirmation", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const de = locale === "de";
  const common = (de ? commonDe : commonEn).common as typeof commonEn.common;
  const studio = (de ? studioDe : studioEn).studio as typeof studioEn.studio;
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Layers board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);

  // Every write the page sends while the question is open.
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/dashboards/"))
      writes.push(`${request.method()} ${request.url()}`);
  });

  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  writes.length = 0;
  await studioBar(page)
    .getByRole("button", { name: studio.editor.discard, exact: true })
    .click();
  const question = page.getByRole("alertdialog", {
    name: studio.editor.discardConfirm,
  });
  const cancel = question.getByRole("button", {
    name: common.cancel,
    exact: true,
  });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForTimeout(500);
  expect(writes).toEqual([]);
  await expect(question).toBeVisible();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();

  // Escape cancels; the shortcut works again (it saves now).
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
});

test("Ctrl/Cmd+B in the Studio leaves the menu minimized", async ({
  page,
}, testInfo) => {
  // The Studio forces the menu minimized and the menu shortcut off, so
  // the key means nothing there; the Studio's rebuild must keep that.
  const locale = testInfo.project.name as Locale;
  const studio = (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
  const menu = page.getByTestId("shell");
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Menu board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  await expect(menu).toHaveAttribute("data-menu", "minimized");

  // An edit, so the Studio's own undo shows the keys were handled.
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+b");
  // Keys are handled in order: once the undo after it has taken effect,
  // Ctrl/Cmd+B has been heard too.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(stateText(page, locale, "saved")).toBeVisible();
  await expect(menu).toHaveAttribute("data-menu", "minimized");
});
