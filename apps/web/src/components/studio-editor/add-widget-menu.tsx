"use client";

import { useRowsWidgetConsent } from "./rows-fields";
import { addedMappings, type AddedMapping } from "@/lib/studio-tables";
import { useEffect, useRef, type PointerEvent } from "react";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";
import {
  WIDGET_TYPES,
  type DashboardDataFilter,
  type Locale,
  type ScreenFormat,
  type StudioPlacement,
  type WidgetType,
} from "@netrics/domain";

import {
  DEFAULT_WIDGET_SIZE,
  addWidgetBlocker,
  widgetTypeName,
  type NewWidget,
  type StudioAction,
  type StudioDocument,
  type StudioSlide,
} from "@/lib/studio-document";
import { dropPlacement, gridMetrics } from "@/lib/studio-grid";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { newWidget } from "@/lib/studio-new-widget";

import type { CanvasOutline } from "./editor-canvas";

/** Pixels a pointer travels before a press becomes a drag (not a click). */
const DRAG_THRESHOLD = 4;

interface MenuDrag {
  type: WidgetType;
  widget: NewWidget;
  /**
   * The mappings proposed for the widget's table (#947): added with it,
   * in the same step, only when it is placed (#1022).
   */
  addMappings?: AddedMapping[];
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  drop: StudioPlacement | null;
  blocked: boolean;
}

/** The outline's text for a new widget dragged over the canvas. */
export function incomingLabel(
  placement: StudioPlacement,
  blocked: boolean,
  locale: Locale,
): string {
  const t = webTranslator(locale, "studio.canvas");
  const { w, h } = placement;
  return blocked
    ? t("readoutNoRoom", { w, h })
    : t("readout", { w, h, column: placement.x + 1, row: placement.y + 1 });
}

/** The add menu's props. */
export interface AddWidgetMenuProps {
  /** The workspace: a new rows widget is checked against its data. */
  workspaceId?: string;
  document: StudioDocument;
  slide: StudioSlide;
  metrics: readonly WorkspaceMetric[];
  imageIds: readonly string[];
  /** The workspace's goals: a new goal widget shows the first. */
  goals?: readonly Goal[];
  models?: import("@netrics/contracts").PublishedModelCatalog["models"];
  /** Tables a measure widget reads without a model (#947). */
  tables?: readonly import("@/lib/studio-tables").BindableTable[];
  /** Connections that keep review text (a latest review), first first. */
  reviewConnectionIds?: readonly string[];
  dispatch: (action: StudioAction) => void;
  /** Whether the canvas shows the header (it moves the grid). */
  showHeader?: boolean;
  /** The format the canvas edits (its grid). */
  primaryFormat?: ScreenFormat;
  /** The outline to show on the canvas while dragging, null to clear it. */
  onDragNew?: (outline: CanvasOutline | null) => void;
}

/**
 * Adding a widget from the menu (#241, #948, #1022): a click puts it in
 * the first free spot, a drag onto the canvas where it is dropped, with the
 * outline a move shows; a drop where there is no room is refused and
 * announced. A rows widget waits for the personal-field question; the
 * table mappings proposed for it are added with it; nothing is added once
 * another slide is shown.
 */
export function useAddWidgetDrag({
  document,
  slide,
  models = [],
  tables = [],
  dispatch,
  showHeader = true,
  primaryFormat = "16x9",
  onDragNew,
  workspaceId,
}: AddWidgetMenuProps) {
  const locale = useLocale();
  const documentText = useT("studio.document");
  const drag = useRef<MenuDrag | null>(null);
  // A rows widget is added only after the confirmation of the personal
  // fields it shows, which the server checks first (#948 review); cancel
  // adds nothing.
  const { prepare, dialog } = useRowsWidgetConsent(
    workspaceId,
    document.settings.dataFilters ?? [],
    tables,
    models,
  );
  /** A drag ends with a click on the button: that click adds nothing. */
  const suppressClick = useRef(false);
  // The slide an addition was asked for (#948 review): when another slide
  // is shown by the time the server answered, nothing is added.
  const shownSlide = useRef(slide.id);
  useEffect(() => {
    shownSlide.current = slide.id;
  });
  // Gone (another inspector, play mode): nothing pending is added (#1022).
  useEffect(
    () => () => {
      shownSlide.current = "";
    },
    [],
  );
  const sameSlide = (target: string) => shownSlide.current === target;
  // The mappings proposed for a new widget's table (#947): the reducer
  // adds them to the filters as they are when the widget is placed, and
  // not at all when it is refused (#948 review, #1022).
  const proposedMappings = (proposed: DashboardDataFilter[] | undefined) => {
    const added = proposed
      ? addedMappings(document.settings.dataFilters ?? [], proposed)
      : [];
    return added.length ? { addMappings: added } : {};
  };

  function onPointerDown(
    event: PointerEvent<HTMLButtonElement>,
    type: WidgetType,
    widget: NewWidget,
    filters?: DashboardDataFilter[],
  ) {
    suppressClick.current = false;
    if (event.button !== 0 || !onDragNew) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      type,
      widget,
      ...proposedMappings(filters),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      drop: null,
      blocked: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId || !onDragNew) {
      return;
    }
    if (
      !current.moved &&
      Math.hypot(
        event.clientX - current.startX,
        event.clientY - current.startY,
      ) < DRAG_THRESHOLD
    ) {
      return;
    }
    current.moved = true;
    const overlay = window.document.querySelector<HTMLElement>(
      "[data-editor-overlay]",
    );
    const rect = overlay?.getBoundingClientRect();
    const inside =
      rect &&
      rect.width > 0 &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!rect || !inside) {
      current.drop = null;
      onDragNew(null);
      return;
    }
    const { placement, blocked } = dropPlacement(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      gridMetrics(
        { width: rect.width, height: rect.height },
        showHeader,
        primaryFormat,
      ),
      current.type,
      DEFAULT_WIDGET_SIZE[current.type],
      slide.widgets,
      primaryFormat,
    );
    current.drop = placement;
    current.blocked = blocked;
    onDragNew({
      placement,
      blocked,
      label: incomingLabel(placement, blocked, locale),
    });
  }

  function onPointerEnd(event: PointerEvent<HTMLButtonElement>, drop: boolean) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) {
      return;
    }
    drag.current = null;
    onDragNew?.(null);
    if (!current.moved) {
      return;
    }
    suppressClick.current = true;
    if (!drop || !current.drop) {
      return;
    }
    if (current.blocked) {
      dispatch({ type: "announce", text: documentText("spotTaken") });
      return;
    }
    const placement = current.drop;
    const target = slide.id;
    void (async () => {
      const widget = await prepare(current.widget, () => sameSlide(target));
      if (!widget || !sameSlide(target)) return;
      dispatch({
        type: "addWidgetAt",
        widget,
        placement,
        ...(current.addMappings ? { addMappings: current.addMappings } : {}),
      });
    })();
  }

  return {
    dialog,
    prepare,
    sameSlide,
    proposedMappings,
    suppressClick,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
  };
}

/**
 * "Add" buttons for every widget type. A click (or Enter) puts the new
 * widget in the first free spot on the slide; dragging a button onto the
 * canvas puts it where it is dropped, with the same outline as a move
 * (#241). A type that cannot be added says why.
 */
export function AddWidgetMenu(props: AddWidgetMenuProps) {
  const {
    document,
    slide,
    metrics,
    imageIds,
    goals = [],
    models = [],
    tables = [],
    reviewConnectionIds = [],
    dispatch,
    onDragNew,
  } = props;
  const locale = useLocale();
  const t = useT("studio.addMenu");
  const {
    dialog,
    prepare,
    sameSlide,
    proposedMappings,
    suppressClick,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
  } = useAddWidgetDrag(props);
  return (
    <div className="add-widget" role="group" aria-label={t("group")}>
      {dialog}
      <span className="add-widget-label" aria-hidden="true">
        {t("add")}
      </span>
      {WIDGET_TYPES.map((type) => {
        const made = newWidget(type, {
          models,
          tables,
          metrics,
          imageIds,
          locale,
          goals,
          reviewConnectionIds,
          filters: document.settings.dataFilters ?? [],
        });
        const reason =
          "reason" in made
            ? made.reason
            : addWidgetBlocker(document, slide, type, locale);
        return (
          <button
            key={type}
            type="button"
            disabled={reason !== null}
            title={reason ?? (onDragNew ? t("hint") : undefined)}
            aria-label={`${t("addType", { type })}${reason ? ` (${reason})` : ""}`}
            onPointerDown={(event) => {
              if ("widget" in made) {
                onPointerDown(event, type, made.widget, made.filters);
              }
            }}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => onPointerEnd(event, true)}
            onPointerCancel={(event) => onPointerEnd(event, false)}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              if ("widget" in made) {
                const target = slide.id;
                // The table mappings proposed for it (#947, ADR 0032 §4).
                const mappings = proposedMappings(made.filters);
                void (async () => {
                  const widget = await prepare(made.widget, () =>
                    sameSlide(target),
                  );
                  if (!widget || !sameSlide(target)) return;
                  dispatch({ type: "addWidget", widget, ...mappings });
                })();
              }
            }}
          >
            {widgetTypeName(type, locale)}
          </button>
        );
      })}
    </div>
  );
}
