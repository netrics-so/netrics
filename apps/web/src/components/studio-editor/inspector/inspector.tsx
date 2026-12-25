"use client";

import { useState } from "react";

import { useT } from "@/lib/i18n/client";
import { widgetTypeName } from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import type { InspectorTab } from "../session/unfinished-texts";
import { useRemovalNotice } from "../session/use-removal-notice";
import { SlideInspector } from "./slide-inspector";
import { WidgetInspector, type WidgetTab } from "./widget-inspector";
import { familyOf } from "./widget-tabs";

/**
 * The inspector's title, as its panel heads it: the widget's type, else
 * the slide ("Slide 3"). The tablet's sheet shows it beside its handle.
 */
export function useInspectorTitle(): string {
  const { locale } = useStudio();
  const rail = useT("studio.rail");
  const { widget, slide, slideIndex } = useStudioModelContext();
  if (widget) return widgetTypeName(widget.type, locale);
  return slide ? rail("slide", { number: Math.max(0, slideIndex) + 1 }) : "";
}

/** The widget inspector's tab for the Studio's tab, null for a slide's. */
function widgetTab(tab: InspectorTab): WidgetTab | null {
  return tab === "data" || tab === "style" || tab === "layout" ? tab : null;
}

/** The tab a family was left on, and the Studio's tab it was set from. */
type Kept = { family: string | null; tab: WidgetTab; seen: InspectorTab };

/**
 * The frame's inspector (spec "The inspector"; web UI redesign, stage 5,
 * Task 13), on the package's `InspectorPanel`: the widget inspector while
 * a widget is selected, else the slide inspector (tabs Slide, Filters,
 * Dashboard). Below 1,020 px the same panel is the sheet's content.
 *
 * The widget's tab is kept while another widget of the same family is
 * selected and reset to the first tab for another family; a tab set from
 * outside (a problem's link) is taken as it is. Kept here, where it
 * outlives a selection.
 */
export function InspectorRegion() {
  const { inspectorTab, setInspectorTab } = useStudio();
  const { widget, slide } = useStudioModelContext();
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

  return (
    <div
      data-testid="studio-inspector"
      className="flex h-full min-h-0 flex-col"
    >
      {widget ? (
        <WidgetInspector
          widget={widget}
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
