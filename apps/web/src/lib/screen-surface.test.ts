import { describe, expect, it } from "vitest";

import { isWallScreen, screenSurface } from "./screen-surface";

describe("screenSurface", () => {
  it.each([
    ["/workspaces/w1/dashboards/d1/tv", "tv"],
    ["/workspaces/w1/dashboards/d1/tv/", "tv"],
    ["/workspaces/w1/dashboards/d1/tv/extra", "tv"],
    ["/workspaces/w1/dashboards/d1/studio", "studio"],
    ["/workspaces/w1/dashboards/d1/studio/x/y", "studio"],
    ["/kiosk/nope", "kiosk"],
    ["/kiosk/a/b", "kiosk"],
    ["", "unknown"],
    [null, "unknown"],
    [undefined, "unknown"],
    ["/kiosk", "kiosk"],
    ["/kiosk/", "kiosk"],
    ["/kiosks", null],
    ["/workspaces/w1/dashboards/d1", null],
    ["/workspaces/w1/dashboards/d1/tvx", null],
    ["/workspaces/w1/dashboards/tv", null],
    ["/workspaces/w1/dashboards/d1/TV", null],
    ["/status", null],
    ["/no-such-page", null],
  ] as const)("%s is %s", (path, surface) => {
    expect(screenSurface(path)).toBe(surface);
  });

  it("a wall is TV mode, a kiosk address, or an address that could not be read", () => {
    expect(isWallScreen("/workspaces/w1/dashboards/d1/tv")).toBe(true);
    expect(isWallScreen("/kiosk/nope")).toBe(true);
    expect(isWallScreen("/kiosk")).toBe(true);
    expect(isWallScreen("")).toBe(true);
    expect(isWallScreen(null)).toBe(true);
    expect(isWallScreen("/workspaces/w1/dashboards/d1/studio")).toBe(false);
    expect(isWallScreen("/workspaces/w1/dashboards/d1")).toBe(false);
    expect(isWallScreen("/workspaces/1")).toBe(false);
  });
});
