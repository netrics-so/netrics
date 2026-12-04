import { expect, test, type Page } from "@playwright/test";

import { screenDe } from "../apps/web/src/messages/screen/de.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import type { Locale } from "./support/labels.ts";

/**
 * One kiosk tab per browser (#988, owner decision 2026-12-04): a second
 * /kiosk tab of the same browser does not run. It says the screen is open
 * in another tab and offers to take over; the first tab then says the
 * same and stops.
 *
 * The pairing calls are answered here, not by the API: this journey is
 * about the tabs, and pairings are limited per IP (PAIRING_RATE_LIMIT),
 * shared by every journey.
 */
test("only one kiosk tab of a browser runs, and another can take over", async ({
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const kiosk = (locale === "de" ? screenDe : screenEn).screen
    .kiosk as (typeof screenEn)["screen"]["kiosk"];
  const context = await browser.newContext({
    locale: locale === "de" ? "de-DE" : "en-US",
  });
  try {
    /** The device API calls each page sent. */
    const sent = new Map<Page, string[]>();
    const open = async () => {
      const page = await context.newPage();
      sent.set(page, []);
      page.on("request", (request) => {
        if (request.url().includes("/v1/device/"))
          sent.get(page)!.push(request.url());
      });
      await page.route("**/v1/device/pairings", (route) =>
        route.fulfill({
          json: {
            pairingId: "0b8f6a52-7c1e-4a8e-9a55-3d6f0e3b2a11",
            code: "ABCD-EFGH",
            pollSecret: "s".repeat(43),
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            pollIntervalSeconds: 1,
            pairingUrl: "http://kiosk.test/devices/approve",
            approveUrl: "http://kiosk.test/devices/approve?code=ABCD-EFGH",
          },
        }),
      );
      await page.route("**/v1/device/pairings/poll", (route) =>
        route.fulfill({
          json: {
            status: "pending",
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
          },
        }),
      );
      await page.goto("/kiosk");
      return page;
    };
    const runs = (page: Page) =>
      expect(page.getByLabel(kiosk.pairingCode)).toBeVisible();
    const waits = async (page: Page) => {
      await expect(page.getByText(kiosk.otherTab)).toBeVisible();
      await expect(page.getByLabel(kiosk.pairingCode)).toHaveCount(0);
    };

    const first = await open();
    await runs(first);

    // A second tab: it waits, and sends nothing to the device API.
    const second = await open();
    await waits(second);
    await second.waitForTimeout(3000);
    expect(sent.get(second)).toEqual([]);
    await runs(first);

    // "Use this tab": the second runs, the first stops.
    await second.getByRole("button", { name: kiosk.useThisTab }).click();
    await runs(second);
    await waits(first);
    const stoppedAt = sent.get(first)!.length;
    await first.waitForTimeout(3000);
    // The first sends nothing more; the second polls its pairing.
    expect(sent.get(first)!.length).toBe(stoppedAt);
    expect(
      sent.get(second)!.filter((url) => url.includes("/pairings/poll")).length,
    ).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});
