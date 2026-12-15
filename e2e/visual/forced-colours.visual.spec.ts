import { test } from "@playwright/test";

import { expectForcedColourTiles } from "../support/forced-colours.ts";
import { gotoReady } from "../support/ready.ts";

/**
 * Forced colours (Windows high contrast) in every engine of the visual
 * checks: Chromium, WebKit and Firefox all emulate `forced-colors:
 * active`. A pressed filter tile is the system's Highlight with
 * HighlightText and a CanvasText focus ring (#1192). No screenshot: the
 * computed colours against what each engine computes for the keywords.
 */
for (const theme of ["light", "dark"] as const)
  test(`forced colours: a pressed filter tile, ${theme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await gotoReady(page, `/gallery?theme=${theme}&locale=en`);
    const group = page.getByTestId("gallery-filter-tiles");
    await group.scrollIntoViewIfNeeded();
    await expectForcedColourTiles(page, group);
  });
