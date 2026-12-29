import { expect, test } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import {
  installWithConnections,
  templateRecords,
} from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

/**
 * Changing the apps of an installed store template (11E), in English and
 * German: from the dashboard, the customer adds a connection and removes
 * another without connecting anything again, reviews the scope plan (the
 * removed connection's preparations are a choice, nothing else asks), and
 * applies it as drafts; the removed preparations are detached, not deleted.
 */
test("a customer adds and removes a store connection of a template dashboard", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const {
    installedPortfolio: p,
    storeUpdate: u,
    dashboardsPage: list,
  } = catalog(locale);
  const name = "App portfolio";

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, dashboardId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  const before = await templateRecords(workspaceId, requestId);
  const scopeOf = async () => {
    const response = await page.request.get(
      `/v1/workspaces/${workspaceId}/dashboard-templates/stores/installs/${requestId}/scope`,
    );
    expect(response.status()).toBe(200);
    return (await response.json()) as { connections: string[] };
  };

  // 1. The dashboard's header menu links to changing its apps: the
  // installed App Portfolio's page, on its Apps tab.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  const more = page
    .getByTestId("content")
    .locator("header")
    .first()
    .getByRole("button", { name: list.moreActions });
  await hydrated(more);
  await more.click();
  await page.getByRole("menuitem", { name: u.changeApps }).click();
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/stores?install=${requestId}`,
  );
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: p.tabsLabel })
      .getByRole("link", { name: p.tabs.apps }),
  ).toHaveAttribute("aria-current", "page");

  // 2. Its connections are chosen; one is added, one removed.
  const box = (connection: string) =>
    page.getByRole("checkbox", { name: new RegExp(connection) });
  await expect(box("Apple team")).toBeChecked();
  // A readable column (720 px), not the window's width.
  const sources = await page
    .getByRole("group", { name: catalog(locale).storeInstall.sources.label })
    .boundingBox();
  expect(sources!.width).toBeLessThanOrEqual(720);
  await expect(box("Play account")).toBeChecked();
  await expect(box("Second Play")).not.toBeChecked();
  // No product links here: the install page links products on its own.
  await expect(
    page.getByRole("button", {
      name: catalog(locale).storeInstall.products.add,
    }),
  ).toHaveCount(0);
  await hydrated(box("Second Play"));
  await box("Second Play").check();
  await box("Play account").uncheck();
  await page.getByRole("button", { name: p.apps.review }).click();

  // 3. The plan: only the removed connection's preparations ask.
  await expect(
    page.getByRole("heading", { name: p.apps.reviewTitle }),
  ).toBeVisible();
  await expect(page.getByText(u.why.scopeRemoval).first()).toBeVisible();
  await expect(page.getByText(u.why.both)).toHaveCount(0);
  const apply = page.getByRole("button", { name: u.apply });
  await expect(apply).toBeDisabled();
  // Removing and keeping both detach: one acknowledgement per preparation.
  await expect(page.getByRole("radio")).toHaveCount(0);
  const detach = await page.getByRole("checkbox", { name: u.detach }).all();
  expect(detach.length).toBeGreaterThan(0);
  for (const box of detach) await box.check();
  await expect(apply).toBeEnabled();
  // Nothing changed before applying.
  expect(await scopeOf()).toEqual(
    expect.objectContaining({
      connections: [connections.apple, connections.play].sort(),
    }),
  );
  await apply.click();

  // 4. Applied as drafts: the update page shows the drafts to publish.
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
  await expect(
    page.getByRole("heading", { name: u.steps.publish }),
  ).toBeVisible();
  expect((await scopeOf()).connections).toEqual(
    [connections.apple, connections.second].sort(),
  );
  const after = await templateRecords(workspaceId, requestId);
  const removed = after.filter((record) =>
    record.key.startsWith(`preparation:source:${connections.play}:`),
  );
  expect(removed.length).toBeGreaterThan(0);
  for (const record of removed) {
    expect(record.detached).toBe(true);
    // Kept, as the same record the install created.
    expect(before.map((b) => b.recordId)).toContain(record.recordId);
    const response = await page.request.get(
      `/v1/workspaces/${workspaceId}/data/preparations/${record.recordId}`,
    );
    expect(response.status()).toBe(200);
  }
  expect(
    after.some((record) =>
      record.key.startsWith(`preparation:source:${connections.second}:`),
    ),
  ).toBe(true);
});
