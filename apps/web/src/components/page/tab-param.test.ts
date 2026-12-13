import { describe, expect, it } from "vitest";

import { tabFromParam, tabHref } from "./tab-param";

const TABS = ["overview", "sync", "settings"] as const;

describe("tabFromParam", () => {
  it("takes a known tab", () => {
    expect(tabFromParam("sync", TABS, "overview")).toBe("sync");
  });

  it("falls back for a missing, repeated, unknown or empty value (Review Focus 4)", () => {
    expect(tabFromParam(undefined, TABS, "overview")).toBe("overview");
    expect(tabFromParam(["sync", "settings"], TABS, "overview")).toBe(
      "overview",
    );
    expect(tabFromParam("nope", TABS, "overview")).toBe("overview");
    expect(tabFromParam("", TABS, "overview")).toBe("overview");
    // Not a prototype key or a different case either.
    expect(tabFromParam("constructor", TABS, "overview")).toBe("overview");
    expect(tabFromParam("Sync", TABS, "overview")).toBe("overview");
  });
});

describe("tabHref", () => {
  it("drops the parameter for the default tab", () => {
    expect(tabHref("/sources/abc", "overview", "overview")).toBe(
      "/sources/abc",
    );
  });

  it("sets it for another tab", () => {
    expect(tabHref("/sources/abc", "sync", "overview")).toBe(
      "/sources/abc?tab=sync",
    );
  });

  it("keeps other parameters and replaces an old tab", () => {
    const keep = new URLSearchParams("page=2&tab=settings&q=a+b");
    expect(tabHref("/sources/abc", "sync", "overview", keep)).toBe(
      "/sources/abc?page=2&q=a+b&tab=sync",
    );
    expect(tabHref("/sources/abc", "overview", "overview", keep)).toBe(
      "/sources/abc?page=2&q=a+b",
    );
    // The caller's parameters are not changed.
    expect(keep.get("tab")).toBe("settings");
  });
});
