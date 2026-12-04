import { expect, test } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import type { Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { seedApps } from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

/**
 * App Portfolio version 4 (#709), in English and German: the customer
 * creates the dashboard from the stores page and sees the overview first,
 * then one slide per app (by name), each with the app's icon in its header.
 */
test("the App portfolio shows an overview and one slide per app with its icon", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { storeTemplate: s } = catalog(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { icons } = await seedApps(workspaceId, [
    { connector: "apple", id: "1001", name: "Focus" },
    { connector: "apple", id: "1002", name: "Notes" },
    { connector: "play", id: "com.timer", name: "Timer" },
  ]);

  await page.goto(`/workspaces/${workspaceId}/dashboards/stores`);
  await page.getByRole("button", { name: s.review, exact: true }).click();
  await expect(page.getByText(s.slidesDefinition)).toBeVisible();
  await page.getByRole("button", { name: s.create }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );

  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveText([
    locale === "de" ? "Übersicht" : "Overview",
    "Focus",
    "Notes",
    "Timer",
  ]);
  // The header names the dashboard once, then the slide (#779): not
  // "App-Portfolio App-Portfolio".
  const header = page.locator(".slide-frame .studio-header");
  await expect(header.locator(".studio-header-name")).toHaveText(s.defaultName);
  await expect(header.locator(".studio-header-slide")).toHaveText(
    locale === "de" ? "Übersicht" : "Overview",
  );
  // The overview has the dashboard's header; each app slide its icon.
  for (const name of ["Focus", "Notes", "Timer"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(
      page.locator(`.slide-frame .studio-logo[src*="${icons.get(name)}"]`),
    ).toBeVisible();
  }
});

/**
 * More apps than slides: the install names the apps that appear on the
 * overview only, then opens the dashboard of 12 slides.
 */
test("the apps past the 12 slides are named at install", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { storeTemplate: s } = catalog(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const names = Array.from(
    { length: 12 },
    (_, n) => `App ${String(n + 1).padStart(2, "0")}`,
  );
  await seedApps(
    workspaceId,
    names.map((name, n) => ({ connector: "play", id: `com.app${n}`, name })),
  );

  await page.goto(`/workspaces/${workspaceId}/dashboards/stores`);
  await page.getByRole("button", { name: s.review, exact: true }).click();
  await expect(
    page.getByText(s.tooManyApps.replace("{count}", "12")),
  ).toBeVisible();
  await page.getByRole("button", { name: s.create }).click();
  await expect(
    page.getByText(s.omittedApps.replace("{apps}", "App 12")),
  ).toBeVisible();
  await page.getByRole("link", { name: s.openDashboard }).click();
  await expect(page.getByRole("tab")).toHaveCount(12);
  await expect(page.getByRole("tab").last()).toHaveText("App 11");
});
