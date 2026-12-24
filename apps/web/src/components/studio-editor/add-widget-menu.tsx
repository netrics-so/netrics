"use client";
import { WIDGET_TYPES } from "@netrics/domain";
import { addWidgetBlocker, widgetTypeName } from "@/lib/studio-document";
import { useLocale, useT } from "@/lib/i18n/client";
import { newWidget } from "@/lib/studio-new-widget";
import {
  useAddWidgetDrag,
  type AddWidgetMenuProps,
} from "./rail/use-add-widget-drag";
import { useCatalogLoadError } from "./context/studio-context";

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
  // Goals that could not be loaded are not "no goals yet" (spec "States").
  const goalsError = useCatalogLoadError("goals");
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
            ? type === "gauge" && goalsError
              ? goalsError
              : made.reason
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
