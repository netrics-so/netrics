import type { BuiltinThemeView, WorkspaceTheme } from "@netrics/contracts";
import type { StudioPlacement } from "@netrics/domain";

import type { DragHandle, GridMetrics } from "@/lib/studio-grid";

// The types the Studio's modules share (web UI redesign, stage 5, Task 3):
// moved here unchanged from the views that defined them, so a rebuilt view
// and the goal flyout import them from one stable place.

/** The workspace's display currency and the currencies rates exist for. */
export interface StudioCurrency {
  displayCurrency: string | null;
  convertible: string[];
}

/** A widget's placement in a custom format, for the inspector's head. */
export interface FormatPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
  pages: number;
  hidden: boolean;
  /** The format's ratio, e.g. "9:16". */
  ratio: string;
}

/** A workspace image as the pickers list it. */
export interface PickableImage {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

/** An outline on the canvas: where a widget would go, and whether it may. */
export interface CanvasOutline {
  placement: StudioPlacement;
  blocked: boolean;
  label: string;
}

/** A drag in progress: the widget, what is held, and where it would land. */
export interface CanvasDrag {
  widgetId: string;
  handle: DragHandle;
  pointerId: number;
  startX: number;
  startY: number;
  start: StudioPlacement;
  placement: StudioPlacement;
  moved: boolean;
  metrics: GridMetrics;
}

/** A page of a custom layout the canvas edits (#284). */
export interface CanvasLayoutPage {
  /** The visible widgets of the page, at their placements in the format. */
  placements: ReadonlyArray<StudioPlacement & { id: string }>;
  /** Widgets placed automatically, waiting for review. */
  review: ReadonlySet<string>;
}

export interface StudioThemes {
  builtins: BuiltinThemeView[];
  custom: WorkspaceTheme[];
}
