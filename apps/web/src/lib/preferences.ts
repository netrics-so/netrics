/*
 * Per-browser display preferences (ADR 0033 sections 3 and 5). They live in
 * cookies so the server renders the first paint with them, without an
 * inline script. Anything missing or unknown falls back to the default.
 */

export type ThemePreference = "system" | "light" | "dark";
export type MenuPreference = "full" | "minimized";

export const THEME_COOKIE = "netrics_theme";
export const MENU_COOKIE = "netrics_menu";

const THEMES: readonly ThemePreference[] = ["system", "light", "dark"];
const MENUS: readonly MenuPreference[] = ["full", "minimized"];

function oneOf<T extends string>(
  allowed: readonly T[],
  value: string | undefined,
): value is T {
  return allowed.includes(value as T);
}

/** The theme a cookie value asks for; "system" unless it is a known one. */
export function parseTheme(value: string | undefined): ThemePreference {
  return oneOf(THEMES, value) ? value : "system";
}

/** The menu state a cookie value asks for; "full" unless it is a known one. */
export function parseMenu(value: string | undefined): MenuPreference {
  return oneOf(MENUS, value) ? value : "full";
}

/** A year: a browser keeps its choice until it changes it. */
const PREFERENCE_MAX_AGE_S = 365 * 24 * 60 * 60;

/**
 * The `document.cookie` assignment that stores the menu state for this
 * browser; the server reads it back (parseMenu) for the next first paint.
 */
export function menuCookie(value: MenuPreference): string {
  return `${MENU_COOKIE}=${value}; Path=/; Max-Age=${PREFERENCE_MAX_AGE_S}; SameSite=Lax`;
}

/**
 * The `document.cookie` assignment that stores the theme for this browser;
 * the server renders `data-theme` from it (parseTheme), so the next first
 * paint has it.
 */
export function themeCookie(value: ThemePreference): string {
  return `${THEME_COOKIE}=${value}; Path=/; Max-Age=${PREFERENCE_MAX_AGE_S}; SameSite=Lax`;
}
