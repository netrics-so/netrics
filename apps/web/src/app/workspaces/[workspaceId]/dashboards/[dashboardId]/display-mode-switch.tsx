"use client";

import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { useEffect, useState } from "react";

import { DISPLAY_MODES, type DisplayMode } from "@netrics/domain";

import {
  browserStorage,
  initialDisplayMode,
  readDisplayMode,
  writeDisplayMode,
} from "@/lib/display-mode";
import { useT } from "@/lib/i18n/client";

/**
 * The page's display mode: null until mounted (the server cannot know the
 * screen), then the remembered choice or the default for this screen.
 * Choosing a mode remembers it in this browser; it is not URL state (spec
 * "URL state, in one table").
 */
export function useDisplayMode(
  initial: DisplayMode | null = null,
): [DisplayMode | null, (mode: DisplayMode) => void] {
  const [mode, setMode] = useState<DisplayMode | null>(initial);
  useEffect(() => {
    if (initial !== null) return;
    let coarsePointer = false;
    try {
      coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    } catch {
      // No media queries: a fine pointer, i.e. screen view.
    }
    setMode(
      initialDisplayMode({
        stored: readDisplayMode(browserStorage()),
        width: window.innerWidth,
        height: window.innerHeight,
        coarsePointer,
      }),
    );
  }, [initial]);
  const choose = (next: DisplayMode) => {
    setMode(next);
    writeDisplayMode(browserStorage(), next);
  };
  return [mode, choose];
}

const isMode = (value: string): value is DisplayMode =>
  (DISPLAY_MODES as readonly string[]).includes(value);

/**
 * "View: Scroll view / Screen view", a SegmentedControl whose label is
 * not shown (it sits alone in its row under the page header). Until the
 * browser's default is known (`mode` null) no segment is chosen. On phones
 * it keeps its natural width: SegmentedControl has no full-width variant
 * yet (#1303).
 */
export function DisplayModeSwitch({
  mode,
  onChange,
}: {
  mode: DisplayMode | null;
  onChange: (mode: DisplayMode) => void;
}) {
  const t = useT("dashboard");
  return (
    <SegmentedControl
      label={t("displayMode")}
      labelHidden
      data-testid="display-mode"
      value={mode}
      onValueChange={(next) => {
        if (isMode(next)) onChange(next);
      }}
      options={[
        { value: "scroll", label: t("scrollView") },
        { value: "screen", label: t("screenView") },
      ]}
    />
  );
}
