"use client";

import {
  createContext,
  useContext,
  type Dispatch,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";

import type { StudioSession } from "../session/use-studio-save";
import type { FormatView } from "../stage/use-format-view";
import type { useWidgetClipboard } from "../stage/use-widget-clipboard";
import type { StudioModel } from "./use-studio-model";

/**
 * What changes with every edit (web UI redesign, stage 5, Task 8): the
 * draft and what derives from it (`useStudioModel`), the stage's format
 * view, the session (saving, the banner's state) and the editor's own
 * switches (Play, Show on screens, the slide whose deletion waits). The
 * regions read it here instead of through props; the slower-moving ids,
 * rights and catalogs are `StudioContext`'s.
 */
export type StudioModelValue = StudioModel & {
  format: FormatView;
  session: StudioSession;
  clipboard: ReturnType<typeof useWidgetClipboard>;
  playing: boolean;
  setPlaying: Dispatch<SetStateAction<boolean>>;
  assigning: boolean;
  setAssigning: Dispatch<SetStateAction<boolean>>;
  /** The bar's h1: Discard puts the focus there. */
  heading: RefObject<HTMLHeadingElement | null>;
  /**
   * The rail's slide deletion (until Task 10 rebuilds the rail): deleting
   * never asks since Task 13, so nothing waits (always null) and the
   * setter deletes the slide at once with the notice's Undo.
   */
  confirmDeleteSlide: null;
  setConfirmDeleteSlide: Dispatch<SetStateAction<string | null>>;
  /** The draft differs, or a formula or a text is unfinished. */
  dirty: boolean;
  /** The frame's collapsed regions (from 1,020 px), the bar's toggles. */
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  /**
   * How often the stage asked the rail's add list to open (the empty
   * slide's Add widget, Task 11); 0 before the first ask. The rail
   * answers each new count.
   */
  addWidgetAsked: number;
  /** Shows the rail if it is collapsed and asks its add list to open. */
  askAddWidget: () => void;
  inspectorCollapsed: boolean;
  setInspectorCollapsed: (collapsed: boolean) => void;
};

const StudioModelContext = createContext<StudioModelValue | null>(null);

export function StudioModelProvider({
  value,
  children,
}: {
  value: StudioModelValue;
  children: ReactNode;
}): ReactElement {
  return <StudioModelContext value={value}>{children}</StudioModelContext>;
}

/** The Studio's draft and session; only inside StudioModelProvider. */
export function useStudioModelContext(): StudioModelValue {
  const value = useContext(StudioModelContext);
  if (!value)
    throw new Error("useStudioModelContext() outside a StudioModelProvider");
  return value;
}
