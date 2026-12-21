"use client";

import { useSyncExternalStore } from "react";

import { SegmentedControl } from "@netrics/ui/components/segmented-control";

import { useT } from "@/lib/i18n/client";
import {
  parseTheme,
  themeCookie,
  type ThemePreference,
} from "@/lib/preferences";

/*
 * Light, dark or as the system (spec "Themes"), for this browser: in the
 * account menu. The choice applies at once, on <html data-theme>, which
 * the tokens read ("system" follows prefers-color-scheme live, in CSS),
 * and is stored in THEME_COOKIE, from which the server renders the next
 * first paint, so a reload has no flash.
 */

const THEMES: readonly ThemePreference[] = ["system", "light", "dark"];

/** Shows `theme` now and keeps it for this browser. */
export function applyTheme(theme: ThemePreference): void {
  document.documentElement.dataset.theme = theme;
  document.cookie = themeCookie(theme);
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/** The theme the page shows, as the server rendered it or set since. */
function shownTheme(): ThemePreference {
  return parseTheme(document.documentElement.dataset.theme);
}

/** The theme the page shows, kept up to date (the palette offers the others). */
export function useShownTheme(): ThemePreference {
  return useSyncExternalStore(subscribe, shownTheme, () => "system");
}

/**
 * menu (the default): the account menu's, the label above and the three
 * choices across the menu's width. row: one compact line for a footer
 * (the entry frame's), the visible label beside the choices at their
 * own width, wrapping under it when the line is too narrow.
 */
export function ThemeSetting({
  variant = "menu",
}: { variant?: "menu" | "row" } = {}) {
  const t = useT("shell.account");
  const theme = useShownTheme();
  return (
    <SegmentedControl
      label={t("appearance")}
      value={theme}
      onValueChange={(value) => applyTheme(parseTheme(value))}
      options={THEMES.map((value) => ({
        value,
        label: t(`themes.${value}`),
      }))}
      className={
        variant === "row"
          ? "flex-row flex-wrap items-center gap-x-3 gap-y-1.5"
          : "w-full [&>[data-slot=segmented-control]]:w-full"
      }
    />
  );
}
