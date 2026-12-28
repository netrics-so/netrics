"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { widgetTypeName } from "@/lib/studio-document";
import {
  heldLayoutTextFree,
  parseLayoutTextKey,
} from "@/lib/studio-layout-edges";
import { slideTitle } from "@/lib/studio-widgets";

import { useStudio } from "../context/studio-context";
import type { InspectorTab } from "../session/unfinished-texts";
import { useRemovalNotice } from "../session/use-removal-notice";
import { filterLabelKey } from "./filters-tab";
import { isLayoutTextIn } from "./layout-tab";
import { SlideInspector } from "./slide-inspector";
import { WidgetInspector, type WidgetTab } from "./widget-inspector";
import { familyOf } from "./widget-tabs";

/**
 * The inspector's title, as its panel heads it: the widget's type, else
 * the slide (its name, or "Slide 3"). The tablet's sheet shows it beside
 * its handle.
 */
export function useInspectorTitle(): string {
  const { locale } = useStudio();
  const { widget, slide, slideIndex } = useStudio();
  if (widget) return widgetTypeName(widget.type, locale);
  return slide ? slideTitle(slide, Math.max(0, slideIndex), locale) : "";
}

/** The widget inspector's tab for the Studio's tab, null for a slide's. */
function widgetTab(tab: InspectorTab): WidgetTab | null {
  return tab === "data" || tab === "style" || tab === "layout" ? tab : null;
}

/** The tab a family was left on, and the Studio's tab it was set from. */
type Kept = { family: string | null; tab: WidgetTab; seen: InspectorTab };

/**
 * The frame's inspector (spec "The inspector"), on the package's
 * `InspectorPanel`: the widget inspector while
 * a widget is selected, else the slide inspector (tabs Slide, Filters,
 * Dashboard). Below 1,020 px the same panel is the sheet's content.
 *
 * The widget's tab is kept while another widget of the same family is
 * selected and reset to the first tab for another family; a tab set from
 * outside (a problem's link) is taken as it is. Kept here, where it
 * outlives a selection.
 */
export function InspectorRegion() {
  const { inspectorTab, setInspectorTab, unfinished } = useStudio();
  const { widget, slide, format, primaryFormat, draft } = useStudio();
  // A Layout number held in one format is not a draft value: when the
  // stage leaves that format its field is gone, and so is its text (it
  // could neither be seen nor cleared from the format shown).
  // It says so (a problem's link that leads to the primary format leaves
  // a custom one too): a notice, heard as it is seen.
  const edited = format.customFormat ?? primaryFormat;
  const shownFormat = useRef(edited);
  const notify = useNotify();
  const inspectorT = useT("studio.inspector");
  useEffect(() => {
    const before = shownFormat.current;
    if (before === edited) return;
    shownFormat.current = edited;
    const dropped = unfinished.items.filter((item) =>
      isLayoutTextIn(item.key, before),
    );
    for (const item of dropped) unfinished.clear(item.key);
    if (dropped.length > 0)
      notify({
        kind: "info",
        title: inspectorT("layoutTextsDropped", { count: dropped.length }),
      });
  }, [edited, unfinished, notify, inspectorT]);
  // A Layout number is held only for its refusal (another widget in the
  // way, the grid's edge): once the draft lets the widget take it (the
  // other widget moved), nothing refuses it and nothing is left to say,
  // so the text goes and holds Save up no longer. Its field, mounted or
  // not, shows the widget's place again; taking the number is the
  // person's own step.
  const customFormat = format.customFormat;
  useEffect(() => {
    for (const item of unfinished.items) {
      const key = parseLayoutTextKey(item.key);
      if (!key || key.format !== edited) continue;
      const slide = draft.slides.find((entry) =>
        entry.widgets.some((widget) => widget.id === key.widgetId),
      );
      const widget = slide?.widgets.find((entry) => entry.id === key.widgetId);
      if (
        slide &&
        widget &&
        heldLayoutTextFree(
          slide,
          widget,
          primaryFormat,
          customFormat,
          key.edge,
          item.text,
        )
      )
        unfinished.clear(item.key);
    }
  }, [draft, edited, primaryFormat, customFormat, unfinished]);
  // The Dashboard tab's held texts (an emptied Name, a colour not yet a
  // colour, a duration that is no number) never change the draft: a
  // change of the value from elsewhere (Undo, Redo, Load theirs, a
  // save's answer) is newer than the text, which goes. Kept
  // here, where it outlives the tab. A shared filter's emptied Label
  // the same way; it also goes with its filter.
  const dashboardValues: Record<string, unknown> = {
    "field:dashboard:name": draft.name,
    "field:dashboard:accent": draft.settings.accentColor,
    "field:dashboard:duration": draft.settings.defaultSlideSeconds,
    ...Object.fromEntries(
      (draft.settings.dataFilters ?? []).map((filter) => [
        filterLabelKey(filter.id),
        filter.name,
      ]),
    ),
  };
  const shownValues = useRef(dashboardValues);
  useEffect(() => {
    const before = shownValues.current;
    shownValues.current = dashboardValues;
    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(dashboardValues),
    ]))
      if (!Object.is(before[key], dashboardValues[key])) unfinished.clear(key);
  });
  // Here, where it outlives the widget it removes: its notice is shown
  // once the removal's render is seen (use-removal-notice.ts).
  const removed = useRemovalNotice();
  const family = widget ? familyOf(widget.type) : null;
  const [kept, setKept] = useState<Kept>({
    family,
    tab: widgetTab(inspectorTab) ?? "data",
    seen: inspectorTab,
  });
  let current = kept;
  if (inspectorTab !== kept.seen)
    current = {
      family: family ?? kept.family,
      tab: widgetTab(inspectorTab) ?? "data",
      seen: inspectorTab,
    };
  else if (family !== null && family !== kept.family)
    current = {
      family,
      tab: kept.family === null ? kept.tab : "data",
      seen: inspectorTab,
    };
  if (current !== kept) setKept(current);
  // The Studio's tab follows the one shown (a family reset), so a later
  // request for a tab (a problem's link) is always a change it sees.
  const shown = widget ? current.tab : null;
  useEffect(() => {
    if (shown !== null && widgetTab(inspectorTab) !== shown)
      setInspectorTab(shown);
  }, [shown, inspectorTab, setInspectorTab]);

  return (
    <div
      data-testid="studio-inspector"
      className="flex h-full min-h-0 flex-col"
    >
      {widget && slide ? (
        // A selected widget is always on the selected slide.
        <WidgetInspector
          widget={widget}
          slide={slide}
          tab={current.tab}
          removed={removed}
          onTab={(tab) => {
            setKept({ family, tab, seen: tab });
            setInspectorTab(tab);
          }}
        />
      ) : slide ? (
        <SlideInspector slide={slide} removed={removed} />
      ) : null}
    </div>
  );
}
