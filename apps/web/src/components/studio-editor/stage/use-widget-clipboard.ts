"use client";
import { useCallback, useEffect, useState } from "react";
import type { DashboardWidget } from "@netrics/contracts";
import { widgetName, type StudioAction } from "@/lib/studio-document";
import { useLocale, useT } from "@/lib/i18n/client";
import { clipboardKey } from "./canvas-keys";

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The Studio's widget clipboard: Cmd/Ctrl+C copies the selected widget,
 * Cmd/Ctrl+V pastes it onto the selected slide (this one or another),
 * Cmd/Ctrl+D duplicates it. Text fields and selected page text keep the
 * browser's own copy and paste. The clipboard lives in the editor, not the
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
    if (selected) {
      setClipboard(selected);
      dispatch({
        type: "announce",
        text: t("copied", { name: widgetName(selected, locale) }),
      });
    }
  }, [selected, dispatch, locale, t]);
  const paste = useCallback(() => {
    if (clipboard) {
      dispatch({ type: "pasteWidget", widget: clipboard });
    }
  }, [clipboard, dispatch]);
  const duplicate = useCallback(() => {
    if (selected) {
      dispatch({ type: "duplicateWidget", widgetId: selected.id });
    }
  }, [selected, dispatch]);

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      const action = clipboardKey(event);
      if (!action || isTyping(event.target)) return;
      if (action !== "paste" && !selected) return;
      if (action === "copy" && window.getSelection()?.toString()) return;
      if (action === "paste" && !clipboard) return;
      event.preventDefault();
      ({ copy, paste, duplicate })[action]();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, selected, clipboard, copy, paste, duplicate]);

  return { clipboard, copy, paste, duplicate };
}
