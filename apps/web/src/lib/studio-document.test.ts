import { describe, expect, it } from "vitest";

import {
  replaceDashboardRequestSchema,
  createDashboardRequestSchema,
  type Dashboard,
  type DashboardWidget,
  type FormatWarning,
} from "@netrics/contracts";
import { STUDIO_LIMITS, slideLayoutProblem } from "@netrics/domain";

import {
  copyName,
  createStudioReducer,
  documentProblems,
  findFreePlacement,
  formulaDraftKey,
  pendingFormulaDrafts,
  initialStudioState,
  insertionIndex,
  isDirty,
  reorderTarget,
  savedDocument,
  selectedSlide,
  toCopyRequest,
  toReplaceRequest,
  type StudioAction,
  type StudioState,
} from "./studio-document";
import { draftProductKey, loadDraftProductApps } from "./studio-product-apps";
import { pinnedTableVersions } from "./dashboard-data-api";
import { widgetTableRef } from "./studio-tables";
import { boundTableRefs } from "./use-bindable-tables";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function ids() {
  let next = 1000;
  return () => ID(next++);
}

const metric: DashboardWidget = {
  type: "metric",
  id: ID(11),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  metricKey: "downloads",
  aggregation: "sum",
  period: "last_7_days",
  dimensions: {},
  displayCurrency: null,
  resourceName: "Wurfel",
  allResourcesName: null,
  options: { showSparkline: true, showChange: true },
};

function dashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    id: ID(1),
    name: "Overview",
    projectId: null,
    version: 3,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    archivedAt: null,
    settings: {
      showHeader: true,
      autoAdvance: true,
      defaultSlideSeconds: 20,
      transition: "fade",
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: null,
      logoImageId: null,
    },
    slides: [
      {
        id: ID(2),
        position: 0,
        name: "Sales",
        durationSeconds: null,
        enabled: true,
        background: null,
        logoImageId: null,
        scope: {},
        widgets: [metric],
        layouts: [],
        formatWarnings: [],
      },
    ],
    primaryFormat: "16x9",
    tiles: [],
    ...overrides,
  };
}

function run(state: StudioState, ...actions: StudioAction[]) {
  const reduce = createStudioReducer(ids());
  return actions.reduce(reduce, state);
}

const names = (state: StudioState) =>
  state.draft.slides.map((slide) => slide.name ?? slide.id);

describe("studio document reducer", () => {
  it("starts clean, on the first slide, with nothing to undo", () => {
    const state = initialStudioState(dashboard(), "en");
    expect(isDirty(state)).toBe(false);
    expect(state.selectedSlideId).toBe(ID(2));
    expect(state.past).toEqual([]);
  });

  it("adds slides after the selected one and selects them", () => {
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "addSlide" },
      { type: "updateSlide", slideId: ID(1000), patch: { name: "Reviews" } },
      { type: "selectSlide", slideId: ID(2) },
      { type: "addSlide" },
    );
    expect(names(state)).toEqual(["Sales", ID(1001), "Reviews"]);
    expect(state.selectedSlideId).toBe(ID(1001));
    expect(isDirty(state)).toBe(true);
    expect(state.announcement?.text).toBe("Slide 2 added.");
  });

  it("stops at the slide limit and says so", () => {
    let state = initialStudioState(dashboard(), "en");
    for (let i = 0; i < STUDIO_LIMITS.slides + 2; i++) {
      state = run(state, { type: "addSlide" });
    }
    expect(state.draft.slides).toHaveLength(STUDIO_LIMITS.slides);
    expect(state.announcement?.text).toMatch(/at most 12 slides/);
  });

  it("duplicates a slide with new slide and widget ids", () => {
    const state = run(initialStudioState(dashboard(), "en"), {
      type: "duplicateSlide",
      slideId: ID(2),
    });
    const [original, copy] = state.draft.slides;
    expect(copy!.name).toBe("Sales (copy)");
    expect(copy!.id).not.toBe(original!.id);
    expect(copy!.widgets[0]!.id).not.toBe(original!.widgets[0]!.id);
    expect(copy!.widgets[0]).toMatchObject({ metricKey: "downloads", x: 0 });
    expect(state.selectedSlideId).toBe(copy!.id);
  });

  it("deletes a slide, selects its neighbour, and never the last one", () => {
    let state = run(
      initialStudioState(dashboard(), "en"),
      { type: "addSlide" },
      { type: "addSlide" },
    );
    const [, second, third] = state.draft.slides;
    state = run(
      state,
      { type: "selectSlide", slideId: third!.id },
      { type: "deleteSlide", slideId: third!.id },
    );
    expect(state.draft.slides).toHaveLength(2);
    expect(state.selectedSlideId).toBe(second!.id);
    state = run(
      state,
      { type: "deleteSlide", slideId: second!.id },
      { type: "deleteSlide", slideId: ID(2) },
    );
    expect(names(state)).toEqual(["Sales"]);
  });

  it("reorders slides and announces the new position", () => {
    let state = run(
      initialStudioState(dashboard(), "en"),
      { type: "addSlide" },
      { type: "updateSlide", slideId: ID(1000), patch: { name: "B" } },
      { type: "addSlide" },
      { type: "updateSlide", slideId: ID(1001), patch: { name: "C" } },
    );
    expect(names(state)).toEqual(["Sales", "B", "C"]);
    state = run(state, { type: "moveSlide", slideId: ID(1001), to: 0 });
    expect(names(state)).toEqual(["C", "Sales", "B"]);
    expect(state.announcement?.text).toBe("“C” moved to position 1 of 3.");
    // Out of range moves clamp; a move to the same place changes nothing.
    state = run(state, { type: "moveSlide", slideId: ID(1001), to: 99 });
    expect(names(state)).toEqual(["Sales", "B", "C"]);
    const same = run(state, { type: "moveSlide", slideId: ID(1001), to: 2 });
    expect(same).toBe(state);
  });

  it("is clean again when an edit is reverted by hand", () => {
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "rename", name: "Overview 2" },
      { type: "rename", name: "Overview" },
    );
    expect(isDirty(state)).toBe(false);
  });

  it("undoes typing as one step, and redoes it", () => {
    let state = run(
      initialStudioState(dashboard(), "en"),
      { type: "rename", name: "O", step: "typing" },
      { type: "rename", name: "Ov", step: "typing" },
      { type: "rename", name: "Ove", step: "typing" },
      { type: "updateSettings", patch: { showHeader: false } },
    );
    expect(state.past).toHaveLength(2);
    state = run(state, { type: "undo" });
    expect(state.draft.settings.showHeader).toBe(true);
    expect(state.draft.name).toBe("Ove");
    state = run(state, { type: "undo" });
    expect(state.draft.name).toBe("Overview");
    expect(isDirty(state)).toBe(false);
    state = run(state, { type: "redo" }, { type: "redo" });
    expect(state.draft).toMatchObject({
      name: "Ove",
      settings: { showHeader: false },
    });
    // A new edit drops the redo history.
    state = run(state, { type: "undo" }, { type: "rename", name: "X" });
    expect(state.future).toEqual([]);
  });

  describe("one Undo per action (#1466)", () => {
    const title = (value: string, typing = true): StudioAction => ({
      type: "updateWidget",
      widgetId: ID(11),
      patch: { title: value },
      ...(typing ? { step: "typing" as const } : {}),
    });
    const widgetOf = (state: StudioState) => state.draft.slides[0]!.widgets[0]!;

    it("joins only typing on the same field of the same target", () => {
      const start = run(initialStudioState(dashboard(), "en"), {
        type: "addSlide",
      });
      const other = ID(1000);
      let state = run(
        start,
        title("A"),
        title("AB"),
        // The same field without "typing": a step of its own.
        title("ABC", false),
        title("ABCD", false),
        // Typing in another field of the same widget.
        {
          type: "updateWidgetOptions",
          widgetId: ID(11),
          patch: { showChange: false },
          step: "typing",
        },
        // The same field of another target.
        {
          type: "updateSlide",
          slideId: ID(2),
          patch: { name: "S" },
          step: "typing",
        },
        {
          type: "updateSlide",
          slideId: other,
          patch: { name: "S" },
          step: "typing",
        },
        {
          type: "updateSlide",
          slideId: other,
          patch: { name: "Sa" },
          step: "typing",
        },
      );
      // A, ABC, ABCD, the option, slide 1's name, slide 2's name (joined).
      expect(state.past.length - start.past.length).toBe(6);
      state = run(state, { type: "undo" });
      expect(state.draft.slides[1]!.name).toBeNull();
      expect(state.draft.slides[0]!.name).toBe("S");
      state = run(state, { type: "undo" }, { type: "undo" });
      expect(widgetOf(state).options).toMatchObject({ showChange: true });
      expect(widgetOf(state).title).toBe("ABCD");
      state = run(state, { type: "undo" });
      expect(widgetOf(state).title).toBe("ABC");
      state = run(state, { type: "undo" });
      expect(widgetOf(state).title).toBe("AB");
    });

    it("a typing run ends on blur and on another action", () => {
      const start = initialStudioState(dashboard(), "en");
      // Ended by the field losing the focus.
      let state = run(
        start,
        title("A"),
        title("AB"),
        { type: "endTyping" },
        title("ABC"),
      );
      expect(state.past).toHaveLength(2);
      expect(run(state, { type: "undo" }).draft).toEqual(
        run(start, title("AB")).draft,
      );
      // Ended by another action, even one that changes no draft.
      state = run(
        start,
        title("A"),
        { type: "selectWidget", widgetId: ID(11) },
        title("AB"),
        { type: "announce", text: "Hello" },
        title("ABC"),
        { type: "updateSettings", patch: { showHeader: false } },
        { type: "updateSettings", patch: { showHeader: true } },
        title("ABCD"),
      );
      expect(state.past).toHaveLength(6);
      // A blur with no typing run changes nothing.
      expect(run(start, { type: "endTyping" })).toBe(start);
    });

    it("an edit equal to the current draft records no step and keeps revision", () => {
      const start = run(initialStudioState(dashboard(), "en"), title("A"));
      const same = [
        title("A", false),
        { type: "rename", name: "Overview" },
        { type: "setProject", projectId: null },
        { type: "updateSettings", patch: { showHeader: true } },
        { type: "updateSlide", slideId: ID(2), patch: { name: "Sales" } },
        {
          type: "updateWidgetOptions",
          widgetId: ID(11),
          patch: { showChange: true },
        },
      ] satisfies StudioAction[];
      for (const action of same) {
        const next = run(start, action);
        expect(next.draft).toBe(start.draft);
        expect(next.past).toBe(start.past);
        expect(next.future).toBe(start.future);
        expect(next.revision).toBe(start.revision);
      }
      // Nor does it drop the redo history.
      const undone = run(start, { type: "undo" });
      const kept = run(undone, { type: "rename", name: "Overview" });
      expect(kept.future).toHaveLength(1);
      expect(kept.revision).toBe(undone.revision);
    });

    it("the rows source switch with proposed mappings is one step", () => {
      const team = {
        id: "team",
        name: "Team",
        type: "string" as const,
        mode: "values" as const,
        mappings: [] as { table: string; fieldId: string }[],
        defaultValue: null,
      };
      const rows: DashboardWidget = {
        type: "rows",
        id: ID(31),
        x: 4,
        y: 0,
        w: 6,
        h: 4,
        title: null,
        binding: {
          source: { table: { ref: ID(81) } },
          columns: [{ id: "name" }],
          sort: { columnId: "name", direction: "asc" },
          limit: 10,
          exclusions: [],
        },
        options: {},
      } as DashboardWidget;
      const start = initialStudioState(
        dashboard({
          settings: { ...dashboard().settings, dataFilters: [team] },
          slides: [{ ...dashboard().slides[0]!, widgets: [metric, rows] }],
        }),
        "en",
      );
      const mapped = [
        { ...team, mappings: [{ table: ID(82), fieldId: "team" }] },
      ];
      const switched = run(start, {
        type: "updateWidget",
        widgetId: rows.id,
        patch: {
          binding: {
            source: { table: { ref: ID(82) } },
            columns: [{ id: "team" }],
            sort: { columnId: "team", direction: "asc" },
            limit: 10,
            exclusions: [],
          },
        },
        dataFilters: mapped,
      } as StudioAction);
      expect(switched.past).toHaveLength(1);
      expect(switched.draft.settings.dataFilters).toEqual(mapped);
      expect(run(switched, { type: "undo" }).draft).toEqual(start.draft);
    });

    describe("a scope's name read after the metric's pick", () => {
      const pick = (metricKey: string): StudioAction => ({
        type: "updateWidget",
        widgetId: ID(11),
        patch: { metricKey, resourceName: null, allResourcesName: null },
      });
      const named = (metricKey: string): StudioAction => ({
        type: "nameScope",
        widgetId: ID(11),
        connectionId: ID(9),
        metricKey,
        name: "All apps",
      });
      const bound = (state: StudioState) =>
        widgetOf(state) as {
          metricKey: string;
          allResourcesName: string | null;
        };
      const scopeOf = (state: StudioState) => bound(state).allResourcesName;

      it("joins the step that picked the metric, after other edits too", () => {
        const picked = run(
          initialStudioState(dashboard(), "en"),
          pick("orders"),
        );
        const edited = run(
          picked,
          { type: "updateSettings", patch: { showHeader: false } },
          title("Shop", false),
        );
        const late = run(edited, named("orders"));
        expect(scopeOf(late)).toBe("All apps");
        // No step of its own, no new revision, the redo history kept.
        expect(late.past).toHaveLength(edited.past.length);
        expect(late.revision).toBe(edited.revision);
        // Undo of the later edits keeps the name; Undo of the pick takes
        // it with the metric.
        let state = run(late, { type: "undo" }, { type: "undo" });
        expect(bound(state).metricKey).toBe("orders");
        expect(scopeOf(state)).toBe("All apps");
        state = run(state, { type: "undo" });
        expect(bound(state).metricKey).toBe("downloads");
        expect(scopeOf(state)).toBeNull();
        // Redo brings the pick back with its name.
        state = run(state, { type: "redo" });
        expect(scopeOf(state)).toBe("All apps");
      });

      it("leaves the draft alone once it shows another metric, one resource, a name, or no widget", () => {
        const picked = run(
          initialStudioState(dashboard(), "en"),
          pick("orders"),
        );
        const after = [
          run(picked, { type: "undo" }),
          run(picked, pick("visits")),
          run(picked, {
            type: "updateWidget",
            widgetId: ID(11),
            patch: { dimensions: { resource: "app-1" } },
          }),
          run(picked, {
            type: "updateWidget",
            widgetId: ID(11),
            patch: { allResourcesName: "Every app" },
          }),
          run(picked, { type: "deleteWidget", widgetId: ID(11) }),
        ];
        for (const state of after) {
          const late = run(state, named("orders"));
          expect(late.draft).toBe(state.draft);
          expect(late.revision).toBe(state.revision);
        }
      });

      it("a pick undone before the name came gets it on Redo", () => {
        const undone = run(
          initialStudioState(dashboard(), "en"),
          pick("orders"),
          { type: "undo" },
        );
        const late = run(undone, named("orders"));
        expect(scopeOf(late)).toBeNull();
        const redone = run(late, { type: "redo" });
        expect(bound(redone).metricKey).toBe("orders");
        expect(scopeOf(redone)).toBe("All apps");
      });

      it("leaves a step equal to the saved version as saved", () => {
        // Saved showing the metric unnamed (its resources changed since):
        // an Undo back to it still reads as clean.
        const start = initialStudioState(
          dashboard({
            slides: [
              {
                ...dashboard().slides[0]!,
                widgets: [{ ...metric, metricKey: "orders" }],
              },
            ],
          }),
          "en",
        );
        const edited = run(start, title("Shop", false));
        const late = run(edited, named("orders"));
        expect(scopeOf(late)).toBe("All apps");
        const back = run(late, { type: "undo" });
        expect(scopeOf(back)).toBeNull();
        expect(isDirty(back)).toBe(false);
      });

      it("names a compare widget's bottom (its denominator) only", () => {
        const compare = {
          ...metric,
          type: "compare",
          denominator: {
            connectionId: ID(9),
            metricKey: "orders",
            aggregation: "sum",
            dimensions: {},
            resourceName: null,
            allResourcesName: null,
          },
          options: { format: "percent", ratioLabel: null, showChange: true },
        } as unknown as DashboardWidget;
        const start = initialStudioState(
          dashboard({
            slides: [{ ...dashboard().slides[0]!, widgets: [compare] }],
          }),
          "en",
        );
        const named = run(start, {
          type: "nameScope",
          widgetId: ID(11),
          side: "denominator",
          connectionId: ID(9),
          metricKey: "orders",
          name: "All apps",
        });
        const widget = named.draft.slides[0]!.widgets[0] as unknown as {
          allResourcesName: string | null;
          denominator: { allResourcesName: string | null };
        };
        expect(widget.denominator.allResourcesName).toBe("All apps");
        expect(widget.allResourcesName).toBeNull();
        expect(named.past).toHaveLength(0);
      });

      it("keeps a typing run going", () => {
        const picked = run(
          initialStudioState(dashboard(), "en"),
          pick("orders"),
        );
        const typed = run(picked, title("S"), named("orders"), title("Sh"));
        expect(typed.past).toHaveLength(picked.past.length + 1);
        expect(scopeOf(typed)).toBe("All apps");
      });
    });

    it("a removal notice's Undo takes back exactly the removal after an unrelated edit", () => {
      // Review Focus 2: the removal's step is its own, and nothing after it
      // that changes no draft moves the revision its notice is bound to.
      const added = run(initialStudioState(dashboard(), "en"), {
        type: "addWidget",
        widget: {
          type: "text",
          title: null,
          text: "Hello",
          options: { size: "body", align: "start" },
        },
      });
      const textId = added.selectedWidgetId!;
      const edited = run(
        added,
        title("Downloads"),
        { type: "updateSettings", patch: { showHeader: false } },
        title("Downloads!", false),
      );
      const removed = run(edited, { type: "deleteWidget", widgetId: textId });
      expect(removed.revision).toBe(edited.revision + 1);
      // Effects and fields writing what the draft already holds.
      const after = run(removed, title("Downloads!", false), {
        type: "updateSettings",
        patch: { showHeader: false },
      });
      expect(after.revision).toBe(removed.revision);
      const undone = run(after, { type: "undo" });
      expect(undone.draft).toEqual(edited.draft);
      // The edits before it stay.
      expect(widgetOf(undone).title).toBe("Downloads!");
      expect(undone.draft.settings.showHeader).toBe(false);
    });
  });

  it("keeps the selection on undo when it still exists", () => {
    let state = run(initialStudioState(dashboard(), "en"), {
      type: "addSlide",
    });
    const added = state.selectedSlideId;
    state = run(state, { type: "undo" });
    expect(state.draft.slides).toHaveLength(1);
    expect(state.selectedSlideId).toBe(ID(2));
    state = run(state, { type: "redo" });
    expect(state.draft.slides.map((s) => s.id)).toContain(added);
  });

  it("adds widgets in the first free spot and selects them", () => {
    const state = run(initialStudioState(dashboard(), "en"), {
      type: "addWidget",
      widget: {
        type: "text",
        title: null,
        text: "Hello",
        options: { size: "body", align: "start" },
      },
    });
    const widgets = selectedSlide(state)!.widgets;
    expect(widgets[1]).toMatchObject({ type: "text", x: 4, y: 0, w: 4, h: 2 });
    expect(state.selectedWidgetId).toBe(widgets[1]!.id);
    expect(slideLayoutProblem(widgets)).toBeNull();
    expect(state.announcement?.text).toBe("Text added at column 5, row 1.");
  });

  it("edits and deletes a widget", () => {
    let state = run(initialStudioState(dashboard(), "en"), {
      type: "updateWidget",
      widgetId: ID(11),
      patch: { title: "Downloads" },
    });
    expect(selectedSlide(state)!.widgets[0]!.title).toBe("Downloads");
    state = run(
      state,
      { type: "selectWidget", widgetId: ID(11) },
      { type: "deleteWidget", widgetId: ID(11) },
    );
    expect(selectedSlide(state)!.widgets).toEqual([]);
    expect(state.selectedWidgetId).toBeNull();
    expect(state.announcement?.text).toBe("Downloads (metric) deleted.");
  });

  it("discards the draft back to the saved copy", () => {
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "addSlide" },
      { type: "rename", name: "Other" },
      { type: "discard" },
    );
    expect(isDirty(state)).toBe(false);
    expect(state.draft.slides).toHaveLength(1);
    expect(state.selectedSlideId).toBe(ID(2));
  });

  it("takes the saved dashboard as the new base, keeping the selection by position", () => {
    let state = run(initialStudioState(dashboard(), "en"), {
      type: "addSlide",
    });
    const saved = dashboard({
      version: 4,
      slides: [
        dashboard().slides[0]!,
        { ...dashboard().slides[0]!, id: ID(77), position: 1, widgets: [] },
      ],
    });
    state = run(state, { type: "saved", dashboard: saved });
    expect(state.version).toBe(4);
    expect(isDirty(state)).toBe(false);
    expect(state.selectedSlideId).toBe(ID(77));
    // Undo does not reach across a save (the server's ids, a re-based
    // primary format).
    expect(state.past).toEqual([]);
    expect(state.future).toEqual([]);
  });

  it("revision advances on edit, undo, redo, discard, reload and saved, also with a full history", () => {
    let state = initialStudioState(dashboard(), "en");
    expect(state.revision).toBe(0);
    const step = (action: StudioAction) => {
      const before = state.revision;
      state = run(state, action);
      return state.revision - before;
    };
    // Selection and announcements are no change of the draft or history.
    expect(step({ type: "selectSlide", slideId: ID(2) })).toBe(0);
    expect(step({ type: "announce", text: "Hello" })).toBe(0);
    // A full history (100 steps): the count is capped, the revision never.
    for (let n = 0; n < 120; n += 1)
      expect(
        step({ type: "setProject", projectId: n % 2 === 0 ? ID(5) : null }),
      ).toBe(1);
    expect(state.past).toHaveLength(100);
    expect(state.revision).toBe(120);
    expect(step({ type: "rename", name: "Another" })).toBe(1);
    expect(step({ type: "rename", name: "Another one" })).toBe(1);
    expect(state.past).toHaveLength(100);
    expect(step({ type: "undo" })).toBe(1);
    expect(step({ type: "redo" })).toBe(1);
    // Typing with one key undoes as one, but each keystroke is a change.
    expect(step({ type: "rename", name: "A" })).toBe(1);
    expect(step({ type: "discard" })).toBe(1);
    expect(step({ type: "rename", name: "B" })).toBe(1);
    expect(step({ type: "saved", dashboard: dashboard({ name: "B" }) })).toBe(
      1,
    );
    expect(step({ type: "reload", dashboard: dashboard({ version: 9 }) })).toBe(
      1,
    );
    // Nothing to undo: no change.
    expect(step({ type: "undo" })).toBe(0);
  });

  it("`saved` and `reload` both refresh the formats to check", () => {
    const warning = (format: "4x3" | "9x16"): FormatWarning => ({
      format,
      code: "label_cut",
      severity: "attention",
      widgetId: ID(11),
      pages: null,
      rows: null,
    });
    const withWarnings = (version: number, format: "4x3" | "9x16") =>
      dashboard({
        version,
        slides: [
          { ...dashboard().slides[0]!, formatWarnings: [warning(format)] },
        ],
      });
    const formats = (state: StudioState) =>
      [...state.saved.slideWarnings.values()].flatMap((warnings) =>
        warnings.map((entry) => entry.format),
      );
    let state = initialStudioState(withWarnings(3, "4x3"), "en");
    expect(formats(state)).toEqual(["4x3"]);
    expect(isDirty(state)).toBe(false);
    // A save's answer: the server's warnings of the version saved.
    state = run(
      state,
      { type: "rename", name: "Mine" },
      { type: "saved", dashboard: withWarnings(4, "9x16") },
    );
    expect(formats(state)).toEqual(["9x16"]);
    expect(isDirty(state)).toBe(false);
    // Load theirs: the warnings of their version.
    state = run(
      state,
      { type: "rename", name: "Mine again" },
      { type: "reload", dashboard: dashboard({ version: 5 }) },
    );
    expect(formats(state)).toEqual([]);
    expect([...state.saved.slideWarnings.keys()]).toEqual([ID(2)]);
    expect(isDirty(state)).toBe(false);
    // Discard goes back to the saved document, clean, warnings kept.
    state = run(state, { type: "rename", name: "Other" }, { type: "discard" });
    expect(isDirty(state)).toBe(false);
    expect(state.draft).not.toHaveProperty("slideWarnings");
  });

  it("reloads the server copy after a conflict", () => {
    const theirs = dashboard({ version: 5, name: "Theirs" });
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "rename", name: "Mine" },
      { type: "reload", dashboard: theirs },
    );
    expect(state.version).toBe(5);
    expect(state.draft.name).toBe("Theirs");
    expect(isDirty(state)).toBe(false);
  });
});

describe("requests", () => {
  it("builds a PUT body the contract accepts, with ids and the base version", () => {
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "addSlide" },
      {
        type: "addWidget",
        widget: {
          type: "clock",
          title: null,
          options: {
            showDate: true,
            hour12: false,
            timeZone: null,
            dateStyle: "short",
            showZone: false,
          },
        },
      },
      { type: "updateSettings", patch: { accentColor: "#ff8800" } },
    );
    const body = toReplaceRequest(state);
    expect(body.version).toBe(3);
    expect(body.slides?.[0]?.id).toBe(ID(2));
    // Read-only presentation fields are not sent back.
    expect(body.slides?.[0]?.widgets[0]).not.toHaveProperty("resourceName");
    expect(body.settings).toMatchObject({
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: "#ff8800",
    });
    expect(() => replaceDashboardRequestSchema.parse(body)).not.toThrow();
  });

  it("sends a custom theme without a built-in key", () => {
    const state = run(initialStudioState(dashboard(), "en"), {
      type: "updateSettings",
      patch: { themeBuiltin: null, themeId: ID(40) },
    });
    expect(toReplaceRequest(state).settings).toMatchObject({
      themeBuiltin: null,
      themeId: ID(40),
    });
  });

  it("copies the draft as a new dashboard without ids", () => {
    const state = initialStudioState(dashboard(), "en");
    const body = toCopyRequest(state.draft, copyName("Overview", "en"));
    expect(body.name).toBe("Overview (copy)");
    expect(body.slides?.[0]).not.toHaveProperty("id");
    expect(body.slides?.[0]?.widgets[0]).not.toHaveProperty("id");
    expect(() => createDashboardRequestSchema.parse(body)).not.toThrow();
    expect(copyName("x".repeat(100), "en")).toHaveLength(100);
  });
});

describe("validation", () => {
  it("flags problems at the dashboard, the slide and the widget", () => {
    const state = run(
      initialStudioState(dashboard(), "en"),
      { type: "rename", name: "  " },
      { type: "updateSlide", slideId: ID(2), patch: { durationSeconds: 2 } },
      {
        type: "addWidget",
        widget: {
          type: "text",
          title: null,
          text: " ",
          options: { size: "body", align: "start" },
        },
      },
      { type: "updateWidget", widgetId: ID(1000), patch: { x: 2 } },
    );
    const problems = documentProblems(state.draft, "en");
    expect(problems).toContainEqual({
      slideId: null,
      widgetId: null,
      message: "The dashboard needs a name.",
    });
    expect(problems).toContainEqual({
      slideId: ID(2),
      widgetId: null,
      message: "Sales: the duration must be between 5 and 3,600 seconds.",
    });
    expect(problems).toContainEqual({
      slideId: ID(2),
      widgetId: ID(1000),
      message: "Sales: A text widget needs some text.",
    });
    expect(
      problems.filter((p) => p.message.endsWith("overlaps another widget.")),
    ).toHaveLength(2);
  });

  it("has no problems for a valid dashboard", () => {
    expect(
      documentProblems(initialStudioState(dashboard(), "en").draft, "en"),
    ).toEqual([]);
  });
});

describe("placement and reordering helpers", () => {
  it("finds the first free spot, falling back to the minimum size", () => {
    expect(findFreePlacement([], "metric")).toEqual({ x: 0, y: 0, w: 4, h: 3 });
    // Only a 3 × 2 hole is left: the metric minimum fits, its default not.
    const full = [
      { x: 0, y: 0, w: 12, h: 6 },
      { x: 3, y: 6, w: 9, h: 2 },
    ];
    expect(findFreePlacement(full, "metric")).toEqual({
      x: 0,
      y: 6,
      w: 3,
      h: 2,
    });
    expect(findFreePlacement(full, "line")).toBeNull();
  });

  it("turns a drop gap into the target index", () => {
    expect(insertionIndex([10, 30, 50], 5)).toBe(0);
    expect(insertionIndex([10, 30, 50], 31)).toBe(2);
    expect(insertionIndex([10, 30, 50], 99)).toBe(3);
    expect(reorderTarget(0, 3)).toBe(2);
    expect(reorderTarget(2, 0)).toBe(0);
    expect(reorderTarget(1, 1)).toBe(1);
  });
});

describe("a slide's scope and logo (#707)", () => {
  const appFilter = {
    id: "app",
    name: "App",
    type: "string" as const,
    mode: "values" as const,
    mappings: [{ modelId: ID(70), dimensionId: "app" }],
    defaultValue: null,
  };
  const scoped = (resource: string) => ({
    app: { kind: "values" as const, values: [`${ID(9)}:${resource}`] },
  });
  const start = () =>
    run(
      initialStudioState(
        dashboard({
          settings: {
            ...dashboard().settings,
            dataFilters: [appFilter],
          },
        }),
        "en",
      ),
      {
        type: "updateSlide",
        slideId: ID(2),
        patch: { scope: scoped("123"), logoImageId: ID(60) },
      },
    );

  it("saves the slide's scope and logo", () => {
    const body = toReplaceRequest(start());
    expect(body.slides![0]).toMatchObject({
      scope: scoped("123"),
      logoImageId: ID(60),
    });
    expect(replaceDashboardRequestSchema.safeParse(body).success).toBe(true);
  });

  it("lets a metric widget follow the slide's app instead of excluding the filter", () => {
    expect(documentProblems(start().draft, "en")).toEqual([]);
    // Unscoped, the same widget must say why the filter does not apply.
    const unscoped = run(start(), {
      type: "updateSlide",
      slideId: ID(2),
      patch: { scope: {} },
    });
    expect(
      documentProblems(unscoped.draft, "en").map((problem) => problem.message),
    ).toEqual([expect.stringContaining("map the App filter to this model")]);
    // Its own other app conflicts with the slide's.
    const other = run(start(), {
      type: "updateWidget",
      widgetId: ID(11),
      patch: { dimensions: { resource: "456" } },
    });
    expect(
      documentProblems(other.draft, "en").map((problem) => problem.message),
    ).toEqual([expect.stringContaining("another app than the one")]);
  });

  it("lets a first App filter added in the draft scope a slide to a linked product (#777)", async () => {
    // The dashboard was opened without shared filters, so it came without
    // products. The editor adds the App filter and scopes the slide to a
    // linked product; the metric widget excludes nothing.
    const product = {
      app: { kind: "values" as const, values: ["product:p"] },
    };
    const opened = initialStudioState(dashboard(), "en");
    expect(draftProductKey(opened.draft.settings.dataFilters)).toBe("");
    const edited = run(
      opened,
      { type: "updateSettings", patch: { dataFilters: [appFilter] } },
      { type: "updateSlide", slideId: ID(2), patch: { scope: product } },
    );
    // The draft's filters map to a model now: its products are asked for,
    // by the models' ids, as the server resolves them on save.
    expect(draftProductKey(edited.draft.settings.dataFilters)).toBe(ID(70));
    const asked: string[][] = [];
    const apps = await loadDraftProductApps(
      "workspace",
      edited.draft.settings.dataFilters,
      async (_workspaceId, modelIds) => {
        asked.push(modelIds);
        return { productApps: { "product:p": [`${ID(9)}:123`] } };
      },
    );
    expect(asked).toEqual([[ID(70)]]);
    // With them the widget follows the product: nothing blocks the save,
    // and the scope is sent as chosen.
    expect(documentProblems(edited.draft, "en", apps)).toEqual([]);
    expect(toReplaceRequest(edited).slides![0]).toMatchObject({
      scope: product,
    });
    // Before (the opened dashboard's products, none): "not applicable".
    expect(
      documentProblems(edited.draft, "en", {}).map(
        (problem) => problem.message,
      ),
    ).toEqual([expect.stringContaining("map the App filter to this model")]);
    // While they load, or when loading failed, the server decides.
    expect(documentProblems(edited.draft, "en", null)).toEqual([]);
    const failed = await loadDraftProductApps(
      "workspace",
      edited.draft.settings.dataFilters,
      async () => {
        throw new Error("offline");
      },
    );
    expect(failed).toBeNull();
    // A product without an app of the widget's connection is refused, as
    // the server refuses it.
    expect(
      documentProblems(edited.draft, "en", {
        "product:p": [`${ID(8)}:com.example`],
      }),
    ).toHaveLength(1);
    // Unknown products never excuse a slide scoped to an app or unscoped.
    const unscoped = run(edited, {
      type: "updateSlide",
      slideId: ID(2),
      patch: { scope: {} },
    });
    expect(documentProblems(unscoped.draft, "en", null)).toHaveLength(1);
    // Without mapped filters nothing is asked.
    expect(
      await loadDraftProductApps("workspace", [], async () => {
        throw new Error("not asked");
      }),
    ).toEqual({});
  });

  it("drops a slide's scope of a removed or changed filter", () => {
    const removed = run(start(), {
      type: "updateSettings",
      patch: { dataFilters: [] },
    });
    expect(removed.draft.slides[0]!.scope).toEqual({});
    const renamed = run(start(), {
      type: "updateSettings",
      patch: { dataFilters: [{ ...appFilter, name: "Product" }] },
    });
    expect(renamed.draft.slides[0]!.scope).toEqual(scoped("123"));
    const ranged = run(start(), {
      type: "updateSettings",
      patch: {
        dataFilters: [{ ...appFilter, mode: "range" as const }],
      },
    });
    expect(ranged.draft.slides[0]!.scope).toEqual({});
  });
});

describe("a table-bound widget's shared filters (#947)", () => {
  const tableWidget: DashboardWidget = {
    type: "measure",
    id: ID(80),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: "Orders",
    binding: {
      table: { ref: ID(81) },
      values: [{ op: "count" }],
      groupBy: [],
      exclusions: [],
    },
    options: { view: "value", limit: 20 },
  };
  const country = (mappings: { table: string; fieldId: string }[]) => ({
    id: "country",
    name: "Country",
    type: "string" as const,
    mode: "values" as const,
    mappings,
    defaultValue: null,
  });
  const problems = (mappings: { table: string; fieldId: string }[]) =>
    documentProblems(
      dashboard({
        settings: { ...dashboard().settings, dataFilters: [country(mappings)] },
        slides: [{ ...dashboard().slides[0]!, widgets: [tableWidget] }],
      }),
      "en",
    ).map((problem) => problem.message);

  it("choosing a table with proposed mappings is one undo step", () => {
    // #1016: the widget's new table and the mappings proposed for it are
    // one edit, so one Undo takes both back.
    const before = dashboard({
      settings: { ...dashboard().settings, dataFilters: [country([])] },
      slides: [{ ...dashboard().slides[0]!, widgets: [tableWidget] }],
    });
    const proposed = [country([{ table: ID(82), fieldId: "country" }])];
    const start = initialStudioState(before, "en");
    const chosen = run(start, {
      type: "updateWidget",
      widgetId: tableWidget.id,
      patch: {
        binding: { ...tableWidget.binding, table: { ref: ID(82) } },
      },
      dataFilters: proposed,
    });
    expect(chosen.draft.settings.dataFilters).toEqual(proposed);
    expect(chosen.past).toHaveLength(1);
    const undone = run(chosen, { type: "undo" });
    expect(undone.draft).toEqual(start.draft);
    expect(undone.past).toHaveLength(0);
  });

  it("asks for a field of its table, not a model dimension", () => {
    expect(problems([])).toEqual([
      "Sales: Orders (measure): map the Country filter to a field of this table, or explain why it does not apply.",
    ]);
    // Mapped by the table's ref, in any case of its UUID.
    expect(
      problems([{ table: ID(81).toUpperCase(), fieldId: "country" }]),
    ).toEqual([]);
  });
});

describe("a rows widget's shared filters (#948 review)", () => {
  const rowsWidget = (source: object): DashboardWidget => ({
    type: "rows",
    id: ID(82),
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    title: "People",
    binding: {
      source: source as { modelId: string },
      columns: [{ id: "country" }],
      sort: { columnId: "country", direction: "asc" },
      limit: 10,
      exclusions: [],
    },
    options: {},
  });
  const country = (mappings: object[]) => ({
    id: "country",
    name: "Country",
    type: "string" as const,
    mode: "values" as const,
    mappings: mappings as { table: string; fieldId: string }[],
    defaultValue: null,
  });
  const problems = (widget: DashboardWidget, mappings: object[]) =>
    documentProblems(
      dashboard({
        settings: { ...dashboard().settings, dataFilters: [country(mappings)] },
        slides: [{ ...dashboard().slides[0]!, widgets: [widget] }],
      }),
      "en",
    ).map((problem) => problem.message);

  it("follows a filter mapped to its source's table or model", () => {
    const onTable = rowsWidget({ table: { ref: ID(81) } });
    expect(problems(onTable, [{ table: ID(81), fieldId: "country" }])).toEqual(
      [],
    );
    expect(
      problems(rowsWidget({ modelId: ID(83) }), [
        { modelId: ID(83), dimensionId: "country" },
      ]),
    ).toEqual([]);
    // Unmapped: a field of its table, or an exclusion.
    expect(problems(onTable, [])).toHaveLength(1);
    const excluded = rowsWidget({ table: { ref: ID(81) } });
    if (excluded.type === "rows")
      excluded.binding.exclusions = [
        { filterId: "country", reason: "All countries" },
      ];
    expect(problems(excluded, [])).toEqual([]);
  });

  it("drops the exclusion of a deleted filter", () => {
    const widget = rowsWidget({ table: { ref: ID(81) } });
    if (widget.type === "rows")
      widget.binding.exclusions = [
        { filterId: "country", reason: "All countries" },
      ];
    const state = run(
      initialStudioState(
        dashboard({
          settings: { ...dashboard().settings, dataFilters: [country([])] },
          slides: [{ ...dashboard().slides[0]!, widgets: [widget] }],
        }),
        "en",
      ),
      { type: "updateSettings", patch: { dataFilters: [] } },
    );
    const kept = state.draft.slides[0]!.widgets[0]!;
    expect(kept.type === "rows" && kept.binding.exclusions).toEqual([]);
    // Nothing left to flag: the save goes through.
    expect(documentProblems(state.draft, "en")).toEqual([]);
  });
});

describe("rows widgets in the Studio (review of #1021)", () => {
  const TABLE = ID(81);
  const rows = (version?: number): DashboardWidget => ({
    type: "rows",
    id: ID(82),
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    title: null,
    binding: {
      source: {
        table: { ref: TABLE, ...(version === undefined ? {} : { version }) },
      },
      columns: [{ id: "name" }],
      sort: { columnId: "name", direction: "asc" },
      limit: 4,
      exclusions: [],
    },
    options: {},
  });

  it("lists a rows widget's table, and its pinned version, as bound", () => {
    const slides = [{ widgets: [rows(3)] }];
    expect([...boundTableRefs(slides)]).toEqual([TABLE]);
    expect(pinnedTableVersions(slides)).toEqual({ [TABLE]: 3 });
    expect(widgetTableRef(rows())).toEqual({ ref: TABLE });
  });

  it("keeps a filter draft per widget and type", () => {
    const widget = rows();
    const key = formulaDraftKey(widget);
    const drafts = { [key]: "{}" };
    expect(pendingFormulaDrafts(drafts, [{ widgets: [widget] }])).toEqual([
      key,
    ]);
    // Another type of the same widget: the draft is not its editor's.
    expect(
      pendingFormulaDrafts(drafts, [
        { widgets: [{ ...widget, type: "text" }] },
      ]),
    ).toEqual([]);
  });

  it("adds a type change's proposed mappings to the filters as they are, in the same step", () => {
    const filter = (id: string, mappings: object[] = []) => ({
      id,
      name: id,
      type: "string" as const,
      mode: "values" as const,
      mappings: mappings as { table: string; fieldId: string }[],
      defaultValue: null,
    });
    // The filters now: "region" was added after the change was proposed.
    const state = initialStudioState(
      dashboard({
        settings: {
          ...dashboard().settings,
          dataFilters: [filter("team"), filter("region")],
        },
      }),
      "en",
    );
    const { id: _id, x: _x, y: _y, w: _w, h: _h, ...made } = rows();
    const changed = run(state, {
      type: "changeWidgetType",
      widgetId: metric.id,
      widget: made as never,
      addMappings: [
        { filterId: "team", mapping: { table: TABLE, fieldId: "team" } },
      ],
    });
    expect(changed.draft.settings.dataFilters).toEqual([
      filter("team", [{ table: TABLE, fieldId: "team" }]),
      filter("region"),
    ]);
    expect(changed.draft.slides[0]!.widgets[0]!.type).toBe("rows");
    // One step: undo takes both back.
    const undone = run(changed, { type: "undo" });
    expect(undone.draft.settings.dataFilters).toEqual([
      filter("team"),
      filter("region"),
    ]);
    expect(undone.draft.slides[0]!.widgets[0]!.type).toBe("metric");
  });

  // Follow-ups of #1021 (#1022).
  const team = (mappings: object[] = []) => ({
    id: "team",
    name: "Team",
    type: "string" as const,
    mode: "values" as const,
    mappings: mappings as { table: string; fieldId: string }[],
    defaultValue: null,
  });
  const withTeam = (widgets: DashboardWidget[] = [metric]) =>
    initialStudioState(
      dashboard({
        settings: { ...dashboard().settings, dataFilters: [team()] },
        slides: [{ ...dashboard().slides[0]!, widgets }],
      }),
      "en",
    );
  const proposed = [
    { filterId: "team", mapping: { table: TABLE, fieldId: "team" } },
  ];
  const { id: _id, x: _x, y: _y, w: _w, h: _h, ...newRows } = rows();

  it("adds a new widget's proposed mappings with it, in the same step", () => {
    const added = run(withTeam(), {
      type: "addWidget",
      widget: newRows as never,
      addMappings: proposed,
    });
    expect(added.draft.slides[0]!.widgets).toHaveLength(2);
    expect(added.draft.settings.dataFilters).toEqual([
      team([{ table: TABLE, fieldId: "team" }]),
    ]);
    const undone = run(added, { type: "undo" });
    expect(undone.draft.settings.dataFilters).toEqual([team()]);
    expect(undone.draft.slides[0]!.widgets).toHaveLength(1);
    // Dropped at a free spot: the same.
    const dropped = run(withTeam(), {
      type: "addWidgetAt",
      widget: newRows as never,
      placement: { x: 4, y: 0, w: 6, h: 4 },
      addMappings: proposed,
    });
    expect(dropped.draft.settings.dataFilters).toEqual([
      team([{ table: TABLE, fieldId: "team" }]),
    ]);
  });

  it("adds no proposed mappings when the new widget is refused", () => {
    // The spot it was dropped on is taken by now.
    const taken = run(withTeam(), {
      type: "addWidgetAt",
      widget: newRows as never,
      placement: { x: 0, y: 0, w: 6, h: 4 },
      addMappings: proposed,
    });
    expect(taken.draft.slides[0]!.widgets).toHaveLength(1);
    expect(taken.draft.settings.dataFilters).toEqual([team()]);
    // The slide is full by now.
    const full = run(withTeam([{ ...metric, w: 12, h: 8 }]), {
      type: "addWidget",
      widget: newRows as never,
      addMappings: proposed,
    });
    expect(full.draft.slides[0]!.widgets).toHaveLength(1);
    expect(full.draft.settings.dataFilters).toEqual([team()]);
  });

  it("adds fields confirmed after a refused save to the binding as it is now", () => {
    const state = initialStudioState(
      dashboard({
        slides: [
          {
            ...dashboard().slides[0]!,
            widgets: [
              {
                ...rows(),
                binding: {
                  ...(rows() as Extract<DashboardWidget, { type: "rows" }>)
                    .binding,
                  columns: [{ id: "name" }, { id: "email" }],
                  personalFields: ["name"],
                },
              } as DashboardWidget,
            ],
          },
        ],
      }),
      "en",
    );
    const refused = {
      source: { table: { ref: TABLE } },
      columns: ["name", "email"],
    };
    const confirmed = run(state, {
      type: "confirmPersonalFields",
      widgetId: ID(82),
      fields: ["email"],
      refused,
    });
    expect(confirmed.draft.slides[0]!.widgets[0]).toMatchObject({
      binding: {
        columns: [{ id: "name" }, { id: "email" }],
        personalFields: ["name", "email"],
      },
    });
    // Not a rows widget (any more): nothing changes.
    const other = run(withTeam(), {
      type: "confirmPersonalFields",
      widgetId: metric.id,
      fields: ["email"],
      refused,
    });
    expect(other.draft.slides[0]!.widgets[0]).toEqual(metric);
    expect(other.past).toEqual([]);
  });

  it("drops a confirmation once the widget shows another source or columns", () => {
    const OTHER = ID(84);
    const onTable = (ref: string, columns: string[]) =>
      ({
        ...rows(),
        binding: {
          ...(rows() as Extract<DashboardWidget, { type: "rows" }>).binding,
          source: { table: { ref } },
          columns: columns.map((id) => ({ id })),
        },
      }) as DashboardWidget;
    // The widget was on another table; the save sent it on TABLE with the
    // email, and was refused for TABLE's email.
    const before = initialStudioState(
      dashboard({
        slides: [
          {
            ...dashboard().slides[0]!,
            widgets: [onTable(OTHER, ["name", "email"])],
          },
        ],
      }),
      "en",
    );
    const sent = run(before, {
      type: "updateWidget",
      widgetId: ID(82),
      patch: {
        binding: (
          onTable(TABLE, ["name", "email"]) as never as {
            binding: never;
          }
        ).binding,
      },
    });
    const refused = {
      source: { table: { ref: TABLE } },
      columns: ["name", "email"],
    };
    // Undo during the request: back on the other table.
    const undone = run(sent, { type: "undo" });
    const confirmed = run(undone, {
      type: "confirmPersonalFields",
      widgetId: ID(82),
      fields: ["email"],
      refused,
    });
    expect(confirmed.draft).toBe(undone.draft);
    expect(confirmed.draft.slides[0]!.widgets[0]).not.toHaveProperty(
      "binding.personalFields",
    );
    // Another version of the same table, or other columns: the same.
    for (const binding of [
      { source: { table: { ref: TABLE, version: 2 } } },
      { columns: [{ id: "email" }] },
    ]) {
      const moved = run(sent, {
        type: "updateWidget",
        widgetId: ID(82),
        patch: {
          binding: {
            ...(
              sent.draft.slides[0]!.widgets[0] as never as {
                binding: object;
              }
            ).binding,
            ...binding,
          } as never,
        },
      });
      expect(
        run(moved, {
          type: "confirmPersonalFields",
          widgetId: ID(82),
          fields: ["email"],
          refused,
        }).draft,
      ).toBe(moved.draft);
    }
  });

  it("ignores edits and undo while a save runs, then follows the server's copy", () => {
    // A new rows widget and a rename; the save starts.
    const added = run(
      withTeam(),
      { type: "addWidget", widget: newRows as never },
      { type: "rename", name: "Teams" },
    );
    const temp = added.draft.slides[0]!.widgets[1]!.id;
    const saving = run(added, { type: "freeze", frozen: true });
    // During the PUT: an undo and a late edit change nothing.
    const during = run(
      saving,
      { type: "undo" },
      {
        type: "updateWidget",
        widgetId: temp,
        patch: { title: "Late" },
      },
      { type: "rename", name: "Other" },
    );
    expect(during.draft).toBe(saving.draft);
    expect(during.past).toBe(saving.past);
    // The server gave the widget its id and recorded its field types.
    const stored = {
      ...(rows() as Extract<DashboardWidget, { type: "rows" }>),
      ...saving.draft.slides[0]!.widgets[1]!,
      id: ID(500),
      binding: {
        ...(
          saving.draft.slides[0]!.widgets[1] as Extract<
            DashboardWidget,
            { type: "rows" }
          >
        ).binding,
        fieldTypes: { name: "string" as const },
      },
    } as DashboardWidget;
    const response = dashboard({
      name: "Teams",
      version: 4,
      settings: saving.draft.settings,
      slides: [{ ...dashboard().slides[0]!, widgets: [metric, stored] }],
    });
    const saved = run(
      during,
      { type: "saved", dashboard: response },
      { type: "freeze", frozen: false },
    );
    expect(saved.version).toBe(4);
    expect(saved.draft).toEqual(savedDocument(saved.saved));
    expect(isDirty(saved)).toBe(false);
    expect(saved.draft.slides[0]!.widgets[1]).toMatchObject({
      id: ID(500),
      binding: { fieldTypes: { name: "string" } },
    });
    expect(saved.selectedWidgetId).toBe(ID(500));
    // Then edits go on.
    expect(run(saved, { type: "rename", name: "Other" }).draft.name).toBe(
      "Other",
    );
  });

  it("keeps the draft as sent while a save makes another format primary", () => {
    const state = run(withTeam(), { type: "rename", name: "Sales board" });
    const frozen = run(state, { type: "freeze", frozen: true });
    // Edits, undo and redo wait; selection does not.
    const tried = run(
      frozen,
      { type: "rename", name: "Other" },
      { type: "undo" },
      { type: "deleteWidget", widgetId: metric.id },
      { type: "selectWidget", widgetId: metric.id },
    );
    expect(tried.draft).toBe(frozen.draft);
    expect(tried.selectedWidgetId).toBe(metric.id);
    // The re-based copy replaces the draft; then edits go on.
    const saved = run(
      tried,
      {
        type: "saved",
        dashboard: dashboard({ name: "Sales board", primaryFormat: "4x3" }),
      },
      { type: "freeze", frozen: false },
    );
    expect(saved.draft.primaryFormat).toBe("4x3");
    expect(isDirty(saved)).toBe(false);
    expect(run(saved, { type: "rename", name: "Other" }).draft.name).toBe(
      "Other",
    );
  });
});
