import { expect, test } from "@playwright/test";

import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { screenEn } from "../apps/web/src/messages/screen/en.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { ORIGIN } from "./support/origin.ts";
import { watchPairings } from "./support/pairing.ts";
import { startWorkspace } from "./support/session.ts";

/**
 * Live screens (#789, ADR 0031): a Studio save reaches an open browser
 * screen within seconds, not at its next 60 s poll. The kiosk holds its
 * dashboard request open (`?wait=`), the API confirms the wait
 * (`netrics-wait`) and answers as soon as the database notifies the
 * change; the header says "live updates" instead of counting down.
 *
 * English only: the German label is covered by the unit tests. (It was
 * kept to one language for the per-IP pairing limit, PAIRING_RATE_LIMIT;
 * the journey now dates its pairing back out of the limit's window,
 * support/pairing.ts, so a German run would no longer be refused.)
 */
test("a Studio save reaches an open screen within seconds", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "en", "German label: unit tests");
  const studio = studioEn.studio as (typeof studioEn)["studio"];
  const kioskText = screenEn.screen.kiosk;
  const connect = workspaceEn.deviceApproval.connect;
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });

  const { workspaceId } = await startWorkspace(page, "en");
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: { name: "Lobby wall", slides: [{ name: "Morning", widgets: [] }] },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;

  const kioskContext = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1920, height: 1080 },
  });
  // Its pairing is dated back once done (support/pairing.ts).
  const pairings = watchPairings(kioskContext);
  try {
    const kiosk = await kioskContext.newPage();
    await kiosk.goto("/kiosk");
    const code = (await kiosk
      .getByLabel(kioskText.pairingCode)
      .textContent())!.trim();
    await page.goto(`/devices/approve?code=${encodeURIComponent(code)}`);
    await page.locator("#pairing-dashboard").selectOption(dashboardId);
    await page.locator("#pairing-name").fill("Lobby");
    await page.getByRole("button", { name: connect }).click();
    await expect(page.getByText("Lobby").first()).toBeVisible();

    const header = kiosk.locator(".studio-header");
    await expect(header).toContainText("Morning");
    // The server granted the wait: live, no countdown.
    await expect(header).toContainText(screenEn.screen.player.live);
    await expect(header).not.toContainText("next refresh in");

    // A Studio edit: the slide renamed and saved.
    await page.goto(
      `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
    );
    // The selected slide's name (the dashboard has a "Name" field too).
    const name = page.locator("#slide-name");
    await expect(name).toHaveAccessibleName(studio.rail.name);
    await name.fill("Evening");
    // Save only while the screen's held request is under way: a
    // conditional dashboard request that asks to wait. That very request
    // must deliver the edit (not the next one after it).
    const held = await kiosk.waitForRequest(
      (request) =>
        request.url().includes("/v1/device/dashboard") &&
        /[?&]wait=\d+/.test(request.url()) &&
        request.headers()["if-none-match"] !== undefined,
      { timeout: 30_000 },
    );
    const delivered = held.response();
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes(`/dashboards/${dashboardId}`) &&
        response.request().method() === "PUT",
    );
    await page
      .getByRole("button", {
        name: (commonEn.common as (typeof commonEn)["common"]).save,
        exact: true,
      })
      .click();
    expect((await saved).status()).toBe(200);
    const savedAt = Date.now();
    // The held request answers the change: 200 with the new slide name,
    // within a few seconds of the save.
    const answer = (await delivered)!;
    expect(answer.status()).toBe(200);
    expect(answer.headers()["netrics-wait"]).toBeDefined();
    expect(await answer.text()).toContain("Evening");
    expect(Date.now() - savedAt).toBeLessThan(5000);

    // On screen within a few seconds; a poll would take up to a minute.
    await expect(header).toContainText("Evening", { timeout: 5000 });
    expect(Date.now() - savedAt).toBeLessThan(5000);
    await expect(header).toContainText(screenEn.screen.player.live);
  } finally {
    // release() reports its own failure without replacing the journey's.
    try {
      await pairings.release();
    } finally {
      await kioskContext.close();
    }
  }
});
