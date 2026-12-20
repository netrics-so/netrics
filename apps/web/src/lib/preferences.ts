/*
 * Per-browser display preferences (ADR 0033 sections 3 and 5). They live in
 * cookies so the server renders the first paint with them, without an
 * inline script. Anything missing or unknown falls back to the default.
 */

import { clampRatio } from "@netrics/ui/lib/split-ratio";

import { MENU_COOKIE, SPLIT_COOKIE, THEME_COOKIE } from "./preference-cookies";

export { MENU_COOKIE, SPLIT_COOKIE, THEME_COOKIE };

export type ThemePreference = "system" | "light" | "dark";
export type MenuPreference = "full" | "minimized";

/** The editors with a SplitPane (form beside a live preview). */
export type SplitKey = "preparation" | "model" | "reference" | "theme";
const SPLIT_KEYS: readonly SplitKey[] = [
  "preparation",
  "model",
  "reference",
  "theme",
];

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

/** A plain decimal (`0.5`, `0.625`): no sign, exponent, hex or spaces. */
const RATIO = /^\d+(\.\d+)?$/;

/**
 * Each editor's share of the form pane from a cookie value written by
 * serializeSplit (`preparation:0.5|model:0.6|reference:0.5|theme:0.5`). The value
 * may be hand-edited: unknown keys and unreadable values are skipped, a
 * value out of range is clamped (SPLIT_MIN..SPLIT_MAX), and an editor
 * without a valid value gets an even split.
 */
export function parseSplit(
  value: string | undefined,
): Record<SplitKey, number> {
  const split: Record<SplitKey, number> = {
    preparation: 0.5,
    model: 0.5,
    reference: 0.5,
    theme: 0.5,
  };
  for (const part of (value ?? "").split("|")) {
    const pair = part.split(":");
    if (pair.length !== 2) continue;
    const [key, ratio] = pair as [string, string];
    if (!oneOf(SPLIT_KEYS, key) || !RATIO.test(ratio)) continue;
    split[key] = clampRatio(Number(ratio));
  }
  return split;
}

/**
 * The cookie value for every editor's split, clamped, in a fixed order.
 * Only letters, digits, `.`, `:` and `|`: nothing a cookie value cannot
 * hold unquoted.
 */
export function serializeSplit(split: Record<SplitKey, number>): string {
  return SPLIT_KEYS.map((key) => `${key}:${clampRatio(split[key])}`).join("|");
}

/**
 * The `document.cookie` assignment that stores the editors' splits for
 * this browser; the server reads it back (parseSplit) for the next first
 * paint, so a pane never jumps after load.
 */
export function splitCookie(split: Record<SplitKey, number>): string {
  return `${SPLIT_COOKIE}=${serializeSplit(split)}; Path=/; Max-Age=${PREFERENCE_MAX_AGE_S}; SameSite=Lax`;
}
