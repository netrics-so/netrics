import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";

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
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );

  // Every write the page sends while the question is open.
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
  writes.length = 0;
  await page
    .getByRole("button", { name: studio.editor.discard, exact: true })
    .and(page.locator(':not([data-slot="modal"] *)'))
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
  await expect(
    page.getByText(studio.editor.unsaved, { exact: true }),
  ).toBeVisible();

  // Escape cancels; the shortcut works again (it saves now).
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => writes.length).toBeGreaterThan(0);
});
