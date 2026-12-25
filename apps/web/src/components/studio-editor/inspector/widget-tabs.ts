import type { WidgetType } from "@netrics/domain";

/*
 * Which field group of a widget sits in which tab of the widget inspector
 * (spec "The widget inspector", "Per type"; web UI redesign, stage 5, Task
 * 13). Pure, and the one table the inspector renders from: the owner
 * moves a group by moving its name here (`legacy-fields.tsx` draws each
 * old part in the tab of its groups; a part that draws several groups,
 * such as DataFields' binding and grouping, moves with all of them until
 * its family is rebuilt; `legacy-fields.test.tsx` holds the two together). A group is one of today's WidgetPanel groups, named as the
 * pre-split code drew them (a fieldset's legend or a field's id); the
 * Title is pinned above the tabs and in none. What is in neither `data`
 * nor `style` sits in Layout: the position and size, and the fit check.
 * Tasks 14 to 17 rebuild the families and may rename their groups here.
 */

/** A group of fields: "type", "binding", "style", "fitCheck", … */
export type FieldGroup = string;

/** The groups every type has in its Layout tab. */
export const LAYOUT_GROUPS: readonly FieldGroup[] = ["position", "fitCheck"];

type Tabs = {
  /** The first tab's label: "Data", or "Content" for what is not data. */
  first: "data" | "content";
  data: readonly FieldGroup[];
  style: readonly FieldGroup[];
};

/** The metric family's data: the binding, bar and table grouping, exclusions. */
const DATA = ["type", "binding", "exclusions"] as const;

export const WIDGET_TABS: Record<WidgetType, Tabs> = {
  metric: { first: "data", data: DATA, style: ["style"] },
  line: { first: "data", data: DATA, style: ["style"] },
  bar: { first: "data", data: [...DATA, "grouping"], style: [] },
  table: { first: "data", data: [...DATA, "grouping"], style: ["style"] },
  compare: {
    first: "data",
    data: ["type", "compare", "exclusions"],
    style: ["compareOptions"],
  },
  gauge: {
    first: "data",
    data: ["type", "goal", "exclusions"],
    style: ["style"],
  },
  // One old component draws these groups together until Task 17 splits
  // them: the review's options and a status board's "Show age" stay in
  // its first tab meanwhile.
  review: {
    first: "data",
    data: ["type", "review", "reviewStyle", "hideReview", "exclusions"],
    style: [],
  },
  status: { first: "data", data: ["type", "sources", "showAge"], style: [] },
  // Task 15: the View and the number formats are groups of their own,
  // in Style (spec "Per type").
  measure: {
    first: "data",
    data: ["type", "measure"],
    style: ["view", "formats"],
  },
  items: { first: "data", data: ["type", "items"], style: [] },
  rows: { first: "data", data: ["type", "rows"], style: [] },
  state: { first: "data", data: ["type", "state"], style: [] },
  text: { first: "content", data: ["type", "text"], style: [] },
  clock: { first: "content", data: ["type", "clock"], style: [] },
  countdown: { first: "content", data: ["type", "countdown"], style: [] },
  image: { first: "content", data: ["type", "image"], style: [] },
};

/** The tab a group of `type` sits in. */
export function tabOf(
  type: WidgetType,
  group: FieldGroup,
): "data" | "style" | "layout" {
  const tabs = WIDGET_TABS[type];
  if (tabs.data.includes(group)) return "data";
  if (tabs.style.includes(group)) return "style";
  return "layout";
}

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
