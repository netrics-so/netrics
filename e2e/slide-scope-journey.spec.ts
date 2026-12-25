import path from "node:path";
import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  chooseImageFlyout,
  imageField,
  openStudio,
  scopeSlide,
} from "./support/studio.ts";
import { installWithConnections } from "./support/store-template.ts";

const LOGO = path.join(
  import.meta.dirname,
  "..",
  "apps",
  "server",
  "src",
  "images",
  "fixtures",
  "plain.png",
);

/**
 * A slide about one app (#707): in the Studio's slide settings the editor
 * uploads a header logo for the slide and scopes it to one app of the App
 * portfolio; after saving, the slide keeps both, and its header shows the
 * slide's logo.
 */
test("a slide is scoped to one app and shows its own logo", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const slideTab = (locale === "de" ? studioDe : studioEn).studio.slideTab;
  const images = (locale === "de" ? studioDe : studioEn).studio.images;
  const common = (locale === "de" ? commonDe : commonEn).common;

  const { workspaceId } = await startWorkspace(page, locale);
  const { dashboardId, connections } = await installWithConnections(
    page,
    workspaceId,
  );
  const app = `${connections.apple}:1234567890`;
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openStudio(page, workspaceId, dashboardId);

  // The slide's settings show while no widget is selected: its logo is
  // the dashboard's until it gets its own, uploaded in Choose image.
  const logo = imageField(page, slideTab.logo);
  await expect(logo).toContainText(slideTab.dashboardLogo);
  await logo.getByRole("button", { name: images.change, exact: true }).click();
  const flyout = chooseImageFlyout(page, locale);
  const chooser = page.waitForEvent("filechooser");
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/v1/workspaces/${workspaceId}/images`) &&
      response.request().method() === "POST",
  );
  await flyout
    .getByRole("button", { name: new RegExp(images.chooseFile) })
    .click();
  await (await chooser).setFiles(LOGO);
  expect((await uploaded).status()).toBe(200);
  // The new image, as the library lists it.
  const listed = await page.request.get(
    `/v1/workspaces/${workspaceId}/images`,
    { headers: { origin: ORIGIN } },
  );
  const image = (
    (await listed.json()) as { images: { id: string; name: string }[] }
  ).images.find((entry) => entry.name === "plain.png")!;
  const imageId = image.id;
  await expect(flyout).toBeHidden();
  await expect(logo).toContainText(image.name);

  await scopeSlide(page, locale, "App", app);

  // The header of the slide shows its own logo.
  await expect(
    page.locator(`.editor-canvas .studio-logo[src*="${imageId}"]`),
  ).toBeVisible();

  await page.getByRole("button", { name: common.save, exact: true }).click();
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
        { headers: { origin: ORIGIN } },
      );
      const { dashboard } = (await response.json()) as {
        dashboard: {
          slides: { logoImageId: string | null; scope: unknown }[];
        };
      };
      return dashboard.slides[0];
    })
    .toMatchObject({
      logoImageId: imageId,
      scope: { app: { kind: "values", values: [app] } },
    });

  // The dashboard's page shows the slide with its logo.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}`);
  await expect(
    page.locator(`.studio-header .studio-logo[src*="${imageId}"]`),
  ).toBeVisible();
});
