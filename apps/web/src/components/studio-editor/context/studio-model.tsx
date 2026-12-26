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

import type { InspectorTab } from "../session/unfinished-texts";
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
/**
 * Where a link to a problem or a blocker leads: a widget on the canvas, a
 * slide's row in the rail, or a field in the inspector.
 */
export type RevealPlace = "canvas" | "rail" | "inspector";

/** What `reveal` selects on the way: the slide, the widget, the tab. */
export type RevealAt = {
  slideId: string | null;
  /** Left as it is when undefined (a slide's row). */
  widgetId?: string | null;
  tab?: InspectorTab;
};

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
  /**
   * Makes a link's target visible before the list focuses it (final
   * review A-I3): selects its slide, widget and tab, lifts the tablet's
   * sheet, shows the collapsed region it is in, and leaves a preview or
   * "All formats" for the primary format's canvas.
   */
  reveal: (place: RevealPlace, at: RevealAt) => void;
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

/**
 * The Studio's draft and session, or null outside StudioModelProvider
 * (a part that also renders on its own, as the problems list in a test).
 */
export function useOptionalStudioModel(): StudioModelValue | null {
  return useContext(StudioModelContext);
}
