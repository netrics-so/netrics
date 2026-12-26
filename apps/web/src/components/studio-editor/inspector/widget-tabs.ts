import type { WidgetType } from "@netrics/domain";

/*
 * Which field group of a widget sits in which tab of the widget inspector
 * (spec "The widget inspector", "Per type"; web UI redesign, stage 5, Task
 * 13). Pure, and the one table the inspector renders from: the owner
 * moves a group by moving its name here (each family's fields,
 * `fields/widget-fields.tsx`, draw it in that tab; `widget-tabs.test.ts`
 * holds the two together). A group is one of today's WidgetPanel groups, named as the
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

/** The metric family's data: the binding with its filters, the exclusions. */
const DATA = ["type", "binding", "exclusions"] as const;
/** A bar's and a table's: the grouping after the binding (Task 14). */
const GROUPED = ["type", "binding", "grouping", "exclusions"] as const;

export const WIDGET_TABS: Record<WidgetType, Tabs> = {
  metric: { first: "data", data: DATA, style: ["style"] },
  line: { first: "data", data: DATA, style: ["style"] },
  bar: { first: "data", data: GROUPED, style: [] },
  table: { first: "data", data: GROUPED, style: ["style"] },
  // Task 14: "Show as" and the ratio label sit in Data, the change in
  // Style, "Save as measure" last (spec "Per type").
  compare: {
    first: "data",
    data: ["type", "compare", "compareFormat", "exclusions", "saveMeasure"],
    style: ["compareChange"],
  },
  gauge: {
    first: "data",
    data: ["type", "goal", "exclusions"],
    style: ["style"],
  },
  // Task 17: the review's filters (lowest rating, only with text) stay in
  // Data; the author and the app icon are its Style. A status board's
  // "Show age" is Style.
  review: {
    first: "data",
    data: ["type", "review", "reviewFilters", "hideReview", "exclusions"],
    style: ["reviewStyle"],
  },
  status: { first: "data", data: ["type", "sources"], style: ["showAge"] },
  // Task 15: the View and the number formats are groups of their own,
  // in Style (spec "Per type").
  measure: {
    first: "data",
    data: ["type", "measure"],
    style: ["view", "formats"],
  },
  // Task 16: each draws its exclusions inside its own fields (as
  // measures do), where its binding can take them; how the items and the
  // states show is a group of its own, in Style (spec "Per type").
  items: { first: "data", data: ["type", "items"], style: ["itemsStyle"] },
  // A rows column's number format sits in its column (Data); Style says
  // so (fix round 1).
  rows: { first: "data", data: ["type", "rows"], style: ["rowsStyle"] },
  state: { first: "data", data: ["type", "state"], style: ["stateStyle"] },
  // Task 17: what each drew in one fieldset splits into its content and
  // its look (spec "Per type").
  text: { first: "content", data: ["type", "text"], style: ["textStyle"] },
  clock: { first: "content", data: ["type", "clock"], style: ["clockStyle"] },
  countdown: {
    first: "content",
    data: ["type", "countdown"],
    style: ["countdownStyle"],
  },
  image: { first: "content", data: ["type", "image"], style: ["imageStyle"] },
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
