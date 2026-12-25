/*
 * Per-browser display preferences (ADR 0033 sections 3 and 5). They live in
 * cookies so the server renders the first paint with them, without an
 * inline script. Anything missing or unknown falls back to the default.
 */

import { clampRatio } from "@netrics/ui/lib/split-ratio";

import {
  GET_STARTED_COOKIE,
  MENU_COOKIE,
  SPLIT_COOKIE,
  STUDIO_INSPECTOR_COOKIE,
  THEME_COOKIE,
} from "./preference-cookies";

export {
  GET_STARTED_COOKIE,
  MENU_COOKIE,
  SPLIT_COOKIE,
  STUDIO_INSPECTOR_COOKIE,
  THEME_COOKIE,
};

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

/** The Studio's inspector from 1,440 px: its default and limits in px. */
export const STUDIO_INSPECTOR = { width: 352, min: 304, max: 480 } as const;

/**
 * The Studio's inspector width from a cookie value written by
 * studioInspectorCookie (whole px); anything else is the default, a value
 * out of range is clamped.
 */
export function parseStudioInspector(value: string | undefined): number {
  if (!value || !/^\d{1,4}$/.test(value)) return STUDIO_INSPECTOR.width;
  return Math.min(
    STUDIO_INSPECTOR.max,
    Math.max(STUDIO_INSPECTOR.min, Number(value)),
  );
}

/**
 * The `document.cookie` assignment that keeps the Studio's inspector
 * width for this browser; the server reads it back for the next first
 * paint, so the inspector never jumps after load.
 */
export function studioInspectorCookie(px: number): string {
  return `${STUDIO_INSPECTOR_COOKIE}=${parseStudioInspector(String(Math.round(px)))}; Path=/; Max-Age=${PREFERENCE_MAX_AGE_S}; SameSite=Lax`;
}

/** A workspace id as the API writes it (a UUID, lowercase). */
const WORKSPACE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** How many workspaces this browser remembers "Get started" hidden for. */
export const GET_STARTED_HIDDEN_MAX = 20;

/**
 * The workspaces whose "Get started" this browser hid (the Overview's
 * card, spec "The first run, as one path"), oldest first, from a cookie
 * value written by getStartedHiddenCookie (`<id>.<id>`). Anything
 * malformed (an id that is not one, more than the cookie holds) is read
 * as nothing hidden: the card shows again, which is the safe side.
 */
export function parseGetStartedHidden(
  value: string | undefined,
): ReadonlySet<string> {
  if (!value) return new Set();
  const ids = value.split(".");
  if (
    ids.length > GET_STARTED_HIDDEN_MAX ||
    !ids.every((id) => WORKSPACE_ID.test(id))
  )
    return new Set();
  return new Set(ids);
}

/**
 * The `document.cookie` assignment that stores the workspaces with
 * "Get started" hidden, in the order given (the newest last): at most
 * GET_STARTED_HIDDEN_MAX, the newest kept. The server reads it back
 * (parseGetStartedHidden), so a hidden card never flashes.
 */
export function getStartedHiddenCookie(hidden: ReadonlySet<string>): string {
  const ids = [...hidden]
    .filter((id) => WORKSPACE_ID.test(id))
    .slice(-GET_STARTED_HIDDEN_MAX);
  return `${GET_STARTED_COOKIE}=${ids.join(".")}; Path=/; Max-Age=${PREFERENCE_MAX_AGE_S}; SameSite=Lax`;
}
