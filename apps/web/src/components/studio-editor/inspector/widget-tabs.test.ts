import { describe, expect, it } from "vitest";

import { WIDGET_TYPES, type WidgetType } from "@netrics/domain";

import {
  LAYOUT_GROUPS,
  WIDGET_TABS,
  familyOf,
  tabOf,
  type FieldGroup,
} from "./widget-tabs";
import { drawnGroups, hasWidgetFields } from "./fields/widget-fields";

/*
 * The field groups of today's WidgetPanel per type, read from the
 * pre-split code (widget-panel.tsx at c8d50d82): the type select, the
 * head's position line, the fit check at the foot, and per type the
 * fieldsets and blocks it drew (DataFields' "Data" and "Bars"/"Rows",
 * CompareFields, GoalFields, ReviewFields' "Review", "Style" and "Hide
 * this review", the family editors, FilterExclusions, and StyleFields'
 * case). The Title is pinned above the tabs and in none.
 */
const TODAY: Record<WidgetType, readonly FieldGroup[]> = {
  metric: ["type", "position", "fitCheck", "binding", "exclusions", "style"],
  line: ["type", "position", "fitCheck", "binding", "exclusions", "style"],
  bar: ["type", "position", "fitCheck", "binding", "grouping", "exclusions"],
  table: [
    "type",
    "position",
    "fitCheck",
    "binding",
    "grouping",
    "exclusions",
    "style",
  ],
  // Today's compare options drew the format, the ratio label and the
  // change, and its fields "Save as measure": Task 14 makes them groups
  // of their own.
  compare: [
    "type",
    "position",
    "fitCheck",
    "compare",
    "compareFormat",
    "exclusions",
    "saveMeasure",
    "compareChange",
  ],
  gauge: ["type", "position", "fitCheck", "goal", "exclusions", "style"],
  // Today's review fieldset drew the connection, the app and the app
  // icon; its "Style" the stars, the text and the author: Task 17 makes
  // the stars and the text a group of their own (reviewFilters) and moves
  // the icon to the author (reviewStyle).
  review: [
    "type",
    "position",
    "fitCheck",
    "review",
    "reviewFilters",
    "reviewStyle",
    "hideReview",
    "exclusions",
  ],
  status: ["type", "position", "fitCheck", "sources", "showAge"],
  // Today's measure fieldset also drew the view and the number formats:
  // Task 15 makes them groups of their own.
  measure: ["type", "position", "fitCheck", "measure", "view", "formats"],
  // Changed on purpose by Task 16 (the fixture names the groups the tab
  // table may hold, read from today's panel where it still draws them):
  // today's items, rows and state fieldsets also drew FilterExclusions
  // (Task 16 draws them there again) and how the items and states show,
  // now a group of its own; a rows widget's Style says where its columns'
  // number formats are (`rowsStyle`).
  items: ["type", "position", "fitCheck", "items", "itemsStyle"],
  rows: ["type", "position", "fitCheck", "rows", "rowsStyle"],
  state: ["type", "position", "fitCheck", "state", "stateStyle"],
  // Today's text, clock, countdown and image fieldsets drew their look
  // too: Task 17 makes it a group of its own (textStyle, …).
  text: ["type", "position", "fitCheck", "text", "textStyle"],
  clock: ["type", "position", "fitCheck", "clock", "clockStyle"],
  countdown: ["type", "position", "fitCheck", "countdown", "countdownStyle"],
  image: ["type", "position", "fitCheck", "image", "imageStyle"],
};

describe("the widget inspector's tabs", () => {
  it("every field group of today's WidgetPanel appears in exactly one tab for its type", () => {
    for (const type of WIDGET_TYPES) {
      const tabs = WIDGET_TABS[type];
      for (const group of TODAY[type]) {
        const holders = [
          tabs.data.includes(group),
          tabs.style.includes(group),
          LAYOUT_GROUPS.includes(group),
        ].filter(Boolean);
        expect(holders, `${type}: ${group}`).toHaveLength(1);
      }
      // And no tab holds a group today's panel did not draw.
      for (const group of [...tabs.data, ...tabs.style]) {
        expect(TODAY[type], `${type}: ${group}`).toContain(group);
      }
    }
  });

  it("says each group's tab; Data is Content for what is not data", () => {
    expect(tabOf("metric", "binding")).toBe("data");
    expect(tabOf("metric", "style")).toBe("style");
    expect(tabOf("metric", "position")).toBe("layout");
    expect(tabOf("text", "text")).toBe("data");
    expect(WIDGET_TABS.text.first).toBe("content");
    expect(WIDGET_TABS.image.first).toBe("content");
    expect(WIDGET_TABS.bar.first).toBe("data");
  });

  it("keeps a tab within a family: metric, line, bar and table are one", () => {
    expect(familyOf("line")).toBe(familyOf("bar"));
    expect(familyOf("metric")).not.toBe(familyOf("text"));
  });
});

/*
 * The tab table is what the inspector renders (moved from Task 13's
 * legacy-fields.test.tsx when its last family was rebuilt, Task 17):
 * every group a tab lists is drawn by its family, and the Style tab has
 * content exactly when the table gives it groups (else it says so).
 */
describe("the tab table is what the inspector renders", () => {
  it("every group a tab lists is drawn by its family", () => {
    for (const type of WIDGET_TYPES)
      for (const tab of ["data", "style"] as const)
        for (const group of WIDGET_TABS[type][tab].filter(
          (entry) => entry !== "type",
        ))
          expect(drawnGroups(type), `${type} ${tab}: ${group}`).toContain(
            group,
          );
  });

  it("every group a family draws is listed in a tab of one of its types", () => {
    // The other direction (Task 22, from Task 17's re-review 2, m5): a
    // group nobody lists would never show. A family shared by several
    // types (metric, line, bar and table) draws the union of theirs, so a
    // group counts when any type of the family lists it.
    for (const type of WIDGET_TYPES) {
      const listed = new Set(
        WIDGET_TYPES.filter(
          (other) => familyOf(other) === familyOf(type),
        ).flatMap((other) => [
          ...WIDGET_TABS[other].data,
          ...WIDGET_TABS[other].style,
        ]),
      );
      for (const group of drawnGroups(type))
        expect(listed.has(group), `${type} draws ${group}`).toBe(true);
    }
  });

  it("the Style tab has fields exactly when the table gives it groups", () => {
    for (const type of WIDGET_TYPES)
      expect(hasWidgetFields(type, "style"), type).toBe(
        WIDGET_TABS[type].style.length > 0,
      );
  });
});
