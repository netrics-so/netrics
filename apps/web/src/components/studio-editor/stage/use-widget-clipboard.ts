"use client";
import { useCallback, useMemo, useState } from "react";
import type { DashboardWidget } from "@netrics/contracts";
import { widgetName, type StudioAction } from "@/lib/studio-document";
import { useLocale, useT } from "@/lib/i18n/client";

/**
 * The Studio's widget clipboard: copy takes the selected widget, paste
 * puts it on the selected slide (this one or another), duplicate copies it
 * in place; only while `enabled` (the primary format, not during Play).
 * Each says whether it did something, so a key it does not take stays the
 * page's. The keys (Cmd/Ctrl+C, V, D) are the Studio's shortcuts
 * (session/use-studio-shortcuts.ts), which leave text fields and selected
 * page text to the browser. The clipboard lives in the editor, not the
 * system clipboard: a widget is only meaningful inside this dashboard.
 */
export function useWidgetClipboard(
  selected: DashboardWidget | null,
  dispatch: (action: StudioAction) => void,
  enabled: boolean,
) {
  const locale = useLocale();
  const t = useT("studio.clipboard");
  const [clipboard, setClipboard] = useState<DashboardWidget | null>(null);

  const copy = useCallback(() => {
    if (!enabled || !selected) return false;
    setClipboard(selected);
    dispatch({
      type: "announce",
      text: t("copied", { name: widgetName(selected, locale) }),
    });
    return true;
  }, [enabled, selected, dispatch, locale, t]);
  const paste = useCallback(() => {
    if (!enabled || !clipboard) return false;
    dispatch({ type: "pasteWidget", widget: clipboard });
    return true;
  }, [enabled, clipboard, dispatch]);
  const duplicate = useCallback(() => {
    if (!enabled || !selected) return false;
    dispatch({ type: "duplicateWidget", widgetId: selected.id });
    return true;
  }, [enabled, selected, dispatch]);

  // One object while nothing in it changes (the Studio's context holds it).
  return useMemo(
    () => ({ clipboard, copy, paste, duplicate }),
    [clipboard, copy, paste, duplicate],
  );
}
