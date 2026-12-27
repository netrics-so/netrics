"use client";

import { useCallback } from "react";

import { useStudio } from "../context/studio-context";
import { PlayMode } from "./play-mode";

/**
 * Play (spec "The top bar", item 19): the draft full screen from the
 * selected slide while the Studio plays; the focus goes back to the
 * page's heading when it ends. The Studio mounts it beside the frame
 * (`StudioLayers`' `play`).
 */
export function StudioPlay() {
  const {
    draft,
    slide,
    theme,
    env,
    primaryFormat,
    draftLayouts,
    playing,
    setPlaying,
    heading,
  } = useStudio();
  const stopPlaying = useCallback(() => setPlaying(false), [setPlaying]);
  return playing && slide ? (
    <PlayMode
      document={draft}
      tokens={theme.tokens}
      env={env}
      primaryFormat={primaryFormat}
      layouts={draftLayouts}
      startSlideId={slide.id}
      onClose={stopPlaying}
      returnFocusTo={heading}
    />
  ) : null;
}
