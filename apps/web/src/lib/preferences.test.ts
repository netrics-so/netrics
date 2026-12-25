import { describe, expect, it } from "vitest";

import {
  GET_STARTED_COOKIE,
  getStartedHiddenCookie,
  parseGetStartedHidden,
  SPLIT_COOKIE,
  menuCookie,
  parseMenu,
  parseSplit,
  parseStudioInspector,
  parseTheme,
  serializeSplit,
  studioInspectorCookie,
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

describe("Get started hidden", () => {
  /** A workspace id, the nth (lowercase UUIDs, as the API writes them). */
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  /** The value a cookie assignment stores. */
  const value = (cookie: string) =>
    cookie.split(";")[0]!.slice(GET_STARTED_COOKIE.length + 1);

  it("stores the hidden workspaces for the whole site, for a year", () => {
    expect(getStartedHiddenCookie(new Set([id(1)]))).toBe(
      `${GET_STARTED_COOKIE}=${id(1)}; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  });

  it("round trip: is read back as written, in order", () => {
    const hidden = new Set([id(3), id(1), id(2)]);
    expect([
      ...parseGetStartedHidden(value(getStartedHiddenCookie(hidden))),
    ]).toEqual([id(3), id(1), id(2)]);
    expect(
      parseGetStartedHidden(value(getStartedHiddenCookie(new Set()))),
    ).toEqual(new Set());
  });

  it("21 ids keep the newest 20", () => {
    const hidden = new Set(Array.from({ length: 21 }, (_, i) => id(i)));
    const read = [
      ...parseGetStartedHidden(value(getStartedHiddenCookie(hidden))),
    ];
    expect(read).toHaveLength(20);
    expect(read[0]).toBe(id(1));
    expect(read.at(-1)).toBe(id(20));
    expect(read).not.toContain(id(0));
  });

  it.each([
    undefined,
    "",
    "nonsense",
    `${id(1)}.nonsense`,
    `${id(1)}..${id(2)}`,
    "AAAAAAAA-0000-4000-8000-000000000001",
    `${id(1)};${id(2)}`,
    Array.from({ length: 21 }, (_, i) => id(i)).join("."),
  ])("garbage parses empty: %j", (raw) => {
    expect(parseGetStartedHidden(raw)).toEqual(new Set());
  });
});

describe("the Studio's inspector width", () => {
  it("reads whole px, clamped, and the default for anything else", () => {
    expect(parseStudioInspector(undefined)).toBe(352);
    expect(parseStudioInspector("400")).toBe(400);
    expect(parseStudioInspector("200")).toBe(304);
    expect(parseStudioInspector("9999")).toBe(480);
    for (const bad of ["", "abc", "-1", "350.5", "1e3"])
      expect(parseStudioInspector(bad)).toBe(352);
  });

  it("writes a cookie the server reads back", () => {
    expect(studioInspectorCookie(415.6)).toBe(
      "netrics_studio_inspector=416; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });
});
