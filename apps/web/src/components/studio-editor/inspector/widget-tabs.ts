import { WIDGET_TYPES, type WidgetType } from "@netrics/domain";

import { FAMILIES } from "./families";
import type { GroupId } from "./families/types";

/*
 * Which field group of a widget sits in which tab of the widget inspector
 * (spec "The widget inspector", "Per type"), read from the families
 * (`families/<type>.tsx`): the owner moves a group by moving it there.
 * The Type field leads the first tab and the Title is pinned above the
 * tabs; the Layout tab (the position and size, and the fit check) is the
 * inspector's own.
 */

type Tabs = {
  /** The first tab's label: "Data", or "Content" for what is not data. */
  first: "data" | "content";
  data: GroupId[];
  style: GroupId[];
};

// The cast is sound: one entry per member of WIDGET_TYPES, the full list
// of types; a typed builder would need it inside or a second per-type
// table. "WIDGET_TABS equals today's table" (registry.test.ts) pins it.
export const WIDGET_TABS = Object.fromEntries(
  WIDGET_TYPES.map((type) => {
    const family = FAMILIES[type];
    return [
      type,
      {
        first: family.first,
        data: family.data.map((group) => group.id),
        style: family.style.map((group) => group.id),
      },
    ];
  }),
) as Record<WidgetType, Tabs>;

/**
 * The family a widget's tab is kept for (spec: "The chosen tab is kept
 * while another widget of the same family is selected and reset to the
 * first tab for another family"): types that share their field groups.
 */
export function familyOf(type: WidgetType): string {
  switch (type) {
    case "metric":
    case "line":
    case "bar":
    case "table":
      return "metric";
    default:
      return type;
  }
}
