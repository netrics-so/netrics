import { expect, test, type Page } from "@playwright/test";

import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { openStudio } from "../support/studio.ts";
import { seedStudio } from "./studio-seed.ts";

/*
 * What the canvas inherits from the Studio's frame (web UI redesign,
 * stage 5, Task 8 Step 1b; Task 2's review, I4). The wall's pictures of
 * the canvas are taken on the harness (`/gallery/studio-canvas`), which
 * has no Studio around it, so tv-safety cannot see what the Studio's
 * frame passes down to the canvas: inherited type, colour and rendering,
 * or a transform, filter, zoom or `will-change` on an ancestor, which
 * would change how Chromium rasterises the canvas in the Studio alone.
 * This check opens the real Studio and the harness on the same seed and
 * compares the real `.editor-canvas` element of both: its inherited
 * computed style is equal, and no ancestor of the Studio's canvas has a
 * transform, filter, backdrop filter, zoom or `will-change`.
 *
 * Not a picture: it lives in the `studio` visual suite only because the
 * harness exists only on the visual stack (`NETRICS_VISUAL_HARNESS`,
 * playwright.visual.config.ts). Chromium, in English.
 */

/** Inherited (or rendering) properties the canvas must take alike. */
const INHERITED = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "letter-spacing",
  "word-spacing",
  "line-height",
  "font-feature-settings",
  "font-variation-settings",
  "font-kerning",
  "font-optical-sizing",
  "font-synthesis",
  "color",
  "color-scheme",
  "text-rendering",
  "-webkit-font-smoothing",
  "text-transform",
  "direction",
  "writing-mode",
  "zoom",
  "image-rendering",
] as const;

/** The canvas the overlay group of `page` sits on. */
function canvasOf(page: Page) {
  return page
    .getByRole("group", { name: studioEn.studio.canvas.label, exact: true })
    .locator("xpath=ancestor::*[contains(@class, 'editor-canvas')][1]");
}

async function inherited(page: Page): Promise<Record<string, string>> {
  return canvasOf(page).evaluate((element, names) => {
    const style = getComputedStyle(element);
    return Object.fromEntries(
      names.map((name) => [name, style.getPropertyValue(name)]),
    );
  }, INHERITED);
}

test("the Studio's canvas inherits what the harness's does, and no ancestor transforms, filters or zooms it", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Chromium draws the wall's pictures");
  await page.setViewportSize({ width: 1920, height: 1080 });
  const { workspaceId, dashboardId } = await seedStudio(page);

  await openStudio(page, workspaceId, dashboardId);
  await expect(canvasOf(page)).toHaveCount(1);
  const studio = await inherited(page);
  const ancestors = await canvasOf(page).evaluate((element) => {
    const found: string[] = [];
    for (let node = element.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const own = {
        transform: style.transform,
        filter: style.filter,
        "backdrop-filter": style.backdropFilter,
        zoom: style.zoom,
        "will-change": style.willChange,
      };
      const quiet =
        own.transform === "none" &&
        own.filter === "none" &&
        own["backdrop-filter"] === "none" &&
        (own.zoom === "1" || own.zoom === "normal") &&
        own["will-change"] === "auto";
      if (!quiet)
        found.push(
          `${node.tagName.toLowerCase()}.${[...node.classList].join(".")} ${JSON.stringify(own)}`,
        );
    }
    return found;
  });
  expect(ancestors).toEqual([]);

  const query = new URLSearchParams({
    workspace: workspaceId,
    dashboard: dashboardId,
    box: "values",
  });
  await page.goto(`/gallery/studio-canvas?${query}`);
  await expect(canvasOf(page)).toHaveCount(1);
  expect(studio).toEqual(await inherited(page));
});
