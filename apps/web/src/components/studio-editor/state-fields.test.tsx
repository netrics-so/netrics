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

import { StateFields } from "./state-fields";
import { byLabel, setValue } from "./test-hook";

// A service status widget's fields (#875; web UI redesign, stage 5, Task
// 3): what of them is logic, pinned before the state editor is rebuilt:
// the optional fields, swapping name and state, and the one item typed.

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
  <StateFields
    widget={entry}
    models={models}
    filters={[]}
    dispatch={(action) => actions.push(action)}
    workspaceId="workspace"
  />
);
async function mount(entry: StateWidget) {
  actions.length = 0;
  view = await mountI18n(ui(entry));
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
    await mount(widget());
    await setValue(byLabel<HTMLSelectElement>("Changed"), "changed");
    expect(bindingOf(actions.at(-1))).toMatchObject({
      nameDimensionId: "service",
      changedAtDimensionId: "changed",
    });
    await view!.unmount();
    await mount(widget({ changedAtDimensionId: "changed" }));
    await setValue(byLabel<HTMLSelectElement>("Changed"), "");
    const cleared = bindingOf(actions.at(-1));
    expect("changedAtDimensionId" in cleared).toBe(false);
    expect(cleared.stateDimensionId).toBe("state");
  });

  it("commits the one item as typed, on Enter or leaving the field, once", async () => {
    await mount(widget({}, { layout: "single", item: null }));
    const item = byLabel("Item");
    await setValue(item, " Billing API ");
    expect(actions).toEqual([]);
    await act(async () => {
      item.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(actions.at(-1)).toMatchObject({
      type: "updateWidgetOptions",
      patch: { item: " Billing API " },
    });
  });

  it("an empty item is the summary; an unchanged one sends nothing", async () => {
    await mount(widget({}, { layout: "single", item: "Billing" }));
    const item = byLabel("Item");
    await act(async () => {
      item.focus();
      item.blur();
    });
    expect(actions).toEqual([]);
    await setValue(item, "   ");
    await act(async () => {
      item.focus();
      item.blur();
    });
    expect(actions.at(-1)).toMatchObject({ patch: { item: null } });
  });
});
