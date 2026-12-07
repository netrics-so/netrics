import { describe, expect, it } from "vitest";

import { menuCookie, parseMenu, parseTheme, themeCookie } from "./preferences";

describe("parseTheme", () => {
  it.each([undefined, "", "purple", "DARK", " dark"])(
    "falls back to system for %j",
    (value) => expect(parseTheme(value)).toBe("system"),
  );

  it("keeps valid themes", () => {
    expect(parseTheme("system")).toBe("system");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });
});

describe("parseMenu", () => {
  it.each([undefined, "", "tiny", "MINIMIZED"])(
    "falls back to full for %j",
    (value) => expect(parseMenu(value)).toBe("full"),
  );

  it("keeps valid menu states", () => {
    expect(parseMenu("minimized")).toBe("minimized");
    expect(parseMenu("full")).toBe("full");
  });
});

describe("menuCookie", () => {
  it("stores the menu state for the whole site, for a year", () => {
    expect(menuCookie("minimized")).toBe(
      "netrics_menu=minimized; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });

  it("is read back as written", () => {
    for (const value of ["full", "minimized"] as const) {
      const stored = menuCookie(value).split(";")[0]!.split("=")[1];
      expect(parseMenu(stored)).toBe(value);
    }
  });
});

describe("themeCookie", () => {
  it("stores the theme for the whole site, for a year", () => {
    expect(themeCookie("dark")).toBe(
      "netrics_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });

  it("is read back as written", () => {
    for (const value of ["system", "light", "dark"] as const) {
      const stored = themeCookie(value).split(";")[0]!.split("=")[1];
      expect(parseTheme(stored)).toBe(value);
    }
  });
});
