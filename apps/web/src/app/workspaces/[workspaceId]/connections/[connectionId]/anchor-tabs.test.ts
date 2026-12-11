import { describe, expect, it } from "vitest";

import { tabFromParam, tabHref } from "@/components/data-area/tab-param";

import {
  ANCHOR_TABS,
  anchorRedirects,
  CONNECTION_TABS,
  connectionTabHref,
  DEFAULT_CONNECTION_TAB,
} from "./anchor-tabs";

/**
 * Every id the single connection page and its panels rendered before the
 * tabs (plan Task 13), with the tab it lives on now. An old link with one
 * of them as its fragment must still land there.
 */
const OLD_IDS: Record<string, string> = {
  // Overview
  freshness: "overview",
  "connector-access": "overview",
  // Sync
  "sync-interval": "sync",
  "sync-interval-choice": "sync",
  "custom-api-requests": "sync",
  "record-skips": "sync",
  "item-images": "sync",
  // Datasets
  datasets: "datasets",
  retention: "datasets",
  // Settings
  "finish-setup": "settings",
  "edit-connection": "settings",
  "connection-project": "settings",
  "project-selection": "settings",
  "store-connection-name": "settings",
  "sc-name": "settings",
  "sc-row-limit": "settings",
  "replace-key": "settings",
  "custom-api-login": "settings",
  "add-ad-account": "settings",
  "app-store-analytics": "settings",
  "app-store-reviews": "settings",
  // New in Settings (plan Task 16): Sign-in and the provider's settings.
  "sign-in": "settings",
  "provider-settings": "settings",
};

describe("CONNECTION_TABS", () => {
  it("is Overview, Datasets, Sync, Settings, Overview the default", () => {
    expect(CONNECTION_TABS).toEqual([
      "overview",
      "datasets",
      "sync",
      "settings",
    ]);
    expect(DEFAULT_CONNECTION_TAB).toBe("overview");
  });

  it("reads ?tab= as the tab helper does (Review Focus 4)", () => {
    const read = (value: string | string[] | undefined) =>
      tabFromParam(value, CONNECTION_TABS, DEFAULT_CONNECTION_TAB);
    expect(read(undefined)).toBe("overview");
    for (const tab of CONNECTION_TABS) expect(read(tab)).toBe(tab);
    expect(read("nope")).toBe("overview");
    expect(read("")).toBe("overview");
    expect(read("Sync")).toBe("overview");
    expect(read("constructor")).toBe("overview");
    expect(read(["sync", "settings"])).toBe("overview");
  });

  it("writes each tab's URL, the default one without a parameter", () => {
    const base = "/workspaces/w/connections/c";
    expect(connectionTabHref(base, "overview")).toBe(base);
    expect(connectionTabHref(base, "sync")).toBe(`${base}?tab=sync`);
    expect(connectionTabHref(base, "settings", "danger-zone")).toBe(
      `${base}?tab=settings#danger-zone`,
    );
    expect(connectionTabHref(base, "overview", "freshness")).toBe(
      `${base}#freshness`,
    );
    // The same as the shared helper.
    expect(connectionTabHref(base, "datasets")).toBe(
      tabHref(base, "datasets", "overview"),
    );
  });
});

describe("ANCHOR_TABS", () => {
  it("has the tab of every id the old page and its panels rendered", () => {
    for (const [id, tab] of Object.entries(OLD_IDS))
      expect(ANCHOR_TABS[`#${id}`], `#${id}`).toBe(tab);
  });

  it("names the anchors of the header's menu actions", () => {
    expect(ANCHOR_TABS["#history-reload"]).toBe("sync");
    expect(ANCHOR_TABS["#danger-zone"]).toBe("settings");
  });

  it("only names connection tabs", () => {
    for (const tab of Object.values(ANCHOR_TABS))
      expect(CONNECTION_TABS).toContain(tab);
  });
});

describe("anchorRedirects", () => {
  const base = "/workspaces/w/connections/c";

  it("sends an anchor of another tab to that tab, the anchor kept", () => {
    const map = anchorRedirects(base, "overview");
    expect(map["#sync-interval"]).toBe(`${base}?tab=sync#sync-interval`);
    expect(map["#replace-key"]).toBe(`${base}?tab=settings#replace-key`);
    expect(map["#datasets"]).toBe(`${base}?tab=datasets#datasets`);
  });

  it("leaves the shown tab's own anchors alone, so it never loops", () => {
    expect(anchorRedirects(base, "overview")["#freshness"]).toBeUndefined();
    expect(anchorRedirects(base, "sync")["#sync-interval"]).toBeUndefined();
    expect(anchorRedirects(base, "sync")["#freshness"]).toBe(
      `${base}#freshness`,
    );
  });
});
