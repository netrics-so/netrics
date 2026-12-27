"use client";
import { useCallback, useState } from "react";

import { STUDIO_INSPECTOR, studioInspectorCookie } from "@/lib/preferences";

import { useStudio } from "../context/studio-context";
import { useSheetFollow } from "./use-sheet-follow";
import { useStudioShortcuts } from "./use-studio-shortcuts";
import { useUnsavedWork } from "./use-unsaved-work";

/**
 * What the Studio's frame works with in either tree: the unsaved-work
 * state (the chip and the leave question), the session's shortcuts, the
 * tablet's sheet that follows the selection, and the inspector's width
 * from 1,440 px, kept per browser (a cookie) so the next first paint has
 * it.
 */
export function useFrameState() {
  const model = useStudio();
  const { sheet, setSheet, state, dispatch, session, clipboard, playing } =
    model;
  const unsaved = useUnsavedWork();
  useStudioShortcuts(
    {
      save: () => void session.save(),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      copy: clipboard.copy,
      paste: clipboard.paste,
      duplicate: clipboard.duplicate,
    },
    { playing },
  );
  const onSheetChange = useSheetFollow(state.selectedWidgetId, sheet, setSheet);
  const [inspectorWidth, setInspectorWidth] = useState(
    model.load.inspectorWidth ?? STUDIO_INSPECTOR.width,
  );
  // Kept per browser, so the next first paint has it.
  const onInspectorWidthChange = useCallback((px: number) => {
    setInspectorWidth(px);
    document.cookie = studioInspectorCookie(px);
  }, []);
  return { unsaved, onSheetChange, inspectorWidth, onInspectorWidthChange };
}
