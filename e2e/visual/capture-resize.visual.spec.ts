import { expect } from "@playwright/test";

import { whileResizeHeld, test } from "./capture-resize.ts";
import { decodePng, type Rgba } from "./exact-compare.ts";

/**
 * The snap's hold on the capture's resize (capture-resize.ts), on a page
 * of its own built like the dashboard page at tablet size: a 74 px bar
 * above a target taller than the window, so the target's screenshot goes
 * beyond the viewport, and a masked box inside it. The page sizes the
 * target from the window, as the dashboard page's slide frame does: in a
 * window under 100 px tall it collapses, and the document's scroll falls
 * to 0. CPU throttling makes the page slow enough to see the capture's
 * resize, as a busy CI runner does; without the hold the mask landed 74 px
 * too high (the bar's height) in every such shot.
 */

const ORIGIN = "http://capture-resize.test";
const BAR = 74;
const MASKED = { left: 40, top: 400, width: 200, height: 300 };

const PAGE = `<!doctype html>
<html><head><style>
  html, body { margin: 0; background: #222; }
  header { height: ${BAR}px; background: #333; }
  #target { position: relative; height: 1100px; background: #444; }
  #masked {
    position: absolute; left: ${MASKED.left}px; top: ${MASKED.top}px;
    width: ${MASKED.width}px; height: ${MASKED.height}px; background: #0a0;
  }
</style></head><body>
  <header></header>
  <div id="target" data-testid="target"><div id="masked" data-testid="masked"></div></div>
  <script>
    window.resizesSeen = 0;
    addEventListener("resize", () => {
      window.resizesSeen += 1;
      document.getElementById("target").style.height =
        innerHeight < 100 ? "0px" : "";
    });
  </script>
</body></html>`;

/** The first and last row of the mask's colour in column `x`. */
function maskRows(image: Rgba, x: number): [number, number] | null {
  let first = -1;
  let last = -1;
  for (let y = 0; y < image.height; y++) {
    const i = (y * image.width + x) * 4;
    const [r, g, b] = image.data.subarray(i, i + 3);
    if (r === 255 && g === 0 && b === 255) {
      if (first < 0) first = y;
      last = y;
    }
  }
  return first < 0 ? null : [first, last];
}

test.describe("a snap beyond the viewport", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "CPU throttling is Chromium's (DevTools protocol)",
  );

  test("masks the box where it is drawn while the page reacts to resizes", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.route(`${ORIGIN}/`, (route) =>
      route.fulfill({ contentType: "text/html", body: PAGE }),
    );
    await page.goto(`${ORIGIN}/`);
    const target = page.getByTestId("target");
    // The target does not fit the window: the shot goes beyond it.
    expect((await target.boundingBox())?.height).toBeGreaterThan(1024 - BAR);

    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    let shots: Buffer[];
    try {
      shots = await whileResizeHeld(page, async () => {
        const taken: Buffer[] = [];
        for (let i = 0; i < 3; i++)
          taken.push(
            await target.screenshot({
              animations: "disabled",
              scale: "css",
              mask: [page.getByTestId("masked")],
            }),
          );
        return taken;
      });
    } finally {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }

    const column = MASKED.left + MASKED.width / 2;
    for (const shot of shots)
      expect(maskRows(decodePng(shot), column)).toEqual([
        MASKED.top,
        MASKED.top + MASKED.height - 1,
      ]);
    // The page never saw the captures' resizes.
    expect(await page.evaluate(() => window.resizesSeen)).toBe(0);
    // A resize outside a snap reaches it.
    await page.setViewportSize({ width: 768, height: 900 });
    await expect
      .poll(() => page.evaluate(() => window.resizesSeen))
      .toBeGreaterThan(0);
  });
});

test("a failed snap leaves no hold behind", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.route(`${ORIGIN}/`, (route) =>
    route.fulfill({ contentType: "text/html", body: PAGE }),
  );
  await page.goto(`${ORIGIN}/`);
  await expect(
    whileResizeHeld(page, () => Promise.reject(new Error("shot failed"))),
  ).rejects.toThrow("shot failed");
  expect(await page.evaluate(() => window.resizesSeen)).toBe(0);
  await page.setViewportSize({ width: 768, height: 900 });
  await expect
    .poll(() => page.evaluate(() => window.resizesSeen))
    .toBeGreaterThan(0);
});

declare global {
  interface Window {
    resizesSeen: number;
  }
}
