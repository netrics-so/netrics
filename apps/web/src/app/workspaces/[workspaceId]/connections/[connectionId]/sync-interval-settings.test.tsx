import { describe, expect, it, vi } from "vitest";

import type { ConnectionSyncInterval } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  resolveSyncInterval,
  syncIntervalChoiceOf,
  syncIntervalPresets,
} from "@/components/sync-interval-select";
import { connectIntervalLimits } from "@/components/custom-api/connect-definition";
import { renderI18n } from "@/lib/i18n/test-render";

import { SyncIntervalSettings } from "./sync-interval-settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// A connection's sync interval (#962): presets within the bounds, custom
// minutes, and the default, in English and German.

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;

function interval(
  overrides: Partial<ConnectionSyncInterval> = {},
): ConnectionSyncInterval {
  return {
    chosenSeconds: null,
    defaultSeconds: 300,
    minSeconds: 300,
    maxSeconds: WEEK,
    ...overrides,
  };
}

const render = (value: ConnectionSyncInterval, locale: Locale = "en") =>
  renderI18n(
    <SyncIntervalSettings
      workspaceId="w"
      connectionId="c"
      syncInterval={value}
    />,
    locale,
  );

describe("sync interval settings (#962)", () => {
  it("offers the default and the presets at or above the minimum", () => {
    expect(syncIntervalPresets(interval())).toEqual([
      15 * 60,
      30 * 60,
      HOUR,
      6 * HOUR,
      12 * HOUR,
      24 * HOUR,
    ]);
    // A connector syncing every 6 hours at the most.
    expect(
      syncIntervalPresets(
        interval({ minSeconds: 6 * HOUR, defaultSeconds: 6 * HOUR }),
      ),
    ).toEqual([12 * HOUR, 24 * HOUR]);
    const html = render(interval());
    expect(html).toContain("Sync every");
    expect(html).toContain("Default (5 minutes)");
    expect(html).toContain(">1 hour</option>");
    expect(html).toContain(">Custom</option>");
    expect(html).toContain("Between 5 minutes and 7 days.");
    expect(html).toContain("Save sync interval");
    expect(html).not.toContain(">5 minutes</option>");
  });

  it("shows a chosen interval as its preset or as custom minutes", () => {
    expect(syncIntervalChoiceOf(HOUR, interval())).toEqual({
      kind: "preset",
      seconds: HOUR,
    });
    expect(syncIntervalChoiceOf(45 * 60, interval())).toEqual({
      kind: "custom",
      minutes: "45",
    });
    expect(syncIntervalChoiceOf(null, interval())).toEqual({
      kind: "default",
    });
    const custom = render(interval({ chosenSeconds: 45 * 60 }));
    expect(custom).toContain('value="45"');
    expect(custom).toContain("Minutes");
  });

  it("refuses custom minutes outside the bounds before saving", () => {
    const limits = interval({ minSeconds: 15 * 60 });
    expect(resolveSyncInterval({ kind: "default" }, limits)).toEqual({
      ok: true,
      seconds: null,
    });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "20" }, limits),
    ).toEqual({ ok: true, seconds: 1200 });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "10" }, limits),
    ).toEqual({ ok: false, problem: "tooShort" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "10081" }, limits),
    ).toEqual({ ok: false, problem: "tooLong" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "1.5" }, limits),
    ).toEqual({ ok: false, problem: "wholeMinutes" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "" }, limits),
    ).toEqual({ ok: false, problem: "wholeMinutes" });
  });

  it("speaks German", () => {
    const html = render(interval({ defaultSeconds: HOUR }), "de");
    expect(html).toContain("Synchronisieren alle");
    expect(html).toContain("Standard (1 Stunde)");
    expect(html).toContain("Synchronisationsintervall speichern");
  });

  it("bounds a custom API connection by the instance minimum, the definition being the default", () => {
    const definition = {
      document: { defaults: { refreshMinutes: 5, timeZone: "UTC" } },
    } as unknown as Parameters<typeof connectIntervalLimits>[0];
    expect(connectIntervalLimits(definition, 15)).toEqual({
      minSeconds: 900,
      maxSeconds: WEEK,
      defaultSeconds: 900,
    });
    expect(connectIntervalLimits(definition)).toMatchObject({
      minSeconds: 900,
    });
  });
});
