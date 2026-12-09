import { chromium } from "@playwright/test";

/**
 * Proves the browsers run in the pinned Linux container (scripts/visual.sh)
 * before any picture is compared or written: an endpoint to a browser on
 * this machine would render other pixels. The container is linux/amd64,
 * also on a Mac.
 */
export default async function containerOnly(): Promise<void> {
  // A local shortcut only (gallery.visual.spec.ts): CI checks every
  // section, so it may never be narrowed there.
  if (process.env.CI && process.env.NETRICS_VISUAL_SECTIONS !== undefined)
    throw new Error(
      "NETRICS_VISUAL_SECTIONS narrows the gallery checks for local runs; it is refused in CI.",
    );
  const endpoint = process.env.NETRICS_VISUAL_WS_ENDPOINT;
  if (!endpoint)
    throw new Error("Visual checks run through scripts/visual.sh.");
  const browser = await chromium.connect(endpoint);
  try {
    const page = await browser.newPage();
    const agent = await page.evaluate(() => navigator.userAgent);
    if (!/Linux x86_64/.test(agent))
      throw new Error(
        `Visual checks need the pinned Linux container (scripts/visual.sh); the browser at ${endpoint} reports "${agent}".`,
      );
  } finally {
    await browser.close();
  }
}
