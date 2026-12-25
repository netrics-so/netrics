"use client";

import { useCallback, useEffect, useRef } from "react";

import type { StageSheet } from "@netrics/ui/components/stage-frame";

/**
 * Where the tablet's inspector sheet goes (spec "Tablet"; decided once,
 * here, for every tablet state of the stage): the Studio opens with it
 * peeking; selecting a widget moves a peeking sheet to half, unless the
 * person collapsed it to peek since the last selection (they mean it); a
 * sheet at half or full stays (never moved down); deselecting leaves it
 * where it is. Pure.
 */
export function nextSheet(
  current: StageSheet,
  event: "open" | "select" | "deselect",
  collapsedSinceLastSelection: boolean,
): StageSheet {
  switch (event) {
    case "open":
      return "peek";
    case "select":
      return current === "peek" && !collapsedSinceLastSelection
        ? "half"
        : current;
    case "deselect":
      return current;
  }
}

/**
 * The sheet follows the selection by `nextSheet`. Returns the sheet's
 * change handler for the frame, which remembers a person's collapse.
 * When the Studio opens with a widget selected, the sheet starts at half.
 */
export function useSheetFollow(
  selectedWidgetId: string | null,
  sheet: StageSheet,
  setSheet: (sheet: StageSheet) => void,
): (sheet: StageSheet) => void {
  const collapsed = useRef(false);
  const shown = useRef<string | null>(null);
  const latest = useRef(sheet);
  useEffect(() => {
    latest.current = sheet;
  });
  useEffect(() => {
    const before = shown.current;
    shown.current = selectedWidgetId;
    if (selectedWidgetId === before) return;
    if (selectedWidgetId === null) {
      setSheet(nextSheet(latest.current, "deselect", collapsed.current));
      return;
    }
    const next = nextSheet(latest.current, "select", collapsed.current);
    collapsed.current = false;
    if (next !== latest.current) setSheet(next);
  }, [selectedWidgetId, setSheet]);
  return useCallback(
    (next: StageSheet) => {
      if (next === "peek") collapsed.current = true;
      setSheet(next);
    },
    [setSheet],
  );
}
