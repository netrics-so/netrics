"use client";

import type { Dashboard } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";
import {
  createContext,
  useContext,
  useRef,
  type Dispatch,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";

import type { StageSheet } from "@netrics/ui/components/stage-frame";

import type { StudioAction } from "@/lib/studio-document";
import type { StudioConnection } from "@/lib/studio-widgets";

import type {
  InspectorTab,
  UnfinishedTexts,
} from "../session/unfinished-texts";
import type { StudioSession } from "../session/use-studio-save";
import type { FormatView } from "../stage/use-format-view";
import type { useWidgetClipboard } from "../stage/use-widget-clipboard";
import type { StudioThemes } from "../studio-types";
import type { StageHandle } from "./use-stage-handle";
import type {
  StudioCatalog,
  StudioDegradableCatalogs,
} from "./use-studio-catalogs";
import type { StudioModel } from "./use-studio-model";

export type { StudioCatalog } from "./use-studio-catalogs";

/** A store-template update concerning this dashboard (11E), and its page. */
export type StudioStoreUpdate = {
  kind: "available" | "copy" | "archived" | "archivedCopy";
  href: string;
};

/**
 * What the Studio works with (spec "Architecture", `StudioContext`). The
 * essential lists (the canvas draws from them, or the editor cannot
 * start) are plain values: their read failing is the page's error state.
 * The degradable ones are `StudioCatalog`s with a load error and a retry.
 * The connectors list (logos beside a table's connection, #947) travels
 * inside `connections`, as before; without it there are no logos.
 */
export type StudioCatalogs = {
  connections: Record<string, StudioConnection>;
  themes: StudioThemes;
  storeUpdate: StudioStoreUpdate | null;
} & StudioDegradableCatalogs;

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

/** Where the stage's handle is kept once the stage registers it. */
export type StageHandleSlot = { current: StageHandle | null };

/**
 * The Studio's one context (spec "Architecture"; #1465): the ids, the
 * rights, `dispatch`, the catalogs with their load errors and retries,
 * the draft and what derives from it (`useStudioModel`), the canvas
 * environment, the stage's format view, the session (saving, the banner's
 * state) and the editor's own switches. The palette drag's outline is not
 * here (it changes with every pointer move: `use-pointer-store.ts`).
 */
export type StudioContextValue = StudioModel & {
  workspaceId: string;
  dashboardId: Dashboard["id"];
  locale: Locale;
  timeZone: string;
  can: { manageDevices: boolean; createGoals: boolean; publishData: boolean };
  dispatch: Dispatch<StudioAction>;
  catalogs: StudioCatalogs;
  /** The inspector's tab (a problem's link switches it). */
  inspectorTab: InspectorTab;
  setInspectorTab(tab: InspectorTab): void;
  /** The tablet's inspector sheet (720 to 1,019 px). */
  sheet: StageSheet;
  setSheet(sheet: StageSheet): void;
  /** The unfinished texts Save refuses on (session/unfinished-texts.ts). */
  unfinished: UnfinishedTexts;
  /** The stage's handle once it registers (`use-stage-handle.ts`). */
  stage: StageHandleSlot;
  /** The draft differs from the saved version (once per change of either). */
  isDirty: boolean;
  /** The draft differs, or a formula or a text is unfinished. */
  dirty: boolean;
  format: FormatView;
  session: StudioSession;
  clipboard: ReturnType<typeof useWidgetClipboard>;
  playing: boolean;
  setPlaying: Dispatch<SetStateAction<boolean>>;
  assigning: boolean;
  setAssigning: Dispatch<SetStateAction<boolean>>;
  /** The bar's h1: Discard and a save's fallback put the focus there. */
  heading: RefObject<HTMLHeadingElement | null>;
  /** The frame's collapsed regions (from 1,020 px), the bar's toggles. */
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  /**
   * How often the stage asked the rail's add list to open (the empty
   * slide's Add widget); 0 before the first ask. The rail answers each
   * new count.
   */
  addWidgetAsked: number;
  /** Shows the rail if it is collapsed and asks its add list to open. */
  askAddWidget: () => void;
  inspectorCollapsed: boolean;
  setInspectorCollapsed: (collapsed: boolean) => void;
  /**
   * Makes a link's target visible before the list focuses it: selects its
   * slide, widget and tab, lifts the tablet's sheet, shows the collapsed
   * region it is in, and leaves a preview or "All formats" for the
   * primary format's canvas.
   */
  reveal: (place: RevealPlace, at: RevealAt) => void;
};

const StudioContext = createContext<StudioContextValue | null>(null);

/** Whether two values hold the same members (each the same, `Object.is`). */
function sameMembers(a: object, b: object): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      Object.is(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
  );
}

/**
 * Gives the Studio's regions what they work with (StudioEditor provides
 * it). Memoised on what it holds: a value whose members are all the same
 * as before keeps the context as it was, so no reader renders for it.
 */
export function StudioProvider({
  value,
  children,
}: {
  value: StudioContextValue;
  children: ReactNode;
}): ReactElement {
  const held = useRef(value);
  if (!sameMembers(held.current, value)) held.current = value;
  return <StudioContext value={held.current}>{children}</StudioContext>;
}

/** The Studio's context; only inside StudioProvider. */
export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext);
  if (!value) throw new Error("useStudio() outside a StudioProvider");
  return value;
}

/** The stage handle's slot; null outside the Studio (use-stage-handle.ts). */
export function useStageSlot(): StageHandleSlot | null {
  return useContext(StudioContext)?.stage ?? null;
}

/** The Studio's unfinished-text registry; null outside the Studio. */
export function useUnfinishedRegistry(): UnfinishedTexts | null {
  return useContext(StudioContext)?.unfinished ?? null;
}

/**
 * A degradable list's load error inside the Studio, null while it is
 * there (and outside the Studio), for a control that words itself by it.
 */
export function useCatalogLoadError(
  catalog: keyof StudioDegradableCatalogs,
): string | null {
  return useContext(StudioContext)?.catalogs[catalog].loadError ?? null;
}

/**
 * A degradable list's load error with its retry inside the Studio, null
 * while the list is there (and outside the Studio): for a rebuilt control
 * that shows the error itself, as a package field's line with "Try
 * again" (the Currency field).
 */
export function useCatalogFailure(
  catalog: keyof StudioDegradableCatalogs,
): { loadError: string; retry: () => void } | null {
  const entry: StudioCatalog<unknown> | undefined =
    useContext(StudioContext)?.catalogs[catalog];
  return entry?.loadError
    ? { loadError: entry.loadError, retry: entry.retry }
    : null;
}
