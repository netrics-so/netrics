import { expect, test } from "@playwright/test";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";

// A viewer learns why actions are missing (#636): on the home page a
// short note names the role and who can change it, with a link to the
// Team page. Owners see no such note. The Connected list says it on its
// disabled Add source instead (connected-list-journey.spec.ts), the
// Dashboards list on its disabled New dashboard (spec "Decided in the
// owner's name") and a dashboard's page on its disabled Open in Studio.

function hint(locale: Locale) {
  return (locale === "de" ? workspaceDe : workspaceEn).workspace.viewerHint;
}

test("viewers see why actions are missing", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = hint(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const note = page.getByRole("note").filter({ hasText: t.text });

  // As owner: no note.
  await page.goto(`/workspaces/${workspaceId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(note).toHaveCount(0);

  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Overview", slides: [] } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;

  await becomeViewer(workspaceId);
  // The Dashboards list: the reason is on its disabled New dashboard.
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const newDashboard = page
    .getByTestId("content")
    .getByRole("button", {
      name: (locale === "de" ? dashboardsDe : dashboardsEn).dashboardsPage
        .newDashboard,
    })
    .first();
  await expect(newDashboard).toHaveAttribute("aria-disabled", "true");
  await expect(newDashboard).toHaveAccessibleDescription(t.text);
  await expect(note).toHaveCount(0);
  // A dashboard's page: the reason is on its disabled Open in Studio.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  const studio = page
    .getByTestId("content")
    .locator("header")
    .first()
    .getByRole("button", {
      name: (locale === "de" ? dashboardsDe : dashboardsEn).dashboardsPage.menu
        .studio,
    });
  await expect(studio).toHaveAttribute("aria-disabled", "true");
  await expect(studio).toHaveAccessibleDescription(t.text);
  await expect(note).toHaveCount(0);
  await page.goto(`/workspaces/${workspaceId}`);
  await expect(note).toBeVisible();
  await note.getByRole("link", { name: t.team }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}/team$`));
});
