import { describe, expect, it } from "vitest";

import {
  addSourceHref,
  appPortfolioHref,
  dashboardHref,
  dashboardsHref,
  developerPortfolioHref,
  developerProductsHref,
  goalHref,
  newDashboardHref,
  onScreensHref,
  pairHref,
  screenHref,
  screensHref,
  sourcesHref,
  teamHref,
  addSourceHref,
  templatesHref,
  themeHref,
} from "./build-links";

const W = "/workspaces/w1";

describe("build-links", () => {
  it("newDashboardHref: blank by default, or the chosen start", () => {
    expect(newDashboardHref("w1")).toBe(`${W}/dashboards?new=blank`);
    expect(newDashboardHref("w1", "overview")).toBe(
      `${W}/dashboards?new=overview`,
    );
    expect(newDashboardHref("w1", "brand")).toBe(`${W}/dashboards?new=brand`);
  });

  it("onScreensHref: from the list by id, from the dashboard's page by 1", () => {
    expect(onScreensHref("w1", "d1", "list")).toBe(
      `${W}/dashboards?onscreens=d1`,
    );
    expect(onScreensHref("w1", "d1", "page")).toBe(
      `${W}/dashboards/d1?onscreens=1`,
    );
  });

  it("pairHref: pair=1, then only the parameters given", () => {
    expect(pairHref("w1")).toBe(`${W}/screens?pair=1`);
    expect(pairHref("w1", {})).toBe(`${W}/screens?pair=1`);
    expect(pairHref("w1", { dashboardId: "d1" })).toBe(
      `${W}/screens?pair=1&dashboard=d1`,
    );
    expect(pairHref("w1", { code: "ABC123" })).toBe(
      `${W}/screens?pair=1&code=ABC123`,
    );
    expect(pairHref("w1", { dashboardId: "d1", code: "ABC123" })).toBe(
      `${W}/screens?pair=1&dashboard=d1&code=ABC123`,
    );
    // An empty value is left out, not written as `code=`.
    expect(pairHref("w1", { dashboardId: "", code: "" })).toBe(
      `${W}/screens?pair=1`,
    );
  });

  it("screensHref, screenHref, goalHref, templatesHref", () => {
    expect(screensHref("w1")).toBe(`${W}/screens`);
    expect(screenHref("w1", "s1")).toBe(`${W}/screens?screen=s1`);
    expect(goalHref("w1", "g1")).toBe(`${W}/goals?goal=g1`);
    expect(goalHref("w1", "new")).toBe(`${W}/goals?goal=new`);
    expect(templatesHref("w1")).toBe(`${W}/templates`);
  });

  it("dashboardsHref: the Dashboards list", () => {
    expect(dashboardsHref("w1")).toBe(`${W}/dashboards`);
    expect(dashboardsHref("w 1")).toBe("/workspaces/w%201/dashboards");
  });

  it("the Overview's links to a list on one filter tile", () => {
    expect(dashboardsHref("w1", { show: "update" })).toBe(
      `${W}/dashboards?show=update`,
    );
    expect(screensHref("w1", { show: "offline" })).toBe(
      `${W}/screens?show=offline`,
    );
    expect(screensHref("w1", {})).toBe(`${W}/screens`);
    expect(sourcesHref("w1")).toBe(`${W}/sources`);
    expect(sourcesHref("w1", { filter: "attention" })).toBe(
      `${W}/sources?filter=attention`,
    );
  });

  it("addSourceHref and teamHref: Add source's first step, the Team page", () => {
    expect(addSourceHref("w1")).toBe(`${W}/connections/new`);
    expect(teamHref("w 1")).toBe("/workspaces/w%201/team");
  });

  it("dashboardHref: the dashboard's own page", () => {
    expect(dashboardHref("w1", "d1")).toBe(`${W}/dashboards/d1`);
    expect(dashboardHref("w 1", "d/1")).toBe(
      "/workspaces/w%201/dashboards/d%2F1",
    );
  });

  it("themeHref: the theme's editor under settings", () => {
    expect(themeHref("w1", "t1")).toBe(`${W}/settings/themes/t1`);
    expect(themeHref("w 1", "t/1")).toBe(
      "/workspaces/w%201/settings/themes/t%2F1",
    );
  });

  it("the two template pages the Templates index links, and a Developer Portfolio's products", () => {
    expect(appPortfolioHref("w1")).toBe(`${W}/dashboards/stores`);
    expect(developerPortfolioHref("w1")).toBe(`${W}/dashboards/developer`);
    expect(addSourceHref("w1")).toBe(`${W}/connections/new`);
    expect(developerProductsHref("w1", "r1")).toBe(
      `${W}/dashboards/developer/products/r1`,
    );
  });

  it("encodes what it is given", () => {
    expect(pairHref("w 1", { code: "a&b" })).toBe(
      "/workspaces/w%201/screens?pair=1&code=a%26b",
    );
  });
});
