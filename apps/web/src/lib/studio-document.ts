import type {
  CreateDashboardRequest,
  Dashboard,
  DashboardSettings,
  DashboardSlide,
  DashboardSlideInput,
  DashboardWidget,
  DashboardWidgetInput,
  FormatWarning,
  ReplaceDashboardRequest,
  SlideLayout,
} from "@netrics/contracts";
import {
  DEFAULT_THEME_KEY,
  SCREEN_FORMATS,
  SLIDE_SECONDS,
  STUDIO_LIMITS,
  STUDIO_MIN_WIDGET_SIZE,
  isBuiltinThemeKey,
  dataWidgetCost,
  isInsideFormatGrid,
  measureInteractionDimension,
  meetsMinimumSize,
  placementsOverlap,
  type CustomLayout,
  type DashboardDataFilter,
  type Locale,
  type ScreenFormat,
  type StudioPlacement,
  type WidgetType,
  RESOURCE_DIMENSION,
  filterMappingDimensions,
  measureQueryBinding,
} from "@netrics/domain";

import { webTranslator } from "./i18n/catalogs";

import {
  nearestFreePlacement,
  nudgePlacement,
  placementBlocker,
  resizePlacement,
  samePlacement,
} from "./studio-grid";
import { formatRatio } from "./studio-formats";
import { widgetInputProblem } from "./studio-inspector";
import { CUSTOM_PAGES } from "./studio-limits";
import { ROWS_DEFAULT_SIZE } from "./studio-rows";
import { withAddedMappings, type AddedMapping } from "./studio-tables";
import {
  addPage,
  autoAsCustom,
  splitOverflow,
  confirmPlacements,
  copyLayouts,
  customLayoutOf,
  layoutsForSave,
  moveInLayout,
  moveToPage,
  removePage,
  setHidden,
  withLayout,
  withoutWidget,
  type LayoutEdit,
  type LayoutMove,
} from "./studio-layouts";
import { slideScopeFollow, slideTitle } from "./studio-widgets";
import type { ProductApps, SlideFilterScope } from "@netrics/domain";

// The Studio's draft of one dashboard (ADR 0015, section 9): the document
// as the user edits it, what is selected, and undo history. Everything here
// is pure, so the editor's behaviour is tested without a browser. The
// document is saved as a whole with an explicit Save (no autosave): screens
// show a dashboard as soon as it is saved.

/**
 * A slide in the draft; its position is its index. Its custom layouts per
 * format (ADR 0017 section 4, #284) are edited with the document and
 * saved with it; missing `layouts` (a draft built without them) leaves the
 * stored ones as they are. Format warnings are computed, not edited.
 */
export type StudioSlide = Omit<
  DashboardSlide,
  "position" | "layouts" | "formatWarnings"
> & { layouts?: SlideLayout[] };

/** What a Save sends: name, project, settings, slides and widgets. */
export interface StudioDocument {
  name: string;
  projectId: string | null;
  settings: DashboardSettings;
  slides: StudioSlide[];
  /**
   * The format widgets are placed in (ADR 0017); missing: `16x9`. Changed
   * only by a save that re-bases the dashboard (see `toReplaceRequest`).
   */
  primaryFormat?: ScreenFormat;
}

/** The document's primary format. */
export function primaryOf(document: Pick<StudioDocument, "primaryFormat">) {
  return document.primaryFormat ?? "16x9";
}

/** A saved slide's readability warnings per format, by slide id. */
export type SlideWarnings = ReadonlyMap<string, readonly FormatWarning[]>;

/**
 * The document as last loaded or saved, with its slides' format warnings
 * as the server computed them for that version (ADR 0017 §6, #280: the
 * bar's "formats to check"). Only the `saved` and `reload` actions set it.
 */
export type SavedDocument = StudioDocument & { slideWarnings: SlideWarnings };

/** The saved version as a document (its warnings left out). */
export function savedDocument(saved: SavedDocument): StudioDocument {
  const { slideWarnings: _warnings, ...document } = saved;
  return document;
}

/** The saved version of `dashboard`, its draft document `document`. */
function toSaved(
  dashboard: Dashboard,
  document: StudioDocument,
): SavedDocument {
  return {
    ...document,
    slideWarnings: new Map(
      dashboard.slides.map((slide) => [slide.id, slide.formatWarnings]),
    ),
  };
}

export interface StudioState {
  dashboardId: string;
  /** The server version the draft is based on (sent with Save). */
  version: number;
  /** The document as last loaded or saved, with its format warnings. */
  saved: SavedDocument;
  draft: StudioDocument;
  selectedSlideId: string;
  /** Null: the slide (and dashboard settings) are being edited. */
  selectedWidgetId: string | null;
  /** Earlier drafts, newest last, for undo. */
  past: StudioDocument[];
  /** Undone drafts, newest last, for redo. */
  future: StudioDocument[];
  /**
   * The typing run going on: the field and target of the last edit that
   * said `step: "typing"`, or null. The next typing edit of the same field
   * of the same target joins its undo step; any other action, or the
   * field losing the focus (`endTyping`), ends the run.
   */
  typing: TypingRun | null;
  /** For the polite live region; the counter makes a repeat re-announce. */
  announcement: { id: number; text: string } | null;
  /** The editor's language: announcements and problems use it. */
  locale: Locale;
  /**
   * A save is running: actions that change the draft (undo and redo too)
   * are ignored until it answers, so the server's copy replaces nothing
   * newer (#1022).
   */
  frozen?: boolean;
  /**
   * Advanced by every change of the draft or the history (an edit, undo,
   * redo, discard, reload, a save's answer); never capped, unlike the
   * history. A notice's Undo acts only while it is the revision its
   * deletion made (use-removal-notice.ts).
   */
  revision: number;
  /**
   * A widget's key for the inspector's parts, when it is not its id: a
   * save gives a widget the server did not know an id of its own, and
   * its parts (the order of its filter rows, a held text) stay mounted
   * under the key it had before (`widgetKey`).
   */
  widgetKeys?: Readonly<Record<string, string>>;
}

/**
 * What the inspector keys a widget's parts by: its id, or the key it had
 * before a save gave it its id.
 */
export function widgetKey(
  state: Pick<StudioState, "widgetKeys">,
  widgetId: string,
): string {
  return state.widgetKeys?.[widgetId] ?? widgetId;
}

/**
 * The keys of a save's answer: each widget the save gave a new id keeps
 * the key of the widget at its place in the draft that was sent (the
 * server keeps the order of the slides and their widgets).
 */
function savedWidgetKeys(
  state: StudioState,
  document: StudioDocument,
): Readonly<Record<string, string>> {
  const keys: Record<string, string> = {};
  document.slides.forEach((slide, slideIndex) => {
    const sent = state.draft.slides[slideIndex]?.widgets ?? [];
    slide.widgets.forEach((widget, index) => {
      const before = sent[index];
      if (!before || before.type !== widget.type) return;
      const key = widgetKey(state, before.id);
      if (key !== widget.id) keys[widget.id] = key;
    });
  });
  return keys;
}

/** What a refused save named of a rows widget: its source and columns. */
export interface RefusedRows {
  source: unknown;
  columns: string[];
}

/**
 * Whether a confirmation for a refused rows widget still applies to it as
 * the draft has it now (#1022): the same widget, still rows, on the same
 * source and version, showing the same columns. Field ids are not
 * qualified by their table, so a confirmation never carries over to
 * another source.
 */
export function personalConfirmationApplies(
  document: StudioDocument,
  widgetId: string,
  refused: RefusedRows,
): boolean {
  const widget = document.slides
    .flatMap((slide) => slide.widgets)
    .find((entry) => entry.id === widgetId);
  if (widget?.type !== "rows") return false;
  return (
    stableStringify(widget.binding.source) ===
      stableStringify(refused.source) &&
    widget.binding.columns.map((column) => column.id).join("\u0000") ===
      refused.columns.join("\u0000")
  );
}

/**
 * The step of a number or colour field's change: typed text joins a
 * typing run; a step (the arrows, the steppers) or a pick is its own.
 */
export function typedStep(how: string): EditStep | undefined {
  return how === "typed" ? "typing" : undefined;
}

/**
 * The step of a change of a shared filter's value: a range's From and To
 * are typed, except a date's, picked in the browser's date picker; a
 * values filter's values are chosen.
 */
export function filterValueStep(
  filter: Pick<DashboardDataFilter, "mode" | "type">,
): EditStep | undefined {
  return filter.mode === "range" && filter.type !== "date"
    ? "typing"
    : undefined;
}

/** What a typing edit joins on: one field of one target. */
export type TypingRun = { field: string; target: string };

/**
 * "typing": the edit comes from typing in a field (or dragging a slider)
 * and joins the undo step before it while the run goes on (`TypingRun`).
 * Without it an edit is an undo step of its own.
 */
export type EditStep = "typing";

/** What the draft may still do while a save runs. */
const WHILE_FROZEN = new Set<StudioAction["type"]>([
  "endTyping",
  "selectSlide",
  "selectWidget",
  "announce",
  "saved",
  "reload",
  "freeze",
]);

/** A widget as the add menu creates it: no id or placement yet. */
export type NewWidget = DistributiveOmit<
  DashboardWidget,
  "id" | "x" | "y" | "w" | "h"
>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

/** The fields of a widget the inspector edits (title, text, options, …). */
export type WidgetPatch = Partial<
  DistributiveOmit<DashboardWidget, "id" | "type">
>;

export type SlidePatch = Partial<
  Pick<
    StudioSlide,
    | "name"
    | "durationSeconds"
    | "enabled"
    | "background"
    | "logoImageId"
    | "scope"
  >
>;

export type StudioAction =
  | { type: "selectSlide"; slideId: string }
  | { type: "selectWidget"; widgetId: string | null }
  | { type: "rename"; name: string; step?: EditStep }
  | { type: "setProject"; projectId: string | null }
  | {
      type: "updateSettings";
      patch: Partial<DashboardSettings>;
      step?: EditStep;
    }
  | { type: "addSlide" }
  | { type: "duplicateSlide"; slideId: string }
  | { type: "deleteSlide"; slideId: string }
  | { type: "moveSlide"; slideId: string; to: number }
  | {
      type: "updateSlide";
      slideId: string;
      patch: SlidePatch;
      step?: EditStep;
    }
  /**
   * A new widget in the first free spot; `addMappings` (proposed for its
   * table, #947) join the filters as they are, in the same step, and only
   * when the widget is placed (#1022).
   */
  | {
      type: "addWidget";
      widget: NewWidget;
      addMappings?: AddedMapping[];
      /** Its id, chosen by the caller (to name its scope later). */
      id?: string;
    }
  /**
   * `dataFilters`: the shared filters as the change leaves them (the
   * mappings proposed for a table the widget now reads), applied in the
   * same edit, so one Undo takes both back (#1016).
   */
  | {
      type: "updateWidget";
      widgetId: string;
      patch: WidgetPatch;
      dataFilters?: DashboardDataFilter[];
      /** Ignored with `dataFilters`: a change with its mappings is a step. */
      step?: EditStep;
    }
  | { type: "deleteWidget"; widgetId: string }
  /**
   * A finished drag on the canvas: one undo step, refused on overlap. With
   * a `format` other than the primary it moves the widget in the slide's
   * custom layout of that format (#284), and so do the two below.
   */
  | {
      type: "placeWidget";
      widgetId: string;
      placement: StudioPlacement;
      format?: ScreenFormat;
      /** "typing": a number typed in the Layout tab. */
      step?: EditStep;
    }
  /** Arrow keys: one cell that way (over widgets in the way). */
  | {
      type: "nudgeWidget";
      widgetId: string;
      dx: number;
      dy: number;
      format?: ScreenFormat;
    }
  /** Shift+Arrow keys: one cell wider, narrower, taller or shorter. */
  | {
      type: "resizeWidgetBy";
      widgetId: string;
      dw: number;
      dh: number;
      format?: ScreenFormat;
    }
  // Custom layouts per format (ADR 0017 section 4, #284)
  /** "Customize": the format's auto layout becomes the slide's own. */
  | { type: "customizeFormat"; slideId: string; format: ScreenFormat }
  /** "Back to automatic": the slide's custom layout is removed. */
  | { type: "resetFormat"; slideId: string; format: ScreenFormat }
  | { type: "addLayoutPage"; slideId: string; format: ScreenFormat }
  | {
      type: "removeLayoutPage";
      slideId: string;
      format: ScreenFormat;
      page: number;
    }
  | {
      type: "moveWidgetToPage";
      widgetId: string;
      format: ScreenFormat;
      page: number;
    }
  /** Hide in (or show again in) one format; `page`: where to show it. */
  | {
      type: "setWidgetHidden";
      widgetId: string;
      format: ScreenFormat;
      hidden: boolean;
      page?: number;
    }
  /**
   * "Move the overflow to new slides" (#298): every slide that continues
   * on more pages in `format` is split into one slide per page.
   */
  | { type: "moveOverflowToSlides"; format: ScreenFormat }
  /** "Looks good": one widget's review flag, or every flag of the slide. */
  | {
      type: "confirmPlacement";
      slideId: string;
      format: ScreenFormat;
      widgetId: string | null;
    }
  /** Merges into the widget's type-specific options (#225). */
  | {
      type: "updateWidgetOptions";
      widgetId: string;
      patch: object;
      step?: EditStep;
    }
  /**
   * The widget becomes another type (#225): `widget` holds its new fields
   * (see convertWidget); id and position stay, and the size grows to the
   * new type's minimum where there is room.
   */
  | {
      type: "changeWidgetType";
      widgetId: string;
      widget: NewWidget;
      /**
       * The mappings proposed for the new type's table (#948 review):
       * added to the filters as they are, with it, in the same step, or
       * not at all when the change is refused.
       */
      addMappings?: AddedMapping[];
    }
  /** Cmd/Ctrl+D: a copy on the same slide, in the nearest free spot. */
  | { type: "duplicateWidget"; widgetId: string }
  /** Cmd/Ctrl+V: a copied widget onto the selected slide. */
  | { type: "pasteWidget"; widget: DashboardWidget }
  /** A new widget dropped from the add menu at a spot on the canvas. */
  | {
      type: "addWidgetAt";
      widget: NewWidget;
      placement: StudioPlacement;
      addMappings?: AddedMapping[];
      /** Its id, chosen by the caller (to name its scope later). */
      id?: string;
    }
  /** A typing field lost the focus: the typing run ends. */
  | { type: "endTyping" }
  /**
   * The name of a widget's scope ("All apps", #194), read after its
   * metric was picked: written into the step that picked it, not as a
   * step of its own (see `nameScope`). Nothing while the widget (or the
   * compare's `side`) shows another metric, one resource, or a name.
   */
  | {
      type: "nameScope";
      widgetId: string;
      side?: "denominator";
      connectionId: string;
      metricKey: string;
      name: string;
    }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "discard" }
  /**
   * The server's copy after a Save: the new base, the draft follows it
   * (the draft did not change while the save ran: `freeze`).
   */
  | { type: "saved"; dashboard: Dashboard }
  /**
   * Personal fields of a rows widget confirmed after a save was refused
   * (#948 review): the fields newly confirmed, added to its binding as it
   * is now, and only while it still shows what was refused (`refused`:
   * its source, version and columns then); otherwise nothing (#1022).
   */
  | {
      type: "confirmPersonalFields";
      widgetId: string;
      fields: string[];
      refused: RefusedRows;
    }
  /**
   * A save (or a copy) is running (#1022): the draft stays as sent until
   * it answers, so the server's copy (its ids, the field types it
   * recorded, a re-based primary format) replaces no newer edit.
   */
  | { type: "freeze"; frozen: boolean }
  /** The server's copy replaces the draft (after a conflict). */
  | { type: "reload"; dashboard: Dashboard }
  | { type: "announce"; text: string };

const HISTORY_LIMIT = 100;

export function toDocument(dashboard: Dashboard): StudioDocument {
  return {
    name: dashboard.name,
    projectId: dashboard.projectId,
    settings: { ...dashboard.settings },
    primaryFormat: dashboard.primaryFormat,
    slides: dashboard.slides.map(
      ({ position: _position, formatWarnings: _warnings, ...slide }) => ({
        ...slide,
        widgets: slide.widgets.map((widget) => ({ ...widget })),
        layouts: (slide.layouts ?? []).map((layout) => ({
          ...layout,
          placements: layout.placements.map((placement) => ({
            ...placement,
          })),
        })),
      }),
    ),
  };
}

export function initialStudioState(
  dashboard: Dashboard,
  locale: Locale,
): StudioState {
  const document = toDocument(dashboard);
  return {
    dashboardId: dashboard.id,
    version: dashboard.version,
    saved: toSaved(dashboard, document),
    draft: document,
    selectedSlideId: document.slides[0]?.id ?? "",
    selectedWidgetId: null,
    past: [],
    future: [],
    typing: null,
    announcement: null,
    locale,
    revision: 0,
  };
}

/** Whether a slide's scope value names a linked product (`product:<id>`). */
function namesProduct(value: SlideFilterScope[string] | undefined): boolean {
  return (
    value?.kind === "values" &&
    value.values.some(
      (raw) => typeof raw === "string" && raw.startsWith("product:"),
    )
  );
}

/** The Studio's messages about the document, in `locale`. */
function messages(locale: Locale) {
  return webTranslator(locale, "studio.document");
}

/** JSON with sorted keys, so equal documents compare equal. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : inner,
  );
}

export function documentsEqual(a: StudioDocument, b: StudioDocument) {
  return stableStringify(a) === stableStringify(b);
}

/** The keys of a document, for the cheap check before the deep one. */
const DOCUMENT_KEYS = [
  "name",
  "projectId",
  "settings",
  "slides",
  "primaryFormat",
] as const satisfies ReadonlyArray<keyof StudioDocument>;
// Every member of a document is in the list: a new one fails to compile
// here until it is added (else an edit to it alone would read as clean).
const allDocumentKeys: Exclude<
  keyof StudioDocument,
  (typeof DOCUMENT_KEYS)[number]
> extends never
  ? true
  : false = true;
void allDocumentKeys;

/** Unsaved changes: the draft differs from the last loaded or saved copy. */
export function isDirty(state: Pick<StudioState, "draft" | "saved">): boolean {
  const { draft, saved } = state;
  // The saved version's own parts (loaded, saved, discarded to): clean.
  if (DOCUMENT_KEYS.every((key) => draft[key] === saved[key])) return false;
  return !documentsEqual(draft, savedDocument(saved));
}

export function selectedSlide(state: StudioState): StudioSlide | undefined {
  return (
    state.draft.slides.find((slide) => slide.id === state.selectedSlideId) ??
    state.draft.slides[0]
  );
}

export function selectedWidget(state: StudioState): DashboardWidget | null {
  if (!state.selectedWidgetId) {
    return null;
  }
  return (
    selectedSlide(state)?.widgets.find(
      (widget) => widget.id === state.selectedWidgetId,
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Placement

/** The size the add menu gives a new widget, when there is room. */
export const DEFAULT_WIDGET_SIZE: Readonly<
  Record<WidgetType, { w: number; h: number }>
> = {
  metric: { w: 4, h: 3 },
  line: { w: 6, h: 4 },
  bar: { w: 6, h: 4 },
  image: { w: 3, h: 3 },
  text: { w: 4, h: 2 },
  clock: { w: 3, h: 2 },
  // Its minimum (ADR 0019 section 2).
  table: { w: 4, h: 4 },
  status: { w: 3, h: 3 },
  compare: { w: 4, h: 3 },
  // Its minimum (ADR 0019 section 8).
  countdown: { w: 3, h: 2 },
  // Its minimum (ADR 0019 section 5): the ring with the target line.
  gauge: { w: 3, h: 3 },
  review: { w: 4, h: 3 },
  measure: { w: 4, h: 3 },
  // Room for a few items with their images (#810).
  items: { w: 6, h: 4 },
  // A few rows of a list (#875).
  state: { w: 4, h: 4 },
  // A column head and a few rows (#948).
  rows: ROWS_DEFAULT_SIZE,
};

/**
 * Where a new widget of `type` goes on a slide: the first free spot in
 * reading order at its default size, else at its minimum size; null when
 * the slide has no room for it. On the grid of `format` (the primary).
 */
export function findFreePlacement(
  widgets: readonly StudioPlacement[],
  type: WidgetType,
  format: ScreenFormat = "16x9",
): StudioPlacement | null {
  const { columns, rows } = SCREEN_FORMATS[format];
  for (const size of [
    {
      w: Math.min(DEFAULT_WIDGET_SIZE[type].w, columns),
      h: Math.min(DEFAULT_WIDGET_SIZE[type].h, rows),
    },
    STUDIO_MIN_WIDGET_SIZE[type],
  ]) {
    for (let y = 0; y + size.h <= rows; y++) {
      for (let x = 0; x + size.w <= columns; x++) {
        const candidate = { x, y, ...size };
        if (!widgets.some((other) => placementsOverlap(candidate, other))) {
          return candidate;
        }
      }
    }
  }
  return null;
}

/**
 * The placement of a widget that becomes `type`: the same, grown to the
 * type's minimum size where it is smaller (kept inside the grid, moved
 * left or up when it would leave it); null when the grown widget would
 * overlap another.
 */
export function grownPlacement(
  placement: StudioPlacement,
  type: WidgetType,
  others: readonly StudioPlacement[],
  format: ScreenFormat = "16x9",
): StudioPlacement | null {
  const { columns, rows } = SCREEN_FORMATS[format];
  const minimum = STUDIO_MIN_WIDGET_SIZE[type];
  const w = Math.max(placement.w, minimum.w);
  const h = Math.max(placement.h, minimum.h);
  const candidate = {
    x: Math.max(0, Math.min(placement.x, columns - w)),
    y: Math.max(0, Math.min(placement.y, rows - h)),
    w,
    h,
  };
  if (
    w > columns ||
    h > rows ||
    others.some((other) => placementsOverlap(candidate, other))
  ) {
    return null;
  }
  return candidate;
}

/** Why a widget of `type` cannot be added to a slide, or null. */
export function addWidgetBlocker(
  document: StudioDocument,
  slide: StudioSlide,
  type: WidgetType,
  locale: Locale,
): string | null {
  const limit = widgetLimitBlocker(document, slide, type, locale);
  if (limit) {
    return limit;
  }
  if (!findFreePlacement(slide.widgets, type, primaryOf(document))) {
    return messages(locale)("noSpace");
  }
  return null;
}

/**
 * The draft's metric queries toward `STUDIO_LIMITS.dataWidgets`: a compare
 * widget counts twice (ADR 0019 section 2).
 */
export function dataWidgetCount(document: StudioDocument): number {
  return document.slides
    .flatMap((slide) => slide.widgets)
    .reduce((sum, widget) => sum + dataWidgetCost(widget.type), 0);
}

/**
 * The index a dragged slide lands on: `insertAt` is the gap it is dropped
 * in (0 before the first slide … n after the last), counted before the
 * slide is taken out.
 */
export function reorderTarget(from: number, insertAt: number): number {
  return insertAt > from ? insertAt - 1 : insertAt;
}

/**
 * The gap a pointer at `y` points to, given the vertical midpoints of the
 * slides in the rail (top to bottom).
 */
export function insertionIndex(midpoints: readonly number[], y: number) {
  const index = midpoints.findIndex((midpoint) => y < midpoint);
  return index === -1 ? midpoints.length : index;
}

// ---------------------------------------------------------------------------
// Validation (shown at the slide and widget, before Save)

export interface StudioProblem {
  /** Null: the dashboard itself. */
  slideId: string | null;
  widgetId: string | null;
  message: string;
  /**
   * A widget's problem whose fields are on its Layout tab (outside the
   * grid, too small, overlapping); missing: its Data (or Content) tab.
   */
  tab?: "layout";
}

function durationOk(seconds: number) {
  return (
    Number.isInteger(seconds) &&
    seconds >= SLIDE_SECONDS.min &&
    seconds <= SLIDE_SECONDS.max
  );
}

/**
 * What the server would refuse, found before saving: names, durations,
 * limits, and every widget outside the grid, below its minimum size or
 * overlapping another (the same rules as slideLayoutProblem).
 */
export function documentProblems(
  document: StudioDocument,
  locale: Locale,
  /**
   * The linked products of the draft's shared filters with their member
   * apps (#777, loadDraftProductApps): a connection widget follows a
   * product slide through them, as the server validates it. Null: not
   * known (still loading, or the request failed); a widget on a slide
   * scoped to a product is then left to the server, so the Studio never
   * blocks a save the server accepts.
   */
  productApps: ProductApps | null = {},
): StudioProblem[] {
  const t = messages(locale);
  const seconds = { min: SLIDE_SECONDS.min, max: SLIDE_SECONDS.max };
  const problems: StudioProblem[] = [];
  const dashboard = (message: string) =>
    problems.push({ slideId: null, widgetId: null, message });
  if (document.name.trim() === "") {
    dashboard(t("problems.nameMissing"));
  } else if (document.name.trim().length > 100) {
    dashboard(t("problems.nameTooLong", { max: 100 }));
  }
  if (!durationOk(document.settings.defaultSlideSeconds)) {
    dashboard(t("problems.defaultDuration", seconds));
  }
  if (document.slides.length > STUDIO_LIMITS.slides) {
    dashboard(t("limits.slides", { max: STUDIO_LIMITS.slides }));
  }
  if (dataWidgetCount(document) > STUDIO_LIMITS.dataWidgets) {
    dashboard(t("limits.dataWidgets", { max: STUDIO_LIMITS.dataWidgets }));
  }
  document.slides.forEach((slide, index) => {
    const title = slideTitle(slide, index, locale);
    const atSlide = (message: string, widgetId: string | null = null) =>
      problems.push({ slideId: slide.id, widgetId, message });
    if (
      slide.name !== null &&
      slide.name.trim().length > STUDIO_LIMITS.slideNameLength
    ) {
      atSlide(
        t("problems.slideNameTooLong", {
          slide: title,
          max: STUDIO_LIMITS.slideNameLength,
        }),
      );
    }
    if (slide.durationSeconds !== null && !durationOk(slide.durationSeconds)) {
      atSlide(t("problems.slideDuration", { slide: title, ...seconds }));
    }
    if (slide.widgets.length > STUDIO_LIMITS.widgetsPerSlide) {
      atSlide(
        t("problems.slideWidgets", {
          slide: title,
          max: STUDIO_LIMITS.widgetsPerSlide,
        }),
      );
    }
    slide.widgets.forEach((widget, widgetIndex) => {
      const at = (message: string) =>
        atSlide(t("problems.atSlide", { slide: title, message }), widget.id);
      // Where it is placed: its Layout tab's fields.
      const atLayout = (message: string) =>
        problems.push({
          slideId: slide.id,
          widgetId: widget.id,
          message: t("problems.atSlide", { slide: title, message }),
          tab: "layout",
        });
      const name = widgetName(widget, locale);
      // A widget that follows the slide's scope through its resource needs
      // no exclusion of those filters (#707).
      const follow = slideScopeFollow(widget, slide.scope, productApps ?? {});
      if (follow?.conflict)
        at(
          webTranslator(locale, "data.dashboard")("slideScopeConflict", {
            name,
          }),
        );
      for (const filter of document.settings.dataFilters ?? []) {
        if (!filter.fixedValue && follow?.follows.includes(filter.id)) continue;
        if (
          productApps === null &&
          follow &&
          !filter.fixedValue &&
          namesProduct(slide.scope?.[filter.id])
        )
          continue;
        // The source whose mappings a model- or table-bound widget
        // follows: a rows widget's is its binding's `source` (#948).
        const source =
          widget.type === "rows"
            ? widget.binding.source
            : widget.type === "measure" ||
                widget.type === "items" ||
                widget.type === "state"
              ? widget.binding
              : null;
        const exclusions =
          widget.type === "measure" ||
          widget.type === "items" ||
          widget.type === "state" ||
          widget.type === "rows"
            ? widget.binding.exclusions
            : (widget.filterExclusions ?? []);
        const excluded = exclusions.find(
          (exclusion) => exclusion.filterId === filter.id,
        );
        if (
          dataWidgetCost(widget.type) > 0 &&
          ((!excluded &&
            (!source || !filterMappingDimensions(filter, source).length)) ||
            (excluded && (!excluded.reason.trim() || filter.fixedValue)))
        )
          at(
            webTranslator(locale, "data.dashboard")(
              // A table-bound widget maps a field of its table (#947).
              (widget.type === "measure" && "table" in widget.binding) ||
                (widget.type === "rows" && "table" in widget.binding.source)
                ? "filterTableProblem"
                : "filterProblem",
              { name, filter: filter.name },
            ),
          );
      }
      if (widget.type === "measure" && widget.binding.interaction) {
        const filterId = widget.binding.interaction.filterId;
        try {
          measureInteractionDimension(
            document.settings.dataFilters ?? [],
            measureQueryBinding(widget.binding),
            widget.options.view,
          );
        } catch {
          at(
            webTranslator(locale, "data.dashboard")("interactionProblem", {
              name,
              filter:
                document.settings.dataFilters?.find(
                  (filter) => filter.id === filterId,
                )?.name ?? filterId,
            }),
          );
        }
      }
      if (!isInsideFormatGrid(widget, primaryOf(document))) {
        atLayout(t("problems.outside", { name }));
      } else if (!meetsMinimumSize(widget.type, widget)) {
        const minimum = STUDIO_MIN_WIDGET_SIZE[widget.type];
        atLayout(t("problems.tooSmall", { name, w: minimum.w, h: minimum.h }));
      }
      const overlaps = slide.widgets.some(
        (other, otherIndex) =>
          otherIndex !== widgetIndex && placementsOverlap(widget, other),
      );
      if (overlaps) {
        atLayout(t("problems.overlaps", { name }));
      }
      if (widget.title !== null && widget.title.trim() === "") {
        at(t("problems.emptyTitle", { name }));
      } else if (
        widget.title !== null &&
        widget.title.trim().length > STUDIO_LIMITS.widgetTitleLength
      ) {
        at(
          t("problems.titleTooLong", {
            name,
            max: STUDIO_LIMITS.widgetTitleLength,
          }),
        );
      }
      if (widget.type === "text") {
        if (widget.text.trim() === "") {
          at(t("problems.textEmpty"));
        } else if (widget.text.length > STUDIO_LIMITS.textLength) {
          at(t("problems.textTooLong", { max: STUDIO_LIMITS.textLength }));
        }
      }
      // Anything else the API would refuse in the widget's own fields
      // (options per type), unless a clearer message above says it.
      if (!problems.some((problem) => problem.widgetId === widget.id)) {
        const invalid = widgetInputProblem(widget);
        if (invalid) {
          at(t("problems.invalid", { name, problem: invalid }));
        }
      }
    });
  });
  return problems;
}

/**
 * Where the Studio keeps a widget's unapplied filter draft (#948 review):
 * per widget and type, so a draft of one editor (a measure's formula) is
 * never read by another's (a rows widget's condition) after the type
 * changes, and stops counting as pending once the type is another.
 */
export function formulaDraftKey(widget: { id: string; type: string }): string {
  return `${widget.id}:${widget.type}`;
}

/** The drafts of widgets the document still has, with that type. */
export function pendingFormulaDrafts(
  drafts: Readonly<Record<string, string>>,
  slides: readonly { widgets: readonly { id: string; type: string }[] }[],
): string[] {
  const keys = new Set(
    slides.flatMap((slide) => slide.widgets.map(formulaDraftKey)),
  );
  return Object.keys(drafts).filter((key) => keys.has(key));
}

/** "Downloads (metric)", "Text", … for announcements and problems. */
export function widgetName(widget: DashboardWidget, locale: Locale): string {
  const t = messages(locale);
  return widget.title
    ? t("namedWidget", { title: widget.title, type: widget.type })
    : widgetTypeName(widget.type, locale);
}

/** "Metric", "Line chart", … */
export function widgetTypeName(type: WidgetType, locale: Locale): string {
  return messages(locale)("typeName", { type });
}

// ---------------------------------------------------------------------------
// Requests

function widgetInput(widget: DashboardWidget): DashboardWidgetInput {
  switch (widget.type) {
    case "metric":
    case "line":
    case "bar":
    case "table": {
      const {
        resourceName: _resourceName,
        allResourcesName: _allResourcesName,
        ...input
      } = widget;
      return { ...input, title: input.title?.trim() || null };
    }
    case "compare": {
      const {
        resourceName: _resourceName,
        allResourcesName: _allResourcesName,
        denominator: {
          resourceName: _denominatorResource,
          allResourcesName: _denominatorScope,
          ...denominator
        },
        ...input
      } = widget;
      return { ...input, denominator, title: input.title?.trim() || null };
    }
    case "text":
      return { ...widget, title: widget.title?.trim() || null };
    case "gauge": {
      const { goalName: _goalName, ...input } = widget;
      return { ...input, title: input.title?.trim() || null };
    }
    case "review": {
      const { resourceName: _resourceName, ...input } = widget;
      return { ...input, title: input.title?.trim() || null };
    }
    default:
      return { ...widget, title: widget.title?.trim() || null };
  }
}

/**
 * The slides as sent. Custom layouts go along completed against the
 * draft's widgets (`layoutsForSave`); they name widgets by id, so a copy
 * keeps the ids of widgets on slides with custom layouts (a new dashboard
 * gets new ids for all of them anyway).
 */
function slideInputs(
  document: StudioDocument,
  keepIds: boolean,
): DashboardSlideInput[] {
  const primary = primaryOf(document);
  return document.slides.map((slide) => {
    const layouts =
      slide.layouts === undefined ? undefined : layoutsForSave(slide, primary);
    const keepWidgetIds = keepIds || (layouts?.length ?? 0) > 0;
    return {
      ...(keepIds ? { id: slide.id } : {}),
      name: slide.name?.trim() || null,
      durationSeconds: slide.durationSeconds,
      enabled: slide.enabled,
      background: slide.background,
      logoImageId: slide.logoImageId,
      scope: slide.scope,
      widgets: slide.widgets.map((widget) => {
        const input = widgetInput(widget);
        if (!keepWidgetIds) {
          delete input.id;
        }
        return input;
      }),
      ...(layouts === undefined ? {} : { layouts }),
    };
  });
}

function settingsInput(settings: DashboardSettings) {
  const builtin =
    settings.themeBuiltin && isBuiltinThemeKey(settings.themeBuiltin)
      ? settings.themeBuiltin
      : null;
  const themeId = builtin ? null : settings.themeId;
  return {
    ...(settings.dataFilters !== undefined
      ? { dataFilters: settings.dataFilters }
      : {}),
    showHeader: settings.showHeader,
    autoAdvance: settings.autoAdvance,
    defaultSlideSeconds: settings.defaultSlideSeconds,
    transition: settings.transition,
    themeBuiltin: builtin ?? (themeId ? null : DEFAULT_THEME_KEY),
    themeId,
    accentColor: settings.accentColor,
    logoImageId: settings.logoImageId,
  };
}

/**
 * The PUT body for a Save: the whole document with its base version. With
 * `primaryFormat` (other than the draft's) the save also re-bases the
 * dashboard on that format (ADR 0017 section 4): the server answers 409
 * format_has_overflow or format_has_hidden_widgets when it cannot.
 */
export function toReplaceRequest(
  state: StudioState,
  options: { primaryFormat?: ScreenFormat } = {},
): ReplaceDashboardRequest {
  const { draft } = state;
  const rebase =
    options.primaryFormat !== undefined &&
    options.primaryFormat !== primaryOf(draft);
  return {
    version: state.version,
    name: draft.name.trim(),
    projectId: draft.projectId,
    settings: settingsInput(draft.settings),
    ...(rebase ? { primaryFormat: options.primaryFormat } : {}),
    slides: slideInputs(draft, true),
  } as ReplaceDashboardRequest;
}

/** The draft as a new dashboard ("Save as copy" after a conflict). */
export function toCopyRequest(
  document: StudioDocument,
  name: string,
): CreateDashboardRequest {
  const primary = primaryOf(document);
  return {
    name,
    projectId: document.projectId,
    settings: settingsInput(document.settings),
    ...(primary === "16x9" ? {} : { primaryFormat: primary }),
    slides: slideInputs(document, false),
  } as CreateDashboardRequest;
}

/** "Overview (copy)", kept within the 100-character name limit. */
export function copyName(name: string, locale: Locale): string {
  return copyOf(name, 100, locale);
}

/** "<name> (copy)" in `locale`, the name cut so it stays within `max`. */
function copyOf(name: string, max: number, locale: Locale): string {
  const t = messages(locale);
  const suffix = t("copyOf", { name: "" });
  return t("copyOf", {
    name: name.trim().slice(0, Math.max(0, max - suffix.length)),
  });
}

// ---------------------------------------------------------------------------
// Reducer

function announce(state: StudioState, text: string): StudioState {
  return {
    ...state,
    announcement: { id: (state.announcement?.id ?? 0) + 1, text },
  };
}

/**
 * The document with mappings proposed for a new widget's table added to
 * its filters as they are (#948 review, #1022).
 */
function withMappings(
  document: StudioDocument,
  added: readonly AddedMapping[] | undefined,
): StudioDocument {
  if (!added?.length) return document;
  return {
    ...document,
    settings: {
      ...document.settings,
      dataFilters: withAddedMappings(
        document.settings.dataFilters ?? [],
        added,
      ),
    },
  };
}

/**
 * A new draft, remembered for undo: one undo step per edit, except that a
 * typing edit (`join`) joins the step before when that was typing in the
 * same field of the same target (#1466). A draft equal to the current one
 * is no edit: no step, the state as it is (so `revision` stays and a
 * removal notice's Undo keeps working).
 */
function edit(
  state: StudioState,
  draft: StudioDocument,
  join: TypingRun | null = null,
): StudioState {
  if (draft === state.draft || documentsEqual(draft, state.draft)) {
    return state;
  }
  const joins =
    join !== null &&
    state.typing !== null &&
    state.typing.field === join.field &&
    state.typing.target === join.target;
  return {
    ...state,
    draft,
    past: joins
      ? state.past
      : [...state.past, state.draft].slice(-HISTORY_LIMIT),
    future: [],
    typing: join,
  };
}

/**
 * `document` with the scope's name written into the widget (or its
 * compare side) when that shows the picked metric, all of its resources
 * and no name yet; else `document` itself.
 */
function nameScope(
  document: StudioDocument,
  action: Extract<StudioAction, { type: "nameScope" }>,
): StudioDocument {
  const found = findWidget(document, action.widgetId);
  if (!found) return document;
  const widget = found.widget as DashboardWidget & {
    connectionId?: string;
    metricKey?: string;
    dimensions?: Record<string, string>;
    allResourcesName?: string | null;
    denominator?: {
      connectionId: string;
      metricKey: string;
      dimensions: Record<string, string>;
      allResourcesName: string | null;
    };
  };
  const target = action.side ? widget.denominator : widget;
  if (
    !target ||
    target.connectionId !== action.connectionId ||
    target.metricKey !== action.metricKey ||
    target.dimensions?.[RESOURCE_DIMENSION] !== undefined ||
    target.allResourcesName !== null
  )
    return document;
  const named = action.side
    ? {
        ...widget,
        denominator: { ...widget.denominator!, allResourcesName: action.name },
      }
    : { ...widget, allResourcesName: action.name };
  return mapSlide(document, found.slide.id, (slide) => ({
    ...slide,
    widgets: slide.widgets.map((entry) =>
      entry.id === widget.id ? (named as DashboardWidget) : entry,
    ),
  }));
}

/** A new widget's id given by the caller, unless the draft has it already. */
function givenId(document: StudioDocument, id: string | undefined) {
  return id && !findWidget(document, id) ? id : null;
}

/** The typing run an action's edit joins, or null for a step of its own. */
function typingRun(
  action: { step?: EditStep },
  field: string,
  target: string,
): TypingRun | null {
  return action.step === "typing" ? { field, target } : null;
}

/** The sorted keys of a patch: the field a typing edit changes. */
function patchField(patch: object): string {
  return Object.keys(patch).sort().join(",");
}

function mapSlide(
  document: StudioDocument,
  slideId: string,
  change: (slide: StudioSlide) => StudioSlide,
): StudioDocument {
  return {
    ...document,
    slides: document.slides.map((slide) =>
      slide.id === slideId ? change(slide) : slide,
    ),
  };
}

/**
 * The draft with `patch` applied to its settings; new shared filters also
 * trim each slide's scope and each widget's exclusions and interaction to
 * the filters that still exist.
 */
function withSettings(
  draft: StudioDocument,
  patch: Partial<DashboardSettings>,
): StudioDocument {
  return {
    ...draft,
    settings: { ...draft.settings, ...patch },
    ...(patch.dataFilters
      ? {
          slides: draft.slides.map((slide) => ({
            ...slide,
            // A slide keeps its scope of filters that still exist
            // with the same type and control (#707).
            scope: keptScope(
              slide.scope,
              draft.settings.dataFilters ?? [],
              patch.dataFilters!,
            ),
            widgets: slide.widgets.map((widget) => {
              const ids = new Set(
                patch.dataFilters!.map((filter) => filter.id),
              );
              // A rows widget's exclusions are its binding's (#948).
              if (widget.type === "rows")
                return {
                  ...widget,
                  binding: {
                    ...widget.binding,
                    exclusions: widget.binding.exclusions.filter((exclusion) =>
                      ids.has(exclusion.filterId),
                    ),
                  },
                };
              if (widget.type === "state")
                return {
                  ...widget,
                  binding: {
                    ...widget.binding,
                    exclusions: widget.binding.exclusions.filter((exclusion) =>
                      ids.has(exclusion.filterId),
                    ),
                  },
                };
              if (widget.type === "items")
                return {
                  ...widget,
                  binding: {
                    ...widget.binding,
                    exclusions: widget.binding.exclusions.filter((exclusion) =>
                      ids.has(exclusion.filterId),
                    ),
                  },
                };
              return widget.type === "measure"
                ? {
                    ...widget,
                    binding: {
                      ...widget.binding,
                      exclusions: widget.binding.exclusions.filter(
                        (exclusion) => ids.has(exclusion.filterId),
                      ),
                      // A removed filter can no longer be set by a click.
                      interaction:
                        widget.binding.interaction &&
                        ids.has(widget.binding.interaction.filterId)
                          ? widget.binding.interaction
                          : undefined,
                    },
                  }
                : widget.filterExclusions
                  ? {
                      ...widget,
                      filterExclusions: widget.filterExclusions.filter(
                        (exclusion) => ids.has(exclusion.filterId),
                      ),
                    }
                  : widget;
            }),
          })),
        }
      : {}),
  };
}

/** The entries of a slide's scope whose filter is unchanged in kind. */
function keptScope(
  scope: StudioSlide["scope"],
  before: readonly DashboardDataFilter[],
  after: readonly DashboardDataFilter[],
): StudioSlide["scope"] {
  return Object.fromEntries(
    Object.entries(scope).filter(([filterId]) => {
      const old = before.find((filter) => filter.id === filterId),
        now = after.find((filter) => filter.id === filterId);
      return (
        old !== undefined &&
        now !== undefined &&
        old.type === now.type &&
        old.mode === now.mode
      );
    }),
  );
}

function emptySlide(id: string): StudioSlide {
  return {
    id,
    name: null,
    durationSeconds: null,
    enabled: true,
    background: null,
    logoImageId: null,
    scope: {},
    widgets: [],
    layouts: [],
  };
}

/**
 * Splits every slide that continues on more pages in `format` (#298): the
 * later pages become new slides right after it, with its name (numbered),
 * duration, background and visibility. Widgets keep their ids and primary
 * placements; the slide's custom layouts in other formats drop the widgets
 * that moved, and the new slides start automatic there. One undo step.
 */
function moveOverflowToSlides(
  state: StudioState,
  format: ScreenFormat,
  newId: () => string,
): StudioState {
  const { draft, locale } = state;
  const t = messages(locale);
  const primary = primaryOf(draft);
  const slides: StudioSlide[] = [];
  let added = 0;
  for (const slide of draft.slides) {
    const parts = splitOverflow(slide, primary, format);
    if (!parts) {
      slides.push(slide);
      continue;
    }
    added += parts.length - 1;
    parts.forEach((part, index) => {
      const ids = new Set(part.widgetIds);
      const widgets = slide.widgets.filter((widget) => ids.has(widget.id));
      const others =
        index === 0
          ? (slide.layouts ?? [])
              .filter((layout) => layout.format !== format)
              .map((layout) => ({
                ...layout,
                placements: layout.placements.filter((placement) =>
                  ids.has(placement.widgetId),
                ),
              }))
          : [];
      const layouts = part.layout
        ? withLayout(others, format, part.layout)
        : others;
      slides.push(
        index === 0
          ? { ...slide, widgets, layouts }
          : {
              ...slide,
              id: newId(),
              name: slide.name
                ? continuedName(slide.name, index + 1, locale)
                : null,
              widgets,
              layouts,
            },
      );
    });
  }
  if (added === 0) return state;
  if (slides.length > STUDIO_LIMITS.slides) {
    return announce(state, t("limits.slides", { max: STUDIO_LIMITS.slides }));
  }
  const next: StudioDocument = { ...draft, slides };
  return announce(
    { ...edit(state, next), ...keepSelection(state, next) },
    t("announce.overflowMoved", { added }),
  );
}

/** "Sales (2)": a split slide's name, cut to the slide name limit. */
function continuedName(name: string, part: number, locale: Locale): string {
  const t = messages(locale);
  const suffix = t("continued", { name: "", part });
  return t("continued", {
    name: name
      .trim()
      .slice(0, Math.max(0, STUDIO_LIMITS.slideNameLength - suffix.length)),
    part,
  });
}

/** Selection that still exists in `draft`, else the nearest slide. */
function keepSelection(
  state: StudioState,
  draft: StudioDocument,
  fallbackIndex = 0,
): Pick<StudioState, "selectedSlideId" | "selectedWidgetId"> {
  const slide = draft.slides.find((s) => s.id === state.selectedSlideId);
  if (slide) {
    return {
      selectedSlideId: slide.id,
      selectedWidgetId: slide.widgets.some(
        (widget) => widget.id === state.selectedWidgetId,
      )
        ? state.selectedWidgetId
        : null,
    };
  }
  const index = Math.min(Math.max(fallbackIndex, 0), draft.slides.length - 1);
  return {
    selectedSlideId: draft.slides[index]?.id ?? "",
    selectedWidgetId: null,
  };
}

/**
 * The editor's reducer. Ids for new slides and widgets come from `newId`
 * (crypto.randomUUID in the browser): the server keeps ids it knows and
 * replaces unknown ones, so a new id is only a client-side handle.
 */
export function createStudioReducer(newId: () => string) {
  const reduce = studioReducerOf(newId);
  return function studioReducer(
    state: StudioState,
    action: StudioAction,
  ): StudioState {
    const reduced = reduce(state, action);
    // A scope's late name is no action of the person's: it neither ends
    // a typing run nor makes a new revision (it adds no undo step, so a
    // removal notice's Undo still takes back exactly its removal).
    if (action.type === "nameScope") return reduced;
    // Only a typing edit goes on with a typing run: any other action ends
    // it (#1466).
    const next =
      reduced.typing !== null && !("step" in action && action.step === "typing")
        ? { ...reduced, typing: null }
        : reduced;
    // Every change of the draft or the history is a new revision.
    return next !== state &&
      (next.draft !== state.draft ||
        next.past !== state.past ||
        next.future !== state.future)
      ? { ...next, revision: state.revision + 1 }
      : next;
  };
}

function studioReducerOf(newId: () => string) {
  return function reduce(
    state: StudioState,
    action: StudioAction,
  ): StudioState {
    const { draft, locale } = state;
    const t = messages(locale);
    if (state.frozen && !WHILE_FROZEN.has(action.type)) return state;
    switch (action.type) {
      case "freeze":
        return action.frozen === (state.frozen ?? false)
          ? state
          : { ...state, frozen: action.frozen };
      case "selectSlide":
        if (!draft.slides.some((slide) => slide.id === action.slideId)) {
          return state;
        }
        return {
          ...state,
          selectedSlideId: action.slideId,
          selectedWidgetId:
            action.slideId === state.selectedSlideId
              ? state.selectedWidgetId
              : null,
          typing: null,
        };
      case "selectWidget":
        return {
          ...state,
          selectedWidgetId:
            action.widgetId &&
            selectedSlide(state)?.widgets.some((w) => w.id === action.widgetId)
              ? action.widgetId
              : null,
          typing: null,
        };
      case "endTyping":
        return state;
      case "nameScope": {
        // Every step that shows the picked metric unnamed gets the name:
        // the draft, and the history on both sides, so Undo and Redo of
        // later edits keep it, Redo of a pick undone before the answer
        // brings it, and Undo of the pick (the metric before it) takes it
        // away. A step equal to the saved version stays as saved, so an
        // Undo back to it still reads as clean.
        const saved = savedDocument(state.saved);
        const name = (document: StudioDocument) =>
          documentsEqual(document, saved)
            ? document
            : nameScope(document, action);
        const named = nameScope(draft, action);
        const past = state.past.map(name);
        const future = state.future.map(name);
        const same = (a: StudioDocument[], b: StudioDocument[]) =>
          a.every((document, at) => document === b[at]);
        if (
          named === draft &&
          same(past, state.past) &&
          same(future, state.future)
        )
          return state;
        return {
          ...state,
          draft: named,
          past: same(past, state.past) ? state.past : past,
          future: same(future, state.future) ? state.future : future,
        };
      }
      case "rename":
        return edit(
          state,
          { ...draft, name: action.name },
          typingRun(action, "name", "document"),
        );
      case "setProject":
        return edit(state, { ...draft, projectId: action.projectId });
      case "updateSettings":
        return edit(
          state,
          withSettings(draft, action.patch),
          typingRun(action, patchField(action.patch), "settings"),
        );
      case "addSlide": {
        if (draft.slides.length >= STUDIO_LIMITS.slides) {
          return announce(
            state,
            t("limits.slides", { max: STUDIO_LIMITS.slides }),
          );
        }
        const at =
          draft.slides.findIndex((s) => s.id === state.selectedSlideId) + 1 ||
          draft.slides.length;
        const slide = emptySlide(newId());
        const slides = [...draft.slides];
        slides.splice(at, 0, slide);
        return announce(
          {
            ...edit(state, { ...draft, slides }),
            selectedSlideId: slide.id,
            selectedWidgetId: null,
          },
          t("announce.slideAdded", { number: at + 1 }),
        );
      }
      case "duplicateSlide": {
        const index = draft.slides.findIndex((s) => s.id === action.slideId);
        const source = draft.slides[index];
        if (!source) {
          return state;
        }
        if (draft.slides.length >= STUDIO_LIMITS.slides) {
          return announce(
            state,
            t("limits.slides", { max: STUDIO_LIMITS.slides }),
          );
        }
        const renamed = new Map(
          source.widgets.map((widget) => [widget.id, newId()]),
        );
        const copy: StudioSlide = {
          ...source,
          id: newId(),
          name: source.name
            ? copyOf(source.name, STUDIO_LIMITS.slideNameLength, locale)
            : null,
          widgets: source.widgets.map((widget) => ({
            ...widget,
            id: renamed.get(widget.id)!,
          })),
        };
        const layouts = copyLayouts(source.layouts, renamed);
        if (layouts) {
          copy.layouts = layouts;
        }
        const slides = [...draft.slides];
        slides.splice(index + 1, 0, copy);
        const next: StudioDocument = { ...draft, slides };
        if (dataWidgetCount(next) > STUDIO_LIMITS.dataWidgets) {
          return announce(
            state,
            t("limits.dataWidgets", { max: STUDIO_LIMITS.dataWidgets }),
          );
        }
        return announce(
          {
            ...edit(state, next),
            selectedSlideId: copy.id,
            selectedWidgetId: null,
          },
          t("announce.slideDuplicated", {
            slide: slideTitle(source, index, locale),
            number: index + 2,
          }),
        );
      }
      case "deleteSlide": {
        const index = draft.slides.findIndex((s) => s.id === action.slideId);
        if (index === -1 || draft.slides.length <= 1) {
          return state;
        }
        const removed = draft.slides[index]!;
        const next: StudioDocument = {
          ...draft,
          slides: draft.slides.filter((s) => s.id !== action.slideId),
        };
        return announce(
          { ...edit(state, next), ...keepSelection(state, next, index - 1) },
          t("announce.deleted", { name: slideTitle(removed, index, locale) }),
        );
      }
      case "moveSlide": {
        const from = draft.slides.findIndex((s) => s.id === action.slideId);
        const to = Math.min(Math.max(action.to, 0), draft.slides.length - 1);
        if (from === -1 || from === to) {
          return state;
        }
        const slides = [...draft.slides];
        const [slide] = slides.splice(from, 1);
        slides.splice(to, 0, slide!);
        const label = slide!.name
          ? t("quoted", { name: slide!.name })
          : slideTitle(slide!, from, locale);
        return announce(
          { ...edit(state, { ...draft, slides }), selectedSlideId: slide!.id },
          t("announce.slideMoved", {
            slide: label,
            position: to + 1,
            count: slides.length,
          }),
        );
      }
      case "updateSlide":
        return edit(
          state,
          mapSlide(draft, action.slideId, (slide) => ({
            ...slide,
            ...action.patch,
          })),
          typingRun(
            action,
            patchField(action.patch),
            `slide:${action.slideId}`,
          ),
        );
      case "addWidget": {
        const slide = selectedSlide(state);
        if (!slide) {
          return state;
        }
        const blocker = addWidgetBlocker(
          draft,
          slide,
          action.widget.type,
          locale,
        );
        if (blocker) {
          return announce(state, blocker);
        }
        const placement = findFreePlacement(
          slide.widgets,
          action.widget.type,
          primaryOf(draft),
        )!;
        const widget = {
          ...action.widget,
          id: givenId(draft, action.id) ?? newId(),
          ...placement,
        } as DashboardWidget;
        return announce(
          {
            ...edit(
              state,
              withMappings(
                mapSlide(draft, slide.id, (s) => ({
                  ...s,
                  widgets: [...s.widgets, widget],
                })),
                action.addMappings,
              ),
            ),
            selectedWidgetId: widget.id,
          },
          t("announce.widgetPlaced", {
            name: widgetName(widget, locale),
            verb: "added",
            column: placement.x + 1,
            row: placement.y + 1,
          }),
        );
      }
      case "updateWidget": {
        const slide = draft.slides.find((s) =>
          s.widgets.some((widget) => widget.id === action.widgetId),
        );
        if (!slide) {
          return state;
        }
        const changed = mapSlide(draft, slide.id, (s) => ({
          ...s,
          widgets: s.widgets.map((widget) =>
            widget.id === action.widgetId
              ? ({ ...widget, ...action.patch } as DashboardWidget)
              : widget,
          ),
        }));
        // The shared filters it brings (mappings proposed for a table the
        // widget now reads) join in the same edit: one undo step (#1016).
        return action.dataFilters
          ? edit(
              state,
              withSettings(changed, { dataFilters: action.dataFilters }),
            )
          : edit(
              state,
              changed,
              typingRun(
                action,
                patchField(action.patch),
                `widget:${action.widgetId}`,
              ),
            );
      }
      case "deleteWidget": {
        const slide = draft.slides.find((s) =>
          s.widgets.some((widget) => widget.id === action.widgetId),
        );
        const widget = slide?.widgets.find((w) => w.id === action.widgetId);
        if (!slide || !widget) {
          return state;
        }
        return announce(
          {
            ...edit(
              state,
              mapSlide(draft, slide.id, (s) => {
                const next: StudioSlide = {
                  ...s,
                  widgets: s.widgets.filter((w) => w.id !== action.widgetId),
                };
                const layouts = withoutWidget(s.layouts, action.widgetId);
                if (layouts) {
                  next.layouts = layouts;
                }
                return next;
              }),
            ),
            selectedWidgetId:
              state.selectedWidgetId === action.widgetId
                ? null
                : state.selectedWidgetId,
          },
          t("announce.deleted", { name: widgetName(widget, locale) }),
        );
      }
      case "placeWidget":
      case "nudgeWidget":
      case "resizeWidgetBy":
        return action.format !== undefined && action.format !== primaryOf(draft)
          ? placeInLayout(state, action, action.format)
          : placeWidget(state, action);
      case "customizeFormat":
      case "resetFormat":
      case "addLayoutPage":
      case "removeLayoutPage":
      case "moveWidgetToPage":
      case "setWidgetHidden":
      case "confirmPlacement":
        return editLayout(state, action);
      case "moveOverflowToSlides":
        return moveOverflowToSlides(state, action.format, newId);
      case "updateWidgetOptions": {
        const slide = draft.slides.find((s) =>
          s.widgets.some((widget) => widget.id === action.widgetId),
        );
        if (!slide) {
          return state;
        }
        return edit(
          state,
          mapSlide(draft, slide.id, (s) => ({
            ...s,
            widgets: s.widgets.map((widget) =>
              widget.id === action.widgetId
                ? ({
                    ...widget,
                    options: { ...widget.options, ...action.patch },
                  } as DashboardWidget)
                : widget,
            ),
          })),
          typingRun(
            action,
            `options:${patchField(action.patch)}`,
            `widget:${action.widgetId}`,
          ),
        );
      }
      case "changeWidgetType": {
        const slide = draft.slides.find((s) =>
          s.widgets.some((widget) => widget.id === action.widgetId),
        );
        const current = slide?.widgets.find((w) => w.id === action.widgetId);
        if (!slide || !current) {
          return state;
        }
        const to = action.widget.type;
        if (
          dataWidgetCost(to) > dataWidgetCost(current.type) &&
          dataWidgetCount(draft) -
            dataWidgetCost(current.type) +
            dataWidgetCost(to) >
            STUDIO_LIMITS.dataWidgets
        ) {
          return announce(
            state,
            t("limits.dataWidgets", { max: STUDIO_LIMITS.dataWidgets }),
          );
        }
        const placement = grownPlacement(
          current,
          to,
          slide.widgets.filter((w) => w.id !== current.id),
          primaryOf(draft),
        );
        if (!placement) {
          const minimum = STUDIO_MIN_WIDGET_SIZE[to];
          return announce(
            state,
            t("announce.typeNoRoom", { type: to, w: minimum.w, h: minimum.h }),
          );
        }
        const widget = {
          ...action.widget,
          id: current.id,
          ...placement,
        } as DashboardWidget;
        const changed = mapSlide(draft, slide.id, (s) => ({
          ...s,
          widgets: s.widgets.map((w) => (w.id === current.id ? widget : w)),
        }));
        return announce(
          // Mappings added to filters that exist: nothing else of the
          // slides follows them.
          edit(state, withMappings(changed, action.addMappings)),
          t("announce.typeChanged", {
            name: widgetName(current, locale),
            type: to,
          }),
        );
      }
      case "duplicateWidget":
      case "pasteWidget":
      case "addWidgetAt":
        return insertWidget(state, action, newId);
      case "undo": {
        const previous = state.past.at(-1);
        if (!previous) {
          return state;
        }
        return announce(
          {
            ...state,
            draft: previous,
            past: state.past.slice(0, -1),
            future: [...state.future, draft],
            typing: null,
            ...keepSelection(state, previous),
          },
          t("announce.undone"),
        );
      }
      case "redo": {
        const next = state.future.at(-1);
        if (!next) {
          return state;
        }
        return announce(
          {
            ...state,
            draft: next,
            past: [...state.past, draft],
            future: state.future.slice(0, -1),
            typing: null,
            ...keepSelection(state, next),
          },
          t("announce.redone"),
        );
      }
      case "discard":
        return announce(
          {
            ...state,
            draft: savedDocument(state.saved),
            past: [],
            future: [],
            typing: null,
            ...keepSelection(state, state.saved),
          },
          t("announce.discarded"),
        );
      case "saved": {
        const document = toDocument(action.dashboard);
        // New slides and widgets got their ids on the server: keep the
        // selection by position.
        const slideIndex = Math.max(
          0,
          draft.slides.findIndex((s) => s.id === state.selectedSlideId),
        );
        const widgetIndex =
          draft.slides[slideIndex]?.widgets.findIndex(
            (w) => w.id === state.selectedWidgetId,
          ) ?? -1;
        const slide = document.slides[slideIndex] ?? document.slides[0];
        return announce(
          {
            ...state,
            version: action.dashboard.version,
            saved: toSaved(action.dashboard, document),
            draft: document,
            widgetKeys: savedWidgetKeys(state, document),
            // Undo does not reach across a save: the server's copy has its
            // own ids and may have re-based the primary format.
            past: [],
            future: [],
            typing: null,
            selectedSlideId: slide?.id ?? "",
            selectedWidgetId:
              widgetIndex >= 0
                ? (slide?.widgets[widgetIndex]?.id ?? null)
                : null,
          },
          t("announce.saved"),
        );
      }
      case "reload": {
        const document = toDocument(action.dashboard);
        return announce(
          {
            ...state,
            version: action.dashboard.version,
            saved: toSaved(action.dashboard, document),
            draft: document,
            past: [],
            future: [],
            typing: null,
            ...keepSelection(state, document),
          },
          t("announce.reloaded"),
        );
      }
      case "confirmPersonalFields": {
        const slide = draft.slides.find((s) =>
          s.widgets.some((widget) => widget.id === action.widgetId),
        );
        const widget = slide?.widgets.find((w) => w.id === action.widgetId);
        if (
          !slide ||
          widget?.type !== "rows" ||
          !personalConfirmationApplies(draft, widget.id, action.refused)
        )
          return state;
        const personalFields = [
          ...new Set([
            ...(widget.binding.personalFields ?? []),
            ...action.fields,
          ]),
        ];
        return edit(
          state,
          mapSlide(draft, slide.id, (s) => ({
            ...s,
            widgets: s.widgets.map((w) =>
              w.id === widget.id
                ? { ...widget, binding: { ...widget.binding, personalFields } }
                : w,
            ),
          })),
        );
      }
      case "announce":
        return announce(state, action.text);
    }
  };
}

// ---------------------------------------------------------------------------
// Moving and resizing on the grid (#224)

type PlacementAction = Extract<
  StudioAction,
  { type: "placeWidget" | "nudgeWidget" | "resizeWidgetBy" }
>;

/** A number typed in the Layout tab joins while it is typed (#1466). */
function placementRun(
  action: PlacementAction,
  widgetId: string,
  format: ScreenFormat,
): TypingRun | null {
  return action.type === "placeWidget"
    ? typingRun(action, `placement:${format}`, `widget:${widgetId}`)
    : null;
}

function placementText(
  widget: DashboardWidget,
  to: StudioPlacement,
  locale: Locale,
  from: StudioPlacement = widget,
): string {
  const t = messages(locale);
  const values = {
    name: widgetName(widget, locale),
    column: to.x + 1,
    row: to.y + 1,
    w: to.w,
    h: to.h,
  };
  const moved = from.x !== to.x || from.y !== to.y;
  const resized = from.w !== to.w || from.h !== to.h;
  if (moved && resized) {
    return t("announce.resizedAt", values);
  }
  return resized ? t("announce.resized", values) : t("announce.moved", values);
}

/**
 * A widget's new place on its slide, from a drag or the keyboard. Refused,
 * with an announcement and no undo step, when it would leave the grid, go
 * below the type's minimum size or overlap another widget. The widget is
 * selected either way.
 */
function placeWidget(state: StudioState, action: PlacementAction): StudioState {
  const slide = state.draft.slides.find((s) =>
    s.widgets.some((widget) => widget.id === action.widgetId),
  );
  const widget = slide?.widgets.find((w) => w.id === action.widgetId);
  if (!slide || !widget) {
    return state;
  }
  const selected: StudioState = {
    ...state,
    selectedSlideId: slide.id,
    selectedWidgetId: widget.id,
  };
  const { locale } = state;
  const t = messages(locale);
  const name = widgetName(widget, locale);
  const others = slide.widgets.filter((w) => w.id !== widget.id);
  const format = primaryOf(state.draft);
  let target: StudioPlacement | null;
  if (action.type === "nudgeWidget") {
    target = nudgePlacement(widget, action.dx, action.dy, others, format);
    if (!target) {
      return announce(selected, t("announce.cannotMove", { name }));
    }
  } else if (action.type === "resizeWidgetBy") {
    target = resizePlacement(widget, action.dw, action.dh, widget.type, format);
    if (!target) {
      const minimum = STUDIO_MIN_WIDGET_SIZE[widget.type];
      const shrinking = action.dw < 0 || action.dh < 0;
      return announce(
        selected,
        shrinking
          ? t("announce.minimumSize", { name, w: minimum.w, h: minimum.h })
          : t("announce.atEdge", { name }),
      );
    }
  } else {
    target = {
      x: action.placement.x,
      y: action.placement.y,
      w: action.placement.w,
      h: action.placement.h,
    };
  }
  if (samePlacement(widget, target)) {
    return selected;
  }
  const blocker = placementBlocker(target, widget.type, others, format);
  const sameSize = widget.w === target.w && widget.h === target.h;
  if (blocker && !(blocker.kind === "tooSmall" && sameSize)) {
    switch (blocker.kind) {
      case "outside":
        return announce(selected, t("announce.mustStay", { name }));
      case "tooSmall":
        return announce(
          selected,
          t("problems.tooSmall", {
            name,
            w: blocker.minimum.w,
            h: blocker.minimum.h,
          }),
        );
      case "overlap":
        return announce(
          selected,
          t("announce.wouldOverlap", {
            name,
            other: widgetName(others[blocker.index]!, locale),
          }),
        );
    }
  }
  const placed = target;
  return announce(
    edit(
      selected,
      mapSlide(state.draft, slide.id, (s) => ({
        ...s,
        widgets: s.widgets.map((w) =>
          w.id === widget.id ? ({ ...w, ...placed } as DashboardWidget) : w,
        ),
      })),
      placementRun(action, widget.id, format),
    ),
    placementText(widget, placed, locale),
  );
}

// ---------------------------------------------------------------------------
// Duplicate, paste and drop from the add menu (#241)

type InsertAction = Extract<
  StudioAction,
  { type: "duplicateWidget" | "pasteWidget" | "addWidgetAt" }
>;

/** Why one more widget of `type` cannot go on `slide` (limits only). */
export function widgetLimitBlocker(
  document: StudioDocument,
  slide: StudioSlide,
  type: WidgetType,
  locale: Locale,
): string | null {
  const t = messages(locale);
  if (slide.widgets.length >= STUDIO_LIMITS.widgetsPerSlide) {
    return t("limits.widgetsPerSlide", { max: STUDIO_LIMITS.widgetsPerSlide });
  }
  if (
    dataWidgetCost(type) > 0 &&
    dataWidgetCount(document) + dataWidgetCost(type) > STUDIO_LIMITS.dataWidgets
  ) {
    return t("limits.dataWidgets", { max: STUDIO_LIMITS.dataWidgets });
  }
  return null;
}

/**
 * A widget added to a slide as one undo step, selected and announced: a
 * duplicate next to its source, a pasted copy near where it was on its own
 * slide, or a new widget where it was dropped. Refused, with the reason
 * announced, at the slide and dashboard limits and when there is no room
 * (or, for a drop, when the spot is taken).
 */
function insertWidget(
  state: StudioState,
  action: InsertAction,
  newId: () => string,
): StudioState {
  const { draft, locale } = state;
  const t = messages(locale);
  let slide: StudioSlide | undefined;
  let source: DashboardWidget | NewWidget;
  let verb: "added" | "duplicated" | "pasted";
  if (action.type === "duplicateWidget") {
    slide = draft.slides.find((s) =>
      s.widgets.some((widget) => widget.id === action.widgetId),
    );
    const found = slide?.widgets.find((w) => w.id === action.widgetId);
    if (!slide || !found) {
      return state;
    }
    source = found;
    verb = "duplicated";
  } else {
    slide = selectedSlide(state);
    if (!slide) {
      return state;
    }
    source = action.widget;
    verb = action.type === "pasteWidget" ? "pasted" : "added";
  }
  const blocker = widgetLimitBlocker(draft, slide, source.type, locale);
  if (blocker) {
    return announce(state, blocker);
  }
  const format = primaryOf(draft);
  let placement: StudioPlacement | null;
  if (action.type === "addWidgetAt") {
    placement = placementBlocker(
      action.placement,
      source.type,
      slide.widgets,
      format,
    )
      ? null
      : action.placement;
    if (!placement) {
      return announce(state, t("spotTaken"));
    }
  } else {
    const from = source as DashboardWidget;
    placement = nearestFreePlacement(from, from.type, slide.widgets, format);
    if (!placement) {
      return announce(state, t("noSpace"));
    }
  }
  const widget = {
    ...source,
    id:
      (action.type === "addWidgetAt"
        ? givenId(state.draft, action.id)
        : null) ?? newId(),
    ...placement,
  } as DashboardWidget;
  const target = slide;
  return announce(
    {
      ...edit(
        state,
        withMappings(
          mapSlide(draft, target.id, (s) => ({
            ...s,
            widgets: [...s.widgets, widget],
          })),
          action.type === "addWidgetAt" ? action.addMappings : undefined,
        ),
      ),
      selectedSlideId: target.id,
      selectedWidgetId: widget.id,
    },
    t("announce.widgetPlaced", {
      name: widgetName(widget, locale),
      verb,
      column: placement.x + 1,
      row: placement.y + 1,
    }),
  );
}

// ---------------------------------------------------------------------------
// Custom layouts per format (ADR 0017 section 4, #284)

/** The slide holding a widget, and the widget. */
function findWidget(document: StudioDocument, widgetId: string) {
  for (const slide of document.slides) {
    const widget = slide.widgets.find((entry) => entry.id === widgetId);
    if (widget) return { slide, widget };
  }
  return null;
}

/** The draft with a slide's custom layout of `format` replaced. */
function withSlideLayout(
  document: StudioDocument,
  slideId: string,
  format: ScreenFormat,
  custom: CustomLayout | null,
): StudioDocument {
  return mapSlide(document, slideId, (slide) => ({
    ...slide,
    layouts: withLayout(slide.layouts, format, custom),
  }));
}

/**
 * A widget moved or resized in a custom layout (a drag or the keyboard on
 * a non-primary format): refused, announced and without an undo step as on
 * the primary; on a format without a custom layout, nothing happens.
 */
function placeInLayout(
  state: StudioState,
  action: PlacementAction,
  format: ScreenFormat,
): StudioState {
  const found = findWidget(state.draft, action.widgetId);
  if (!found) return state;
  const { slide, widget } = found;
  const custom = customLayoutOf(slide, primaryOf(state.draft), format);
  const from = custom?.placements.find((entry) => entry.id === widget.id);
  if (!custom || !from) return state;
  const selected: StudioState = {
    ...state,
    selectedSlideId: slide.id,
    selectedWidgetId: widget.id,
  };
  const { locale } = state;
  const t = messages(locale);
  const name = widgetName(widget, locale);
  const move: LayoutMove =
    action.type === "nudgeWidget"
      ? { kind: "nudge", dx: action.dx, dy: action.dy }
      : action.type === "resizeWidgetBy"
        ? { kind: "resize", dw: action.dw, dh: action.dh }
        : { kind: "place", placement: action.placement };
  const result = moveInLayout(custom, widget.id, widget.type, format, move);
  if (!result.ok) {
    const { error } = result;
    switch (error.kind) {
      case "cannotMove":
        return announce(selected, t("announce.cannotMove", { name }));
      case "minimumSize": {
        const minimum = STUDIO_MIN_WIDGET_SIZE[widget.type];
        return announce(
          selected,
          t("announce.minimumSize", { name, w: minimum.w, h: minimum.h }),
        );
      }
      case "atEdge":
        return announce(selected, t("announce.atEdge", { name }));
      case "blocked": {
        const { blocker } = error;
        if (blocker.kind === "outside") {
          return announce(selected, t("announce.mustStay", { name }));
        }
        if (blocker.kind === "tooSmall") {
          return announce(
            selected,
            t("problems.tooSmall", {
              name,
              w: blocker.minimum.w,
              h: blocker.minimum.h,
            }),
          );
        }
        const other = error.otherId
          ? slide.widgets.find((entry) => entry.id === error.otherId)
          : undefined;
        return announce(
          selected,
          t("announce.wouldOverlap", {
            name,
            other: other ? widgetName(other, locale) : "",
          }),
        );
      }
      default:
        return selected;
    }
  }
  const placed = result.placement!;
  if (result.layout === custom) {
    return selected;
  }
  return announce(
    edit(
      selected,
      withSlideLayout(state.draft, slide.id, format, result.layout),
      placementRun(action, widget.id, format),
    ),
    placementText(widget, placed, locale, from),
  );
}

type LayoutAction = Extract<
  StudioAction,
  {
    type:
      | "customizeFormat"
      | "resetFormat"
      | "addLayoutPage"
      | "removeLayoutPage"
      | "moveWidgetToPage"
      | "setWidgetHidden"
      | "confirmPlacement";
  }
>;

/**
 * Customize and reset a format, its pages, hiding and the review flags:
 * each one undo step, announced; refused with the reason announced.
 */
function editLayout(state: StudioState, action: LayoutAction): StudioState {
  const { draft, locale } = state;
  const t = messages(locale);
  const primary = primaryOf(draft);
  const format = action.format;
  const ratio = formatRatio(format);
  if (format === primary) return state;
  const slideId =
    "slideId" in action
      ? action.slideId
      : findWidget(draft, action.widgetId)?.slide.id;
  const slide = draft.slides.find((entry) => entry.id === slideId);
  if (!slide) return state;
  if (action.type === "customizeFormat") {
    if (customLayoutOf(slide, primary, format)) return state;
    const custom = autoAsCustom(slide, primary, format);
    return announce(
      edit(state, withSlideLayout(draft, slide.id, format, custom)),
      t("announce.customized", { format: ratio, pages: custom.pages }),
    );
  }
  const custom = customLayoutOf(slide, primary, format);
  if (!custom) return state;
  if (action.type === "resetFormat") {
    return announce(
      edit(state, withSlideLayout(draft, slide.id, format, null)),
      t("announce.backToAuto", { format: ratio }),
    );
  }
  if (action.type === "confirmPlacement") {
    const next = confirmPlacements(custom, action.widgetId);
    const widget = action.widgetId
      ? slide.widgets.find((entry) => entry.id === action.widgetId)
      : undefined;
    return announce(
      edit(state, withSlideLayout(draft, slide.id, format, next)),
      widget
        ? t("announce.looksGood", {
            name: widgetName(widget, locale),
            format: ratio,
          })
        : t("announce.looksGoodAll", { format: ratio }),
    );
  }
  let result: LayoutEdit;
  let text: (placement: CustomLayout) => string;
  if (action.type === "addLayoutPage") {
    result = addPage(custom);
    text = (layout) =>
      t("announce.pageAdded", { page: layout.pages, format: ratio });
  } else if (action.type === "removeLayoutPage") {
    result = removePage(custom, action.page);
    text = () =>
      t("announce.pageRemoved", { page: action.page + 1, format: ratio });
  } else {
    const widget = slide.widgets.find((entry) => entry.id === action.widgetId);
    if (!widget) return state;
    const name = widgetName(widget, locale);
    if (action.type === "moveWidgetToPage") {
      result = moveToPage(custom, widget.id, widget.type, format, action.page);
      text = () => t("announce.movedToPage", { name, page: action.page + 1 });
    } else {
      result = setHidden(
        custom,
        widget.id,
        widget.type,
        format,
        action.hidden,
        action.page,
      );
      text = (layout) => {
        const placement = layout.placements.find(
          (entry) => entry.id === widget.id,
        );
        return action.hidden
          ? t("announce.hidden", { name, format: ratio })
          : t("announce.shown", {
              name,
              format: ratio,
              page: (placement?.page ?? 0) + 1,
            });
      };
    }
    if (!result.ok && result.error.kind === "noRoom") {
      return announce(state, t("announce.noRoomIn", { name, format: ratio }));
    }
  }
  if (!result.ok) {
    switch (result.error.kind) {
      case "pageLimit":
        return announce(
          state,
          t("announce.pageLimit", { max: CUSTOM_PAGES, format: ratio }),
        );
      case "lastPage":
        return announce(state, t("announce.lastPage"));
      case "pageNotEmpty":
        return announce(
          state,
          t("announce.pageNotEmpty", {
            page: action.type === "removeLayoutPage" ? action.page + 1 : 1,
          }),
        );
      default:
        return state;
    }
  }
  if (result.layout === custom) return state;
  const next = edit(
    state,
    withSlideLayout(draft, slide.id, format, result.layout),
  );
  return announce(
    "widgetId" in action
      ? { ...next, selectedWidgetId: action.widgetId }
      : next,
    text(result.layout),
  );
}
