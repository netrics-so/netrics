import type { BuiltinThemeView, WorkspaceTheme } from "@netrics/contracts";
import {
  checkThemeContrast,
  type BuiltinThemeKey,
  type Locale,
  type ThemeTokens,
} from "@netrics/domain";
import type { StatusTone } from "@netrics/ui/components/status-chip";

import type { WebTranslator } from "@/lib/i18n/catalogs";

/*
 * The Themes page's cards, from what listThemes answers (spec "Themes"):
 * the workspace's own themes and the built-ins, each with what its card
 * shows. Pure, so the server page builds them and passes plain data to the
 * grid.
 */

export type ThemeCard = {
  /** A custom theme's id; a built-in's key. */
  id: string;
  /** As the card titles it: a built-in's name in the reader's language. */
  name: string;
  kind: "custom" | "builtin";
  /** The built-in it started from (a built-in: itself). */
  base: BuiltinThemeKey;
  /** That built-in's name in the reader's language. */
  baseName: string;
  /** Text pairs below AA (4.5:1). */
  failingPairs: number;
  tokens: ThemeTokens;
};

/**
 * Splits the list into the workspace's own themes, by name in the
 * reader's language (numbers in order: "Lobby 2" before "Lobby 10"), and
 * the built-ins in the server's order (the default first).
 */
export function themeCards(
  themes: readonly WorkspaceTheme[],
  builtins: readonly BuiltinThemeView[],
  options: { locale: Locale; builtinName: (key: BuiltinThemeKey) => string },
): { custom: ThemeCard[]; builtin: ThemeCard[] } {
  const collator = new Intl.Collator(options.locale, {
    numeric: true,
    sensitivity: "base",
  });
  const custom = themes
    .map((theme): ThemeCard => ({
      id: theme.id,
      name: theme.name,
      kind: "custom",
      base: theme.base,
      baseName: options.builtinName(theme.base),
      failingPairs: theme.warnings.length,
      tokens: theme.tokens,
    }))
    .sort(
      (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
    );
  const builtin = builtins.map((theme): ThemeCard => ({
    id: theme.key,
    name: options.builtinName(theme.key),
    kind: "builtin",
    base: theme.key,
    baseName: options.builtinName(theme.key),
    failingPairs: checkThemeContrast(theme.tokens).filter(
      (pair) => pair.level !== "pass",
    ).length,
    tokens: theme.tokens,
  }));
  return { custom, builtin };
}

/**
 * A theme's contrast as its chip says it: "AA" when every text pair
 * reaches 4.5:1, else how many pairs fall below, as a warning (a saved
 * theme never goes below 3:1). One message per case, never joined.
 */
export function contrastChip(
  failingPairs: number,
  t: WebTranslator<"themes.list">,
): { tone: StatusTone; text: string } {
  return failingPairs === 0
    ? { tone: "ok", text: t("contrastAa") }
    : {
        tone: "warning",
        text: t("contrastBelowAa", { count: failingPairs }),
      };
}
