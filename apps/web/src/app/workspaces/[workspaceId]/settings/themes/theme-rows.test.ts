import { describe, expect, it } from "vitest";

import type { BuiltinThemeView, WorkspaceTheme } from "@netrics/contracts";
import {
  BUILTIN_THEME_KEYS,
  BUILTIN_THEMES,
  type BuiltinThemeKey,
} from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";
import { builtinThemeName } from "@/lib/theme-name";

import { contrastChip, themeCards } from "./theme-rows";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const pair = {
  foreground: "muted",
  background: "surface",
  ratio: 3.9,
  level: "warn",
} as const;

function theme(
  n: number,
  name: string,
  base: BuiltinThemeKey,
  warnings = 0,
): WorkspaceTheme {
  return {
    id: ID(n),
    name,
    base,
    tokens: BUILTIN_THEMES[base].tokens,
    version: 1,
    warnings: Array.from({ length: warnings }, () => pair),
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
  };
}

const BUILTINS: BuiltinThemeView[] = BUILTIN_THEME_KEYS.map((key) => ({
  key,
  name: BUILTIN_THEMES[key].name,
  tokens: BUILTIN_THEMES[key].tokens,
}));

const options = (locale: "en" | "de") => ({
  locale,
  builtinName: (key: BuiltinThemeKey) => builtinThemeName(key, locale),
});

describe("themeCards", () => {
  it("splits the workspace's own themes from the built-ins", () => {
    const { custom, builtin } = themeCards(
      [theme(1, "Signal", "netrics_dark", 2)],
      BUILTINS,
      options("en"),
    );
    expect(custom).toEqual([
      {
        id: ID(1),
        name: "Signal",
        kind: "custom",
        base: "netrics_dark",
        baseName: "netrics Dark",
        failingPairs: 2,
        tokens: BUILTIN_THEMES.netrics_dark.tokens,
      },
    ]);
    expect(builtin.map((card) => card.kind)).toEqual(
      BUILTIN_THEME_KEYS.map(() => "builtin"),
    );
    // A built-in's id is its key; it is its own base.
    expect(builtin[0]).toMatchObject({
      id: "netrics_dark",
      base: "netrics_dark",
    });
  });

  it("orders its own themes by name in the reader's language, numbers in order", () => {
    const themes = [
      theme(1, "lobby 10", "light"),
      theme(2, "Zebra", "paper"),
      theme(3, "Ärger", "paper"),
      theme(4, "Lobby 2", "light"),
    ];
    expect(
      themeCards(themes, BUILTINS, options("de")).custom.map((c) => c.name),
    ).toEqual(["Ärger", "Lobby 2", "lobby 10", "Zebra"]);
  });

  it("keeps the built-ins in the server's order, named in the reader's language", () => {
    const { builtin } = themeCards([], BUILTINS, options("de"));
    expect(builtin.map((card) => card.id)).toEqual([...BUILTIN_THEME_KEYS]);
    expect(builtin.map((card) => card.name)).toContain("Papier");
    expect(builtin.every((card) => card.name === card.baseName)).toBe(true);
  });

  it("names a custom theme's base in the reader's language", () => {
    const [card] = themeCards(
      [theme(1, "Brand", "paper")],
      BUILTINS,
      options("de"),
    ).custom;
    expect(card!.baseName).toBe("Papier");
  });
});

describe("contrastChip", () => {
  const en = webTranslator("en", "themes.list");
  const de = webTranslator("de", "themes.list");

  it("says AA when every pair reaches it", () => {
    expect(contrastChip(0, en)).toEqual({ tone: "ok", text: "AA" });
    expect(contrastChip(0, de)).toEqual({ tone: "ok", text: "AA" });
  });

  it("counts one pair below AA as a warning", () => {
    expect(contrastChip(1, en)).toEqual({
      tone: "warning",
      text: "1 pair below AA",
    });
    expect(contrastChip(1, de)).toEqual({
      tone: "warning",
      text: "1 Paar unter AA",
    });
  });

  it("counts two pairs below AA as a warning", () => {
    expect(contrastChip(2, en)).toEqual({
      tone: "warning",
      text: "2 pairs below AA",
    });
    expect(contrastChip(2, de)).toEqual({
      tone: "warning",
      text: "2 Paare unter AA",
    });
  });
});
