import { describe, expect, it } from "vitest";

import {
  SPLIT_COOKIE,
  menuCookie,
  parseMenu,
  parseSplit,
  parseTheme,
  serializeSplit,
  splitCookie,
  themeCookie,
} from "./preferences";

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

describe("parseSplit", () => {
  const even = { preparation: 0.5, model: 0.5, reference: 0.5, theme: 0.5 };

  it.each([
    undefined,
    "",
    "x",
    "model",
    "model:",
    "model:abc",
    "model: 0.6",
    "model:0x1",
    "model:1e-1",
    "model:Infinity",
    "model:NaN",
    "model:-0.4",
    ":0.6",
    "|||",
    "model:0.6:0.7",
  ])("gives an even split for every editor from %j", (value) =>
    expect(parseSplit(value)).toEqual(even),
  );

  it("keeps valid values", () => {
    expect(
      parseSplit("preparation:0.4|model:0.62|reference:0.5|theme:0.6"),
    ).toEqual({
      preparation: 0.4,
      model: 0.62,
      reference: 0.5,
      theme: 0.6,
    });
  });

  it("clamps values out of range", () => {
    expect(parseSplit("model:0.9|reference:0.1|preparation:0")).toEqual({
      preparation: 0.25,
      model: 0.75,
      reference: 0.25,
      theme: 0.5,
    });
  });

  it("ignores unknown keys and keeps the known ones", () => {
    expect(parseSplit("widget:0.3|model:0.6|__proto__:0.3")).toEqual({
      ...even,
      model: 0.6,
    });
  });

  it("keeps the good parts of a partly broken value", () => {
    expect(parseSplit("model:0.6|preparation:zz|reference")).toEqual({
      ...even,
      model: 0.6,
    });
  });
});

describe("serializeSplit", () => {
  it("writes every editor in a fixed order, clamped", () => {
    expect(
      serializeSplit({
        preparation: 0.4,
        model: 0.9,
        reference: 0.5,
        theme: 0.1,
      }),
    ).toBe("preparation:0.4|model:0.75|reference:0.5|theme:0.25");
  });

  it("is read back as written", () => {
    const split = {
      preparation: 0.3,
      model: 0.6542,
      reference: 0.75,
      theme: 0.4,
    };
    expect(parseSplit(serializeSplit(split))).toEqual(split);
  });

  it("gives a cookie value without separators a cookie cannot hold", () => {
    expect(
      serializeSplit({
        preparation: 0.25,
        model: 0.5,
        reference: 0.75,
        theme: 0.5,
      }),
    ).toMatch(/^[a-z0-9.:|]+$/);
  });
});

describe("splitCookie", () => {
  it("stores the pane split for the whole site, for a year", () => {
    expect(
      splitCookie({ preparation: 0.5, model: 0.6, reference: 0.5, theme: 0.5 }),
    ).toBe(
      `${SPLIT_COOKIE}=preparation:0.5|model:0.6|reference:0.5|theme:0.5; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
    expect(SPLIT_COOKIE).toBe("netrics_split");
  });
});
