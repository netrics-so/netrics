import { expect, test } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { axHeadings } from "./support/headings.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { installWithConnections } from "./support/store-template.ts";

/**
 * The App portfolio dashboard under its default name (#622): its only slide
 * carries the same name, and the slide header shows it once, not as
 * "App-Portfolio App-Portfolio"; the scroll view shows it as its one
 * heading, without a slide heading repeating it.
 */
test("the app portfolio header shows its title once", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const name = (locale === "de" ? dashboardsDe : dashboardsEn).storeTemplate
    .defaultName;

  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId } = await installWithConnections(page, workspaceId, {
    name,
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);

  const header = page.locator(".studio-header");
  await expect(header.locator(".studio-header-name")).toHaveText(name);
  await expect(header.locator(".studio-header-slide")).toHaveCount(0);
  expect((await header.innerText()).split(name).length - 1).toBe(1);

  // Scroll view (phones, tablets, kiosks set to it): the scroll view
  // names the dashboard once, one level under the page's own <h1>, and
  // no section heading repeats it.
  const view = (locale === "de" ? studioDe : studioEn).dashboard;
  const scroll = page.getByRole("radio", { name: view.scrollView });
  await hydrated(scroll);
  await scroll.click();
  const surface = page.getByTestId("dashboard-surface");
  await expect(surface.getByRole("heading", { name })).toBeVisible();
  await expect(page.locator(".scroll-section-heading")).toHaveCount(0);
  await expect(surface.getByRole("heading", { name })).toHaveCount(1);
  await expect
    .poll(async () =>
      (await axHeadings(page))
        .filter((heading) => heading.name === name)
        .map((heading) => heading.level),
    )
    .toEqual([1, 2]);
});
