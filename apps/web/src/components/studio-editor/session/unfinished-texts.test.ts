import { describe, expect, it } from "vitest";

import { formulaDraftKey } from "@/lib/studio-document";

import {
  isFormulaDraft,
  liveUnfinished,
  unfinishedIssues,
  unfinishedTexts,
  type UnfinishedText,
} from "./unfinished-texts";

// The Studio's unfinished texts (web UI redesign, stage 5, Task 8; my call
// 24): a registry in state instead of the page's markup.

const currency: UnfinishedText = {
  key: "field:w1:currency",
  widgetId: "w1",
  slideId: "s1",
  tab: "style",
  fieldId: "w1-currency",
  text: "EU",
  label: "Currency",
};
const formula: UnfinishedText = {
  key: formulaDraftKey({ id: "w2", type: "measure" }),
  widgetId: "w2",
  slideId: "s1",
  tab: "data",
  fieldId: "",
  text: "region = 'EU",
  label: "Revenue (measure)",
};

const words = (
  key: "unfinished" | "unfinishedFormula",
  { label }: { label: string },
) => `${key}:${label}`;

describe("unfinishedTexts", () => {
  it("sets, replaces and clears an entry, telling its subscribers", () => {
    const registry = unfinishedTexts();
    let heard = 0;
    const stop = registry.subscribe(() => (heard += 1));
    registry.set(currency);
    expect(registry.items).toEqual([currency]);
    registry.set({ ...currency, text: "EUR" });
    expect(registry.items).toEqual([{ ...currency, text: "EUR" }]);
    // The same entry again changes nothing (no new list, no call).
    const before = registry.items;
    registry.set({ ...currency, text: "EUR" });
    expect(registry.items).toBe(before);
    expect(heard).toBe(2);
    registry.clear(currency.key);
    expect(registry.items).toEqual([]);
    registry.clear("field:nothing");
    expect(heard).toBe(3);
    stop();
    registry.set(currency);
    expect(heard).toBe(3);
  });

  it("clearWidget clears every entry of a widget and no other", () => {
    const registry = unfinishedTexts();
    registry.set(currency);
    registry.set({ ...currency, key: "field:w1:decimals", fieldId: "w1-dec" });
    registry.set(formula);
    registry.clearWidget("w1");
    expect(registry.items).toEqual([formula]);
  });
});

describe("unfinishedIssues", () => {
  it("leads each item to its field (target = fieldId); a formula has none", () => {
    expect(unfinishedIssues([currency, formula], words)).toEqual([
      {
        id: `unfinished:${currency.key}`,
        label: "unfinished:Currency",
        target: "w1-currency",
      },
      {
        id: `unfinished:${formula.key}`,
        label: "unfinishedFormula:Revenue (measure)",
      },
    ]);
  });

  it("tells a filter formula's draft (its widget's key) from a field's text", () => {
    expect(isFormulaDraft(formula)).toBe(true);
    expect(isFormulaDraft(currency)).toBe(false);
  });

  it("counts only entries of widgets the draft still has, with that type", () => {
    const slides = [
      {
        widgets: [
          { id: "w1", type: "metric" },
          { id: "w2", type: "rows" },
        ],
      },
    ];
    // w2's formula was typed while it was a measure.
    expect(liveUnfinished([currency, formula], slides)).toEqual([currency]);
    expect(liveUnfinished([currency, formula], [{ widgets: [] }])).toEqual([]);
    const dashboardLevel = {
      ...currency,
      widgetId: null,
      slideId: null,
      key: "field:accent",
    };
    expect(liveUnfinished([dashboardLevel], [])).toEqual([dashboardLevel]);
  });

  it("counts a slide's entry only while the draft has its slide (Task 13 fix round 1)", () => {
    const duration = {
      ...currency,
      key: "field:slide:s1:duration",
      widgetId: null,
      slideId: "s1",
      tab: "slide" as const,
      text: "3,",
    };
    const both = [
      { id: "s1", widgets: [] },
      { id: "s2", widgets: [] },
    ];
    expect(liveUnfinished([duration], both)).toEqual([duration]);
    // Its slide deleted: it no longer holds Save up…
    expect(liveUnfinished([duration], [{ id: "s2", widgets: [] }])).toEqual([]);
    // …and Undo brings the slide, so the entry counts again.
    expect(liveUnfinished([duration], both)).toEqual([duration]);
  });
});
