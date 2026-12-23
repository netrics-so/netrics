import { describe, expect, it } from "vitest";

import { BUILTIN_THEMES } from "@netrics/domain";

import { accentHint, themeChoice } from "../inspector";

const dark = BUILTIN_THEMES.netrics_dark.tokens;

describe("theme and accent (web UI redesign, stage 5, Task 3)", () => {
  it("names a theme choice by builtin or custom id, the default when none", () => {
    expect(themeChoice({ themeBuiltin: "paper", themeId: null })).toBe(
      "builtin:paper",
    );
    expect(themeChoice({ themeBuiltin: null, themeId: null })).toBe(
      "builtin:netrics_dark",
    );
    // A custom theme wins over a builtin left in the settings.
    expect(themeChoice({ themeBuiltin: "paper", themeId: "t1" })).toBe(
      "custom:t1",
    );
  });

  it("judges an accent at each level, with its ratio in the language", () => {
    expect(accentHint("#ffffff", dark, "en")).toEqual({
      level: "pass",
      text: "Contrast 18.44:1 against the widget surface: readable.",
    });
    const warn = accentHint("#6b7280", dark, "en");
    expect(warn.level).toBe("warn");
    expect(warn.text).toContain("3.81:1");
    const fail = accentHint("#20242c", dark, "de");
    expect(fail.level).toBe("fail");
    expect(fail.text).toContain("1,18:1");
  });
});
