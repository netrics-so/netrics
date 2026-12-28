import type { Dispatch } from "react";

import type { WidgetType } from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";

import type { StudioContextValue } from "../../context/studio-context";
import type { StudioCurrency } from "../../shared/studio-types";
import type { FamilyContext, WidgetOf, WidgetOptionsPatch } from "./types";

/**
 * A widget's options change: the inspector's one `updateWidgetOptions`
 * (every field that changes a widget's options calls it through its
 * family's `updateOptions`).
 */
export function optionsUpdater<T extends WidgetType>(
  dispatch: Dispatch<StudioAction>,
  widgetId: string,
): FamilyContext<T>["updateOptions"] {
  return (patch: WidgetOptionsPatch<T>, step?: "typing") =>
    dispatch({
      type: "updateWidgetOptions",
      widgetId,
      patch,
      ...(step ? { step } : {}),
    });
}

/** What the selected widget's family draws from. */
export function familyContext<T extends WidgetType>(
  widget: WidgetOf<T>,
  slideId: string,
  studio: StudioContextValue,
  removed: FamilyContext<T>["removed"],
): FamilyContext<T> {
  return {
    widget,
    slideId,
    dispatch: studio.dispatch,
    updateOptions: optionsUpdater<T>(studio.dispatch, widget.id),
    studio,
    removed,
  };
}

/**
 * The currencies a metric's value can be shown in: the workspace's list,
 * or while it is not read the workspace's display currency alone.
 */
export function studioCurrency(studio: StudioContextValue): StudioCurrency {
  return (
    studio.degradable.currency.value ?? {
      displayCurrency: studio.load.displayCurrency,
      convertible: [],
    }
  );
}
