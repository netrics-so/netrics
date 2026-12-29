import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { ORIGIN } from "../support/origin.ts";
import { checkAreaPage } from "./area-page.ts";
import type { StudioSeed } from "./studio-seed.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import {
  chooseImageFlyout,
  imageField,
  openInspectorTab,
} from "../support/studio.ts";
import { pageVariants, type Variant } from "./variants.ts";

/*
 * The rebuilt inspector: nothing
 * selected (the slide inspector on its Slide tab), a metric widget's
 * Layout tab, and the Choose image flyout over the Studio. A region state
 * snaps the inspector (the sheet at tablet, on the sheet's rule: peek with
 * nothing selected, half with a widget); the layer snaps the window with
 * the Studio behind it.
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** axe leaves out the dashboard surfaces. */
const AXE_EXCLUDE = SURFACE_AXE_EXCLUDE;

/**
 * The inspector as its region shows it: the docked pane, or at tablet the
 * sheet with its handle and title.
 */
const inspectorRegion = (page: Page, v: Variant) =>
  page.getByRole("complementary", {
    name: studio(v).editor.inspector,
    exact: true,
  });

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

test.describe("studio-slide-tab", () => {
  studioVariants((v) => {
    test(`studio-slide-tab ${v.id}`, async ({ page }) => {
      await openStudioState(page, v);
      await expect(
        page
          .locator(INSPECTOR)
          .getByRole("tab", { name: studio(v).inspector.slide, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-slide-tab", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-layout-tab", () => {
  studioVariants((v) => {
    test(`studio-layout-tab ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "metric" });
      await openInspectorTab(page, v.locale, "layout");
      // The tab it left hides once its exit has run (Base UI's panels
      // wait for the end of their transition), on the paused clock too.
      await page.clock.runFor(500);
      await expect(
        page.locator(INSPECTOR).getByRole("combobox", {
          name: studio(v).widgetPanel.type,
          exact: true,
        }),
      ).toBeHidden();
      await expect(
        page.locator(INSPECTOR).getByRole("spinbutton", {
          name: studio(v).inspector.column,
          exact: true,
        }),
      ).toBeVisible();
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-layout-tab", v, {
        window: true,
        target: inspectorRegion(page, v),
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

/** The library a state shows: three images, the last (newest) then used. */
const LIBRARY = [
  { name: "Office.jpg", file: "plain.jpg", type: "image/jpeg" },
  { name: "Wall chart.png", file: "plain.png", type: "image/png" },
  {
    name: "Lobby screen background with a long name.webp",
    file: "lossless.webp",
    type: "image/webp",
  },
] as const;

const FIXTURES = path.join(
  import.meta.dirname,
  "..",
  "..",
  "apps",
  "server",
  "src",
  "images",
  "fixtures",
);

/**
 * Fills the workspace's library before the Studio opens (in a fixed
 * order) and answers its app icons with one app, so the flyout shows its
 * tiles, the chosen one, Delete and the icons row.
 */
async function withLibrary(page: Page, seeded: StudioSeed) {
  for (const image of LIBRARY) {
    const response = await page.request.post(
      `/v1/workspaces/${seeded.workspaceId}/images`,
      {
        headers: {
          origin: ORIGIN,
          "content-type": image.type,
          "x-netrics-image-name": encodeURIComponent(image.name),
        },
        data: readFileSync(path.join(FIXTURES, image.file)),
      },
    );
    expect(response.status(), await response.text()).toBe(200);
  }
  await page.route("**/resource-icons", (route) =>
    route.fulfill({
      json: {
        resources: [
          {
            connectionId: "00000000-0000-4000-8000-0000000000a1",
            connectionName: "App Store",
            resourceId: "1234567890",
            name: "Wurfel",
            kind: "app",
            image: null,
          },
        ],
      },
    }),
  );
}

/** Opens Choose image from the Background (the sheet opened on a tablet). */
async function openChooseImage(page: Page, v: Variant) {
  const t = studio(v);
  if (v.size.name === "tablet") {
    const handle = page.getByRole("button", {
      name: t.bar.sheetHandle,
      exact: true,
    });
    if ((await handle.getAttribute("aria-expanded")) !== "true") {
      await handle.click();
      // The sheet grows to half (a 250 ms height transition): a click on
      // Change before it is done scrolls the sheet by how far it has
      // grown (studio-sheet-scroll.spec.ts).
      await expect
        .poll(() =>
          inspectorRegion(page, v).evaluate(
            (element) =>
              element
                .getAnimations()
                .filter((animation) => animation.playState === "running")
                .length,
          ),
        )
        .toBe(0);
    }
  }
  await imageField(page, t.slideTab.background)
    .getByRole("button", { name: t.images.change, exact: true })
    .click();
  const flyout = chooseImageFlyout(page, v.locale);
  await expect(flyout).toBeVisible();
  return flyout;
}

/** The picture of the layer over the Studio, with its axe check. */
async function snapLayer(
  page: Page,
  v: Variant,
  name: string,
  flyout: Locator,
) {
  await resumeForChecks(page, v);
  await checkAreaPage(page, name, v, {
    layer: flyout,
    target: flyout,
    mask: studioMasks(page),
    axeExclude: AXE_EXCLUDE,
  });
}

test.describe("studio-choose-image", () => {
  studioVariants((v) => {
    test(`studio-choose-image ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, {}, (seeded) => withLibrary(page, seeded));
      // The newest image (the library's first tile) becomes the
      // background: chosen and in use, in sight at the top of the grid.
      let flyout = await openChooseImage(page, v);
      await flyout
        .getByRole("button", { name: LIBRARY[2].name, exact: true })
        .click();
      await expect(flyout).toBeHidden();
      // Behind the layer at tablet the sheet shows. Its scroll differed
      // from run to run: the click on Change scrolled the sheet while it
      // still grew (openChooseImage now waits); closing and opening
      // Choose image never move it (studio-sheet-scroll.spec.ts). The
      // pictures were taken with the field at the sheet's top, so it is
      // still put there, through a handle taken while it is not yet
      // inert.
      const background =
        v.size.name === "tablet"
          ? await imageField(
              page,
              studio(v).slideTab.background,
            ).elementHandle()
          : null;
      flyout = await openChooseImage(page, v);
      await expect(
        flyout.getByRole("button", { name: LIBRARY[2].name, exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        flyout.getByRole("button", { name: "Wurfel", exact: true }),
      ).toBeVisible();
      await background?.evaluate((field) =>
        field.scrollIntoView({ block: "start" }),
      );
      await snapLayer(page, v, "studio-choose-image", flyout);
    });
  });
});

test.describe("studio-choose-image-empty", () => {
  // The empty library: one variant (and its other engines), so the state
  // stays pictured without ten more images.
  pageVariants(
    ["laptop-en-light"],
    (v) => {
      test(`studio-choose-image-empty ${v.id}`, async ({ page }) => {
        await openStudioState(page, v);
        const flyout = await openChooseImage(page, v);
        await expect(
          flyout.getByText(studio(v).images.libraryEmpty),
        ).toBeVisible();
        await snapLayer(page, v, "studio-choose-image-empty", flyout);
      });
    },
    { checks: ["laptop-en-light"] },
  );
});
