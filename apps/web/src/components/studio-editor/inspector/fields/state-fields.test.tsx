// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioAction } from "@/lib/studio-document";
import { newWidget } from "@/lib/studio-new-widget";
import { typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { optionsUpdater } from "../families/context";
import {
  ID,
  click,
  settle,
  testDashboard,
  type as typeAt,
  mountDraft,
} from "../test-studio";
import { StateDataFields, StateStyleFields } from "./state-fields";

// A service status widget's fields (#875): the optional fields, swapping name
// and state, the one item
// taken as typed, and the list's length only for a list.

const MODEL = "00000000-0000-4000-8000-000000000082";
const models: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Services",
    measures: [],
    dimensions: [
      { id: "service", name: "Service", type: "string", personal: false },
      { id: "state", name: "State", type: "string" },
      { id: "changed", name: "Changed", type: "timestamp" },
      { id: "rolled", name: "Rolled back", type: "boolean" },
    ],
  },
];
type StateWidget = Extract<DashboardWidget, { type: "state" }>;
const made = newWidget("state", {
  models,
  metrics: [],
  imageIds: [],
  locale: "en",
});
const widget = (
  patch: Partial<StateWidget["binding"]> = {},
  options: Partial<StateWidget["options"]> = {},
): StateWidget => {
  if (!("widget" in made)) throw new Error("no state widget");
  const base = made.widget as Omit<StateWidget, "id" | "x" | "y" | "w" | "h">;
  return {
    ...base,
    id: "00000000-0000-4000-8000-000000000021",
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    binding: { ...base.binding, ...patch },
    options: { ...base.options, ...options },
  } as StateWidget;
};

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});
const actions: StudioAction[] = [];
const ui = (entry: StateWidget) => (
  <>
    <StateDataFields
      widget={entry}
      models={models}
      filters={[]}
      dispatch={(action) => actions.push(action)}
      updateOptions={optionsUpdater<"state">(
        (action) => actions.push(action),
        entry.id,
      )}
      workspaceId="workspace"
    />
    <StateStyleFields
      widget={entry}
      slideId={null}
      updateOptions={optionsUpdater<"state">(
        (action) => actions.push(action),
        entry.id,
      )}
    />
  </>
);
async function mount(entry: StateWidget) {
  actions.length = 0;
  view = await mountI18n(ui(entry));
}
/** Opens a Select or Combobox (a plain click, as a key would). */
async function press(control: HTMLElement) {
  await act(async () => control.click());
  await settle();
}
const bindingOf = (action: StudioAction | undefined) =>
  (action as { patch: { binding: StateWidget["binding"] } }).patch.binding;

describe("service status fields", () => {
  it("binds the name and the state, and starts on the model's fields", () => {
    expect(widget().binding).toMatchObject({
      modelId: MODEL,
      nameDimensionId: "service",
      stateDimensionId: "state",
    });
  });

  it("sets and clears an optional field, keeping the rest of the binding", async () => {
    // Not chosen yet (the model's own would be the default).
    await mount(widget({ changedAtDimensionId: undefined }));
    await press(byRole("combobox", "Changed"));
    await click(byRole("option", "Changed"));
    expect(bindingOf(actions.at(-1))).toMatchObject({
      nameDimensionId: "service",
      changedAtDimensionId: "changed",
    });
    await view!.unmount();
    await mount(widget({ changedAtDimensionId: "changed" }));
    await press(byRole("combobox", "Changed"));
    await click(byRole("option", "None"));
    const cleared = bindingOf(actions.at(-1));
    expect("changedAtDimensionId" in cleared).toBe(false);
    expect(cleared.stateDimensionId).toBe("state");
  });

  it("takes the one item exactly as typed (#900)", async () => {
    await mount(widget({}, { layout: "single", item: null }));
    expect(byRole("combobox", "Item").textContent).toContain("All (a summary)");
    await press(byRole("combobox", "Item"));
    await typeInto(
      byRole("combobox", "Search or type an item"),
      " Billing API ",
    );
    await settle();
    expect(actions).toEqual([]);
    await click(byRole("option", /^Use “ Billing API ”$/));
    expect(actions.at(-1)).toMatchObject({
      type: "updateWidgetOptions",
      patch: { item: " Billing API " },
    });
  });

  it("the summary is no item; choosing what is chosen sends nothing", async () => {
    await mount(widget({}, { layout: "single", item: "Billing" }));
    expect(byRole("combobox", "Item").textContent).toContain("Billing");
    await press(byRole("combobox", "Item"));
    await click(byRole("option", "All (a summary)"));
    expect(actions.at(-1)).toMatchObject({ patch: { item: null } });
    await view!.unmount();
    await mount(widget({}, { layout: "single", item: null }));
    await press(byRole("combobox", "Item"));
    await click(byRole("option", "All (a summary)"));
    expect(actions).toEqual([]);
  });

  it("offers the item for one item and the length for a list", async () => {
    await mount(widget({}, { layout: "list" }));
    expect(queryByRole("combobox", "Item")).toBeNull();
    expect(queryByRole("spinbutton", "At most")).not.toBeNull();
    // Shown as a list: its order is Single, then List.
    expect(
      allByRole("radio", undefined).map((radio) => radio.textContent),
    ).toEqual(["One item", "As a list"]);
    await view!.unmount();
    await mount(widget({}, { layout: "single", item: null }));
    expect(queryByRole("combobox", "Item")).not.toBeNull();
    expect(queryByRole("spinbutton", "At most")).toBeNull();
  });

  it("says the list's range, and where the item and the change time are chosen", async () => {
    await mount(widget({}, { layout: "list" }));
    // The range without the label's words again ("At most" / "At most 20.").
    expect(accessibleDescription(byRole("spinbutton", "At most"))).toBe(
      "1 to 20.",
    );
    await view!.unmount();
    await mount(
      widget({ changedAtDimensionId: undefined }, { layout: "single" }),
    );
    expect(hasText("Choose the item on the Data tab.")).toBe(true);
    expect(
      hasText(
        "To show when it changed, choose its “Changed” field on the Data tab.",
      ),
    ).toBe(true);
    await view!.unmount();
    await mount(
      widget({ changedAtDimensionId: "changed" }, { layout: "list" }),
    );
    expect(hasText("Choose the item on the Data tab.")).toBe(false);
    expect(queryByRole("switch", "Show when it changed")).not.toBeNull();
  });
});

describe("one Undo per action in the state editor (#1466)", () => {
  const start = widget({ changedAtDimensionId: undefined }, { layout: "list" });
  /** The Data and Style fields over the real reducer. */
  async function editor() {
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [start] }]),
      (state, dispatch) => {
        const entry = state.draft.slides[0]!.widgets[0] as StateWidget;
        const options = optionsUpdater<"state">(dispatch, entry.id);
        return (
          <>
            <StateDataFields
              widget={entry}
              models={models}
              filters={[]}
              dispatch={dispatch}
              updateOptions={options}
              workspaceId="workspace"
            />
            <StateStyleFields
              widget={entry}
              slideId={null}
              updateOptions={options}
            />
          </>
        );
      },
    );
    view = draft;
    return draft;
  }

  it("two dimensions, the limit, Show when it changed and the layout need five Undos", async () => {
    const draft = await editor();
    await press(byRole("combobox", "Changed"));
    await click(byRole("option", "Changed"));
    await press(byRole("combobox", "Rolled back"));
    await click(byRole("option", "None"));
    await typeAt(byRole("spinbutton", "At most"), "4");
    await click(byRole("switch", "Show when it changed"));
    await click(byRole("radio", "One item"));
    expect(draft.steps()).toBe(5);
  });

  it("typing the limit joins one step", async () => {
    const draft = await editor();
    const limit = byRole("spinbutton", "At most");
    await act(async () => limit.focus());
    await typeAt(limit, "1");
    await typeAt(limit, "12");
    expect(draft.steps()).toBe(1);
  });
});
