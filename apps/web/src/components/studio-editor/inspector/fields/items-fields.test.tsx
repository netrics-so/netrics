// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { newWidget } from "@/lib/studio-new-widget";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { choose } from "@/test/interact";

import { optionsUpdater } from "../families/context";
import {
  settle,
  testDashboard,
  type as typeInto,
  mountDraft,
} from "../test-studio";
import { ItemsDataFields, ItemsStyleFields } from "./items-fields";

// The latest-items widget's fields and its defaults (#810).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const photos: PublishedModelCatalog["models"][number] = {
  modelId: ID(1),
  modelName: "Photos",
  measures: [],
  dimensions: [
    { id: "photo", name: "Photo", type: "string", role: "image" },
    { id: "taken", name: "Taken", type: "timestamp" },
    { id: "caption", name: "Caption", type: "string" },
    { id: "team", name: "Team", type: "string" },
  ],
};
const sales: PublishedModelCatalog["models"][number] = {
  modelId: ID(2),
  modelName: "Sales",
  measures: [{ id: "revenue", name: "Revenue" }],
  dimensions: [
    { id: "day", name: "Day", type: "date" },
    { id: "app", name: "App", type: "string" },
  ],
};

const widget = (
  options: Partial<Extract<DashboardWidget, { type: "items" }>["options"]> = {},
): Extract<DashboardWidget, { type: "items" }> => ({
  type: "items",
  id: ID(3),
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: null,
  binding: {
    modelId: photos.modelId,
    imageDimensionId: "photo",
    titleDimensionId: "caption",
    timeDimensionId: "taken",
    exclusions: [],
  },
  options: {
    layout: "grid",
    count: 6,
    rotateSeconds: 8,
    imageFit: "cover",
    showTime: true,
    ...options,
  },
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  document.body.innerHTML = "";
});

async function mount(
  options: Parameters<typeof widget>[0] = {},
  locale: "en" | "de" = "en",
) {
  const entry = widget(options);
  view = await mountI18n(
    <>
      <ItemsDataFields
        widget={entry}
        models={[sales, photos]}
        filters={[]}
        dispatch={() => {}}
        workspaceId="workspace"
      />
      <ItemsStyleFields
        widget={entry}
        slideId={null}
        updateOptions={() => {}}
      />
    </>,
    locale,
  );
}

/** The options a Select or Combobox offers (opens it, reads, closes it). */
async function offered(control: HTMLElement): Promise<string[]> {
  await act(async () => control.click());
  await settle();
  const names = allByRole("option").map(
    (option) => option.textContent?.trim() ?? "",
  );
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle(400);
  return names;
}

describe("latest items fields (#810)", () => {
  it("offers only models with an image dimension", async () => {
    await mount();
    const models = await offered(byRole("combobox", "Model"));
    expect(models).toContain("Photos");
    expect(models).not.toContain("Sales");
    // Only image fields as the image, only dates and times as the time.
    expect(await offered(byRole("combobox", "Image"))).toEqual(["Photo"]);
    expect(await offered(byRole("combobox", "Time"))).toEqual(["Taken"]);
    expect(byRole("combobox", "Subtitle").textContent).toContain("None");
  });

  it("creates a widget with image, time and title picked from the model", () => {
    const made = newWidget("items", {
      models: [sales, photos],
      metrics: [],
      imageIds: [],
      locale: "en",
    });
    expect(made).toEqual({
      widget: {
        type: "items",
        title: null,
        binding: {
          modelId: photos.modelId,
          imageDimensionId: "photo",
          titleDimensionId: "caption",
          timeDimensionId: "taken",
          exclusions: [],
        },
        options: {
          layout: "grid",
          count: 6,
          rotateSeconds: 8,
          imageFit: "cover",
          showTime: true,
        },
      },
    });
  });

  it("explains why items cannot be added without an image model", () => {
    const input = { models: [sales], metrics: [], imageIds: [] };
    expect(newWidget("items", { ...input, locale: "en" })).toEqual({
      reason:
        "Publish a model with an image field first, for example from a custom API.",
    });
    expect(newWidget("items", { ...input, locale: "de" })).toEqual({
      reason:
        "Veröffentliche zuerst ein Modell mit einem Bildfeld, zum Beispiel aus einer eigenen API.",
    });
  });

  it("a model list that failed is said by the picker, with its named retry", async () => {
    let retried = 0;
    view = await mountI18n(
      <ItemsDataFields
        widget={widget()}
        models={[]}
        modelList={{ status: "failed", retry: () => (retried += 1) }}
        filters={[]}
        dispatch={() => {}}
        workspaceId="workspace"
      />,
    );
    const model = byRole("combobox", "Model");
    expect(accessibleDescription(model)).toContain(
      "Published models could not be loaded.",
    );
    // The bound model is not called missing, and the picker opens on the
    // failure and its retry (no empty list that looks loaded).
    expect(model.textContent).toContain("Not loaded");
    await click(model);
    await click(byRole("button", "Try again: published models"));
    expect(retried).toBe(1);
  });

  it("hides seconds per item for a grid", async () => {
    await mount();
    expect(queryByRole("spinbutton", "Seconds per item")).toBeNull();
    await view!.unmount();
    await mount({ layout: "rotate" });
    expect(queryByRole("spinbutton", "Seconds per item")).not.toBeNull();
  });

  it("says each number's range on its field, so a held one has a reason", async () => {
    await mount({ layout: "rotate" });
    expect(accessibleDescription(byRole("spinbutton", "Newest items"))).toBe(
      "1 to 50.",
    );
    expect(
      accessibleDescription(byRole("spinbutton", "Seconds per item")),
    ).toBe("3 to 60 seconds.");
    await view!.unmount();
    await mount({ layout: "rotate" }, "de");
    expect(
      accessibleDescription(byRole("spinbutton", "Sekunden pro Eintrag")),
    ).toBe("3 bis 60 Sekunden.");
  });

  it("speaks German", async () => {
    await mount({ layout: "rotate" }, "de");
    for (const text of [
      "Neueste Einträge",
      "Modell",
      "Untertitel",
      "Nacheinander",
      "Sekunden pro Eintrag",
      "Zeit anzeigen",
      "Einpassen",
    ])
      expect(hasText(text), text).toBe(true);
  });
});

describe("one Undo per action in the items editor (#1466)", () => {
  const pets: PublishedModelCatalog["models"][number] = {
    ...photos,
    modelId: ID(4),
    modelName: "Pets",
  };
  /** The Data and Style fields over the real reducer. */
  async function editor() {
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [widget()] }]),
      (state, dispatch) => {
        const entry = state.draft.slides[0]!.widgets[0] as ReturnType<
          typeof widget
        >;
        return (
          <>
            <ItemsDataFields
              widget={entry}
              models={[sales, photos, pets]}
              filters={[]}
              dispatch={dispatch}
              workspaceId="workspace"
            />
            <ItemsStyleFields
              widget={entry}
              slideId={null}
              updateOptions={optionsUpdater<"items">(dispatch, entry.id)}
            />
          </>
        );
      },
    );
    view = draft;
    return draft;
  }

  it("a dimension, the layout, the count, the image fit, Show time and the source need six Undos", async () => {
    const draft = await editor();
    await choose(byRole("combobox", "Subtitle"), "Team");
    await click(byRole("radio", "One at a time"));
    await typeInto(byRole("spinbutton", "Newest items"), "3");
    await click(byRole("radio", "Fit"));
    await click(byRole("switch", "Show the time"));
    await choose(byRole("combobox", "Model"), /Pets/);
    expect(draft.steps()).toBe(6);
  });

  it("typing the count joins one step", async () => {
    const draft = await editor();
    const count = byRole("spinbutton", "Newest items");
    await act(async () => count.focus());
    await typeInto(count, "1");
    await typeInto(count, "12");
    expect(draft.steps()).toBe(1);
  });
});
