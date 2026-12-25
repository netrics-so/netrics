import { expect, test, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { ORIGIN } from "../support/origin.ts";
import { openStudio } from "../support/studio.ts";
import { seedStudio } from "./studio-seed.ts";

/*
 * What the canvas inherits from the Studio's frame (web UI redesign,
 * stage 5, Task 8 Step 1b; Task 2's review, I4; Task 8's review B-M1).
 * The wall's pictures of the canvas are taken on the harness
 * (`/gallery/studio-canvas`), which has no Studio around it, so tv-safety
 * cannot see what the Studio's frame passes down to the canvas. This
 * check opens the real Studio and the harness on the same seed, in the
 * light and dark admin themes, at 1,280 and 1,920 px, and compares the
 * real `.editor-canvas` element:
 *
 * - its whole computed style is equal in both, every property but the
 *   few that follow the box the page gives it (SIZED below);
 * - no ancestor of the Studio's canvas transforms, filters, zooms, fades,
 *   blends, clips, masks or isolates it, sets `will-change`, or contains
 *   it (`contain`); the one size container above it is the frame's root
 *   (`container-type: size`, by design: the frame measures its regions),
 *   which changes no pixel of what lies inside.
 *
 * Not a picture: it lives in the `studio` visual suite only because the
 * harness exists only on the visual stack (`NETRICS_VISUAL_HARNESS`,
 * playwright.visual.config.ts). Chromium, in English. Part of the plan's
 * wall check.
 */

/**
 * The properties that follow the canvas's box, which the Studio and the
 * harness give it differently (the harness keeps the box of the base
 * commit; tv-safety checks its pixels there). Nothing inherited.
 */
const SIZED = new Set([
  "width",
  "height",
  "inline-size",
  "block-size",
  // The Studio's stage is a flex column: `auto`; the harness's fixed box: 0.
  "min-width",
  "min-height",
  "min-inline-size",
  "min-block-size",
  "perspective-origin",
  "transform-origin",
]);

/**
 * Custom properties the Studio's page and frame set for their own layout
 * (the page's width cap, the shell's menu, the frame's regions), which the
 * harness has not; nothing in tv.css reads them. Every other custom
 * property must match.
 */
const LAYOUT_VARIABLES = /^--(page-max|menu-width|stage-[a-z-]+)$/;

/**
 * The canvas the overlay group of `page` lies over: its sibling in the
 * canvas box since Task 9 (before, its parent).
 */
function canvasOf(page: Page) {
  return page
    .getByRole("group", { name: studioEn.studio.canvas.label, exact: true })
    .locator(
      "xpath=preceding-sibling::*[contains(concat(' ', @class, ' '), ' editor-canvas ')][1]",
    );
}

/** Every computed property of the canvas but the sized ones. */
async function computed(page: Page): Promise<Record<string, string>> {
  return canvasOf(page).evaluate(
    (element, sized) => {
      const style = getComputedStyle(element);
      const all: Record<string, string> = {};
      for (let index = 0; index < style.length; index += 1) {
        const name = style.item(index);
        if (!sized.includes(name)) all[name] = style.getPropertyValue(name);
      }
      return all;
    },
    [...SIZED],
  );
}

for (const theme of ["light", "dark"] as const)
  for (const width of [1280, 1920])
    test(`the Studio's canvas computes as the harness's does, and no ancestor changes how it is drawn (${theme}, ${width} px)`, async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== "chromium",
        "Chromium draws the wall's pictures",
      );
      await page.setViewportSize({ width, height: 1080 });
      const { workspaceId, dashboardId } = await seedStudio(page);
      await page
        .context()
        .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);

      await openStudio(page, workspaceId, dashboardId);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(canvasOf(page)).toHaveCount(1);
      const studio = await computed(page);
      const ancestors = await canvasOf(page).evaluate((element) => {
        const found: string[] = [];
        const containers: string[] = [];
        for (
          let node = element.parentElement;
          node;
          node = node.parentElement
        ) {
          const style = getComputedStyle(node);
          const own = {
            transform: style.transform,
            filter: style.filter,
            "backdrop-filter": style.backdropFilter,
            zoom: style.zoom,
            "will-change": style.willChange,
            opacity: style.opacity,
            "mix-blend-mode": style.mixBlendMode,
            "clip-path": style.clipPath,
            "mask-image": style.maskImage,
            isolation: style.isolation,
            contain: style.contain,
            perspective: style.perspective,
          };
          const quiet =
            own.transform === "none" &&
            own.filter === "none" &&
            own["backdrop-filter"] === "none" &&
            (own.zoom === "1" || own.zoom === "normal") &&
            own["will-change"] === "auto" &&
            Number(own.opacity) === 1 &&
            own["mix-blend-mode"] === "normal" &&
            own["clip-path"] === "none" &&
            own["mask-image"] === "none" &&
            own.isolation === "auto" &&
            own.contain === "none" &&
            own.perspective === "none";
          if (!quiet)
            found.push(
              `${node.tagName.toLowerCase()}.${[...node.classList].join(".")} ${JSON.stringify(own)}`,
            );
          if (style.containerType !== "normal")
            containers.push(style.containerType);
        }
        return { found, containers };
      });
      expect(ancestors.found).toEqual([]);
      // The frame's root, and nothing else, is a size container above it.
      expect(ancestors.containers).toEqual(["size"]);

      const query = new URLSearchParams({
        workspace: workspaceId,
        dashboard: dashboardId,
        box: "values",
      });
      await page.goto(`/gallery/studio-canvas?${query}`);
      await expect(canvasOf(page)).toHaveCount(1);
      const harness = await computed(page);
      // Named, for a readable failure: what differs, as studio → harness.
      const differs = Object.keys({ ...studio, ...harness })
        .filter((name) => studio[name] !== harness[name])
        .filter((name) => !(LAYOUT_VARIABLES.test(name) && !(name in harness)))
        .map((name) => `${name}: ${studio[name]} → ${harness[name]}`);
      expect(differs).toEqual([]);
    });
