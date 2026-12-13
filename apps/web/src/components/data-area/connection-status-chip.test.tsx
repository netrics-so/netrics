// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionHealth } from "@netrics/contracts";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { ConnectionStatusChip } from "./connection-status-chip";

const chip = (html: string) => {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box.querySelector('[data-slot="status-chip"]');
};

describe("ConnectionStatusChip", () => {
  it.each<[ConnectionHealth, string]>([
    ["ok", "ok"],
    ["pending", "neutral"],
    ["auth_failed", "error"],
    ["needs_reauthorization", "error"],
    ["outage", "error"],
    // One failed sync: a warning, not yet an outage (#1193).
    ["sync_failed", "warning"],
  ])("shows %s in the %s tone with the health's words", (health, tone) => {
    const en = chip(
      renderI18n(
        <ConnectionStatusChip health={health} connectorName="Vercel" />,
      ),
    );
    expect(en?.getAttribute("data-tone")).toBe(tone);
    expect(en?.textContent).toBe(workspaceEn.health.states[health]);
    const de = chip(
      renderI18n(
        <ConnectionStatusChip health={health} connectorName="Vercel" />,
        "de",
      ),
    );
    expect(de?.textContent).toBe(workspaceDe.health.states[health]);
  });

  it('says "Finish setup" for a setup never finished, whatever the health', () => {
    const element = chip(
      renderI18n(
        <ConnectionStatusChip
          health="auth_failed"
          setupPending
          connectorName="Vercel"
        />,
      ),
    );
    expect(element?.textContent).toBe(workspaceEn.workspace.finishSetup);
    expect(element?.getAttribute("data-tone")).toBe("warning");
  });

  describe("while a rate limit holds", () => {
    afterEach(() => {
      vi.useRealTimers();
      document.body.innerHTML = "";
    });

    it("says when syncing continues, in the warning tone", async () => {
      vi.useFakeTimers({
        now: Date.parse("2026-12-10T10:00:00Z"),
        toFake: ["Date"],
      });
      const { unmount } = await mountI18n(
        <ConnectionStatusChip
          health="outage"
          rateLimitedUntil="2026-12-10T10:40:00Z"
          connectorName="Vercel"
        />,
      );
      const element = document.querySelector('[data-slot="status-chip"]');
      expect(element?.getAttribute("data-tone")).toBe("warning");
      expect(element?.textContent).toMatch(
        /^Vercel limit reached, continuing at/,
      );
      await unmount();
    });
  });
});
