import { expect, test, type Page } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { appPortfolioHref } from "../apps/web/src/lib/build-links.ts";
import { PRESS_SETTLE_MS } from "../apps/web/src/lib/press-gate.ts";
import { fill, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { seedApps } from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

/**
 * Through the install wizard with its defaults (every source, every app)
 * to its Review step (plan Task 22).
 */
async function toReview(
  page: Page,
  workspaceId: string,
  i: typeof dashboardsEn.storeInstall,
) {
  const next = page.getByRole("button", {
    name: i.footer.continue,
    exact: true,
  });
  await gotoReady(page, appPortfolioHref(workspaceId), next);
  for (const step of ["scope", "products", "review"]) {
    await next.click();
    await expect(page).toHaveURL(new RegExp(`\\?step=${step}$`));
    await expect(page.getByTestId("store-install")).toHaveAttribute(
      "data-step",
      step,
    );
    // The person reads the step before its action (usePressGate).
    if (step === "products" || step === "review")
      await page.waitForTimeout(PRESS_SETTLE_MS);
  }
}

/**
 * App Portfolio version 4 (#709), in English and German: the customer
 * creates the dashboard with the install wizard and sees the overview first,
 * then one slide per app (by name), each with the app's icon in its header.
 */
test("the App portfolio shows an overview and one slide per app with its icon", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { storeTemplate: s, storeInstall: i } = catalog(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { icons } = await seedApps(workspaceId, [
    { connector: "apple", id: "1001", name: "Focus" },
    { connector: "apple", id: "1002", name: "Notes" },
    { connector: "play", id: "com.timer", name: "Timer" },
  ]);

  await toReview(page, workspaceId, i);
  await page.getByText(i.review.definitions).click();
  await expect(page.getByText(i.definitions.slides)).toBeVisible();
  await page.getByRole("button", { name: i.footer.create }).click();
  // Done: every app has its slide, so nothing is named.
  await expect(page.getByText(i.done.omitted.split("{")[0]!)).toHaveCount(0);
  await page.getByRole("link", { name: i.done.open }).click();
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
  // The shown slide: the panel of the selected slide tab.
  const header = page.getByRole("tabpanel").locator(".studio-header");
  await expect(header.locator(".studio-header-name")).toHaveText(s.defaultName);
  await expect(header.locator(".studio-header-slide")).toHaveText(
    locale === "de" ? "Übersicht" : "Overview",
  );
  // The overview has the dashboard's header; each app slide its icon.
  for (const name of ["Focus", "Notes", "Timer"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(
      page
        .getByRole("tabpanel")
        .locator(`.studio-logo[src*="${icons.get(name)}"]`),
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
  const { storeInstall: i } = catalog(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const names = Array.from(
    { length: 12 },
    (_, n) => `App ${String(n + 1).padStart(2, "0")}`,
  );
  await seedApps(
    workspaceId,
    names.map((name, n) => ({ connector: "play", id: `com.app${n}`, name })),
  );

  await toReview(page, workspaceId, i);
  // A warning, not an error: Create stays available.
  await expect(
    page.getByText(fill(i.review.tooManyApps, { count: 12 })),
  ).toBeVisible();
  await page.getByRole("button", { name: i.footer.create }).click();
  await expect(
    page.getByText(fill(i.done.omitted, { apps: "App 12" })),
  ).toBeVisible();
  await page.getByRole("link", { name: i.done.open }).click();
  await expect(page.getByRole("tab")).toHaveCount(12);
  await expect(page.getByRole("tab").last()).toHaveText("App 11");
});
