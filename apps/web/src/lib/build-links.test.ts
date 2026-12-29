import { describe, expect, it } from "vitest";

import { tabFromParam } from "@/components/page/tab-param";

import {
  addSourceHref,
  appPortfolioHref,
  customApiHref,
  customApisHref,
  dataRecordHref,
  studioHref,
  templateUpdateHref,
  connectionHref,
  dashboardHref,
  dataHref,
  dashboardsHref,
  developerPortfolioHref,
  developerProductsHref,
  goalHref,
  installedAppPortfolioHref,
  newDashboardHref,
  onScreensHref,
  pairHref,
  screenHref,
  screensHref,
  sourcesHref,
  templatesHref,
  themeHref,
  DEFAULT_INSTALL_TAB,
  developerProductHref,
  INSTALL_TABS,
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
    expect(dataHref("w1")).toBe(`${W}/data`);
    expect(dataHref("w 1")).toBe("/workspaces/w%201/data");
    expect(connectionHref("w1", "c 1")).toBe(`${W}/connections/c%201`);
    expect(developerProductsHref("w1", "r1")).toBe(
      `${W}/dashboards/developer/products/r1`,
    );
  });

  it("installedAppPortfolioHref: an installed App Portfolio on a tab, Apps without one", () => {
    expect(installedAppPortfolioHref("w1", "r1")).toBe(
      `${W}/dashboards/stores?install=r1`,
    );
    expect(installedAppPortfolioHref("w1", "r1", "apps")).toBe(
      `${W}/dashboards/stores?install=r1`,
    );
    expect(installedAppPortfolioHref("w1", "r1", "products")).toBe(
      `${W}/dashboards/stores?install=r1&tab=products`,
    );
    expect(installedAppPortfolioHref("w1", "r 1", "identity")).toBe(
      `${W}/dashboards/stores?install=r+1&tab=identity`,
    );
  });

  it("an installed App Portfolio's tab: a missing, repeated or unknown one is Apps (Review Focus 4)", () => {
    const tab = (value: string | string[] | undefined) =>
      tabFromParam(value, INSTALL_TABS, DEFAULT_INSTALL_TAB);
    expect(tab("nope")).toBe("apps");
    expect(tab(undefined)).toBe("apps");
    expect(tab(["products", "identity"])).toBe("apps");
    expect(tab("")).toBe("apps");
    expect(tab("products")).toBe("products");
    expect(tab("identity")).toBe("identity");
  });

  it("encodes what it is given", () => {
    expect(pairHref("w 1", { code: "a&b" })).toBe(
      "/workspaces/w%201/screens?pair=1&code=a%26b",
    );
  });
});

describe("a Developer Portfolio product's flyouts", () => {
  const products = "/workspaces/w1/dashboards/developer/products/r1";
  it("opens the product flyout (new or a project)", () => {
    expect(developerProductHref("w1", "r1", "new")).toBe(
      `${products}?product=new`,
    );
    expect(developerProductHref("w1", "r1", "p 1")).toBe(
      `${products}?product=p+1`,
    );
  });

  it("leads into Data, the custom APIs, the Studio and an update", () => {
    expect(dataHref("w1")).toBe(`${W}/data`);
    expect(dataRecordHref("w1", "model", "m 1")).toBe(`${W}/data?model=m+1`);
    expect(dataRecordHref("w1", "preparation", "p1")).toBe(
      `${W}/data?preparation=p1`,
    );
    expect(customApisHref("w1")).toBe(`${W}/custom-apis`);
    expect(customApiHref("w1", "new")).toBe(`${W}/custom-apis/new`);
    expect(studioHref("w1", "d1")).toBe(`${W}/dashboards/d1/studio`);
    expect(templateUpdateHref("w1", "r1")).toBe(
      `${W}/dashboards/stores/updates/r1`,
    );
    expect(templateUpdateHref("w1", "r1", "developer")).toBe(
      `${W}/dashboards/developer/updates/r1`,
    );
    expect(appPortfolioHref("w1", { connectionId: "c1" })).toBe(
      `${W}/dashboards/stores?connection=c1`,
    );
  });
});
