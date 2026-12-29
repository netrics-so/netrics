import { test } from "./capture-resize.ts";

import {
  expectForcedColourChoices,
  expectForcedColourTiles,
} from "../support/forced-colours.ts";
import { gotoReady } from "../support/ready.ts";
import { snap } from "./variants.ts";

/**
 * Forced colours (Windows high contrast) in every engine of the visual
 * checks: Chromium, WebKit and Firefox all emulate `forced-colors:
 * active`. A pressed filter tile is the system's Highlight with
 * HighlightText and a CanvasText focus ring (#1192); so is the chosen
 * segment of a SegmentedControl, and the selected tab keeps its
 * underline in Highlight (#1220). The computed colours are checked
 * against what each engine computes for the keywords; the segments and
 * the tabs are also pictured, in Chromium only (one engine is enough for
 * what the system colours draw).
 */
for (const theme of ["light", "dark"] as const) {
  test(`forced colours: a pressed filter tile, ${theme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await gotoReady(page, `/gallery?theme=${theme}&locale=en`);
    const group = page.getByTestId("gallery-filter-tiles");
    await group.scrollIntoViewIfNeeded();
    await expectForcedColourTiles(page, group);
  });

  test(`forced colours: the chosen segment and the selected tab, ${theme} theme`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ forcedColors: "active" });
    await gotoReady(page, `/gallery?theme=${theme}&locale=en`);
    const segments = page.getByTestId("gallery-segments-interval");
    const tabs = page.getByTestId("gallery-tabs-in-page");
    const linkTabs = page.getByTestId("gallery-link-tabs");
    await segments.scrollIntoViewIfNeeded();
    await expectForcedColourChoices(page, segments, tabs);
    await expectForcedColourChoices(page, segments, linkTabs);
    if (info.project.name !== "chromium") return;
    await snap(page, `forced-colours-segments-${theme}`, null, segments);
    await tabs.scrollIntoViewIfNeeded();
    await snap(page, `forced-colours-tabs-${theme}`, null, tabs);
  });
}
