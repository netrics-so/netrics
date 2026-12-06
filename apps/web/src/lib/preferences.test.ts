import { describe, expect, it } from "vitest";

import { parseMenu, parseTheme } from "./preferences";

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
