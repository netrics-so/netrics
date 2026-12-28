// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type {
  CompareMeasurePreview,
  CompareMeasureResponse,
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";
import { COMPARE_MEASURE_REFUSALS } from "@netrics/domain";

import {
  boundErrorKey,
  boundMeasureOf,
  compareMeasureRequestOf,
  compareMeasureSource,
  compareRefusalOf,
  defaultMeasureName,
  forgetSavedMeasure,
  readSavedMeasure,
  savedMeasureOf,
  unpinnedSides,
  writeSavedMeasure,
  type CompareWidget,
} from "@/lib/compare-measure";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, optionsOf } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";

import {
  CompareMeasureBoundView,
  CompareMeasureSaveView,
  type CompareMeasureSaveViewProps,
} from "./compare-measure";
import { CompareDataFields, CompareSaveMeasure } from "./compare-fields";
import type { SaveFlow } from "./use-compare-measure";

/*
 * "Save as measure" and the rebind of compare widgets (#508), state by
 * state, in English and German, found by role and name (the views on
 * the package; the flow's hook tests are use-compare-measure.test.tsx).
 */

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const noop = () => undefined;
const WORKSPACE = ID(1);
const MODEL = ID(30);

const signups = {
  connectionId: ID(9),
  connectionName: "Shop",
  key: "shop.signups",
  name: "Signups",
  description: "",
  kind: "delta",
  unit: "count",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;
const visits = { ...signups, key: "shop.visits", name: "Visits" };
const proceeds = {
  ...signups,
  key: "shop.proceeds",
  name: "Proceeds",
  unit: "currency_minor",
  dimensions: ["resource", "currency"],
} as WorkspaceMetric;

const widget: CompareWidget = {
  type: "compare",
  id: ID(20),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  metricKey: "shop.signups",
  aggregation: "sum",
  period: "last_7_days",
  dimensions: { resource: "app-1" },
  displayCurrency: null,
  resourceName: null,
  allResourcesName: null,
  denominator: {
    connectionId: ID(9),
    metricKey: "shop.visits",
    aggregation: "avg",
    dimensions: {},
    resourceName: null,
    allResourcesName: null,
  },
  options: { format: "percent", ratioLabel: "conversion", showChange: true },
};
const binding = {
  modelId: MODEL,
  dateDimensionId: "date",
  measureIds: {
    numerator: "numerator",
    denominator: "denominator",
    ratio: "ratio",
  },
};
const result: CompareMeasureResponse = {
  preparationId: ID(31),
  datasetId: `prepared:${ID(31)}:compare`,
  modelId: MODEL,
  modelVersion: 1,
  dateDimensionId: "date",
  measures: {
    numerator: "numerator",
    denominator: "denominator",
    ratio: "ratio",
    previous: "ratio_previous",
    change: "ratio_change",
  },
};
const saved = savedMeasureOf(result, widget, "Conversion");
const preview: CompareMeasurePreview = {
  preparation: {
    name: "Conversion",
    steps: [
      { id: "numerator_source", type: "source" },
      { id: "numerator_scope", type: "filter" },
      { id: "numerator_tag", type: "calculate" },
      { id: "denominator_source", type: "source" },
      { id: "denominator_tag", type: "calculate" },
      { id: "compare", type: "append" },
    ],
  },
  model: { name: "Conversion" },
  dateDimensionId: "date",
  measures: {
    numerator: { id: "numerator", name: "Signups" },
    denominator: { id: "denominator", name: "Visits" },
    ratio: { id: "ratio", name: "Conversion" },
    previous: { id: "ratio_previous", name: "Conversion · previous period" },
    change: { id: "ratio_change", name: "Conversion · change (pt)" },
  },
  currency: null,
};
const catalog: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Conversion",
    measures: [
      { id: "numerator", name: "Signups" },
      { id: "denominator", name: "Visits" },
      { id: "ratio", name: "Conversion" },
    ],
    dimensions: [{ id: "date", name: "Date", type: "date" }],
  },
];

async function save(
  flow: SaveFlow,
  overrides: Partial<CompareMeasureSaveViewProps> = {},
  locale: "en" | "de" = "en",
) {
  await mounted?.unmount();
  mounted = await mountI18n(
    <CompareMeasureSaveView
      flow={flow}
      name="Conversion"
      canPublish
      workspaceId={WORKSPACE}
      published={null}
      currencies={null}
      pin=""
      onName={noop}
      onPreview={noop}
      onPin={noop}
      onCreate={noop}
      onBack={noop}
      onCheckAgain={noop}
      onBind={noop}
      {...overrides}
    />,
    locale,
  );
  return document.body;
}
const text = (root: HTMLElement) =>
  (root.textContent ?? "").replace(/\s+/g, " ");
const title = (locale: "en" | "de" = "en") =>
  locale === "de" ? "Als Kennzahl speichern" : "Save as measure";

describe("save as measure: states", () => {
  it("idle: a section that names the measure and offers the preview", async () => {
    const root = await save({ step: "idle" });
    const section = byRole("group", title(), root);
    const name = byRole("textbox", "Measure name", section) as HTMLInputElement;
    expect(name.value).toBe("Conversion");
    expect(accessibleDescription(name)).toContain(
      "Names the model, its ratio and the generated preparation.",
    );
    const preview = byRole("button", "Save as measure…", section);
    expect(preview.getAttribute("aria-disabled")).not.toBe("true");
    const de = await save({ step: "idle" }, {}, "de");
    expect(
      byRole(
        "button",
        "Als Kennzahl speichern…",
        byRole("group", title("de"), de),
      ),
    ).toBeDefined();
    // Without a name there is nothing to preview, and it says why.
    await save({ step: "idle" }, { name: " " });
    const unnamed = byRole("button", "Save as measure…");
    expect(unnamed.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(unnamed)).toContain("Name the measure first.");
  });

  it("checking: the name is fixed and the button waits", async () => {
    await save({ step: "checking", currency: null });
    const name = byRole("textbox", "Measure name") as HTMLInputElement;
    expect(name.readOnly).toBe(true);
    const busy = byRole("button", "Checking…");
    expect(busy.getAttribute("aria-busy")).toBe("true");
    await save({ step: "idle" });
    expect(
      (byRole("textbox", "Measure name") as HTMLInputElement).readOnly,
    ).toBe(false);
    expect(
      text(await save({ step: "checking", currency: null }, {}, "de")),
    ).toContain("Wird geprüft…");
  });

  it("preview: what will be created, before creating anything", async () => {
    const flow: SaveFlow = {
      step: "preview",
      currency: null,
      request: compareMeasureRequestOf(widget, "Conversion", null),
      preview,
    };
    const en = await save(flow);
    const items = allByRole("listitem", undefined, en).map((item) =>
      text(item).trim(),
    );
    expect(text(en)).toContain("This creates:");
    expect(items).toEqual([
      "Preparation “Conversion” (6 steps), published",
      "Model “Conversion”, saved as a draft",
      "Measures: Signups, Visits, Conversion, Conversion · previous period, and Conversion · change (pt)",
    ]);
    expect(text(en)).toContain("Works with every period");
    expect(byRole("button", "Create the draft", en)).toBeDefined();
    expect(byRole("button", "Back", en)).toBeDefined();
    expect(text(en)).not.toContain("are counted");
    const de = text(await save(flow, {}, "de"));
    expect(de).toContain("Das wird erstellt:");
    expect(de).toContain(
      "Aufbereitung „Conversion“ (6 Schritte), veröffentlicht",
    );
    expect(de).toContain("Modell „Conversion“, als Entwurf gespeichert");
    expect(de).toContain("Funktioniert mit jedem Zeitraum");
    expect(de).toContain("Entwurf erstellen");
    // While creating, nothing can be clicked twice: the button waits and
    // Back is gone.
    await save({ ...flow, creating: true });
    expect(byRole("button", "Creating…").getAttribute("aria-busy")).toBe(
      "true",
    );
    expect(queryByRole("button", "Back")).toBeNull();
  });

  it.each(COMPARE_MEASURE_REFUSALS)(
    "refusal %s: a translated reason",
    async (code) => {
      const flow: SaveFlow = { step: "refused", code, currency: null };
      const en = await save(flow, { currencies: ["EUR"], pin: "EUR" });
      const alert = byRole("alert", undefined, en);
      expect(text(alert)).toContain("This compare can’t be saved as a measure");
      const reason = {
        compare_aggregation_unsupported: [
          "Minimum, maximum and latest can’t be measures.",
          "Minimum, Maximum und letzter Wert können keine Kennzahlen sein.",
        ],
        compare_currency_unpinned: [
          "Pick one currency to count.",
          "Wähle eine Währung, die gezählt wird.",
        ],
        compare_granularity_unsupported: [
          "Only daily metrics can be measures",
          "Nur tägliche Metriken können Kennzahlen sein",
        ],
        compare_source_unavailable: [
          "has no data to build on yet",
          "hat noch keine Daten als Grundlage",
        ],
        compare_dimension_unknown: [
          "Remove the filter and try again.",
          "Entferne den Filter und versuche es erneut.",
        ],
        compare_units_incompatible: [
          "can’t form this ratio as a measure",
          "nicht als Kennzahl bilden",
        ],
      }[code];
      expect(text(alert)).toContain(reason[0]);
      const de = await save(flow, { currencies: ["EUR"], pin: "EUR" }, "de");
      expect(text(byRole("alert", undefined, de))).toContain(
        "Dieser Vergleich kann nicht als Kennzahl gespeichert werden",
      );
      expect(text(byRole("alert", undefined, de))).toContain(reason[1]);
    },
  );

  it("pinned-currency retry: pick a currency and try again", async () => {
    const flow: SaveFlow = {
      step: "refused",
      code: "compare_currency_unpinned",
      currency: null,
    };
    const root = await save(flow, { currencies: ["EUR", "USD"], pin: "USD" });
    const pin = byRole("combobox", "Currency to count", root);
    expect(pin.textContent).toContain("USD");
    expect(await optionsOf(pin)).toEqual(["EUR", "USD"]);
    expect(byRole("button", "Try again with USD")).toBeDefined();
    // The plain preview button gives way to the retry.
    expect(queryByRole("button", "Save as measure…")).toBeNull();
    await save(flow, { currencies: ["EUR"], pin: "EUR" }, "de");
    expect(byRole("button", "Mit EUR erneut versuchen")).toBeDefined();
    expect(text(await save(flow, { currencies: null }))).toContain(
      "Loading currencies…",
    );
    expect(text(await save(flow, { currencies: [] }, "de"))).toContain(
      "keine Beträge",
    );
    // The retry's preview says which currency is counted.
    const pinned = {
      step: "preview",
      currency: "USD",
      request: compareMeasureRequestOf(widget, "Conversion", "USD"),
      preview: { ...preview, currency: "USD" },
    } as const;
    expect(text(await save(pinned))).toContain(
      "Only amounts in USD are counted",
    );
    expect(text(await save(pinned, {}, "de"))).toContain(
      "Nur Beträge in USD werden gezählt",
    );
  });

  it("the retry waits for a currency, and says so", async () => {
    // As before the rebuild, no retry without a pin.
    const flow: SaveFlow = {
      step: "refused",
      code: "compare_currency_unpinned",
      currency: null,
    };
    await save(flow, { currencies: ["EUR", "USD"], pin: "" });
    const retry = byRole("button", /^Try again with/);
    expect(retry.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(retry)).toContain("Choose a currency first.");
  });

  it("a step that replaces the focused button puts the focus on the next step's first control", async () => {
    const previewFlow: SaveFlow = {
      step: "preview",
      currency: null,
      request: compareMeasureRequestOf(widget, "Conversion", null),
      preview,
    };
    function Flow() {
      const [flow, setFlow] = useState<SaveFlow>({ step: "idle" });
      return (
        <CompareMeasureSaveView
          flow={flow}
          name="Conversion"
          canPublish
          workspaceId={WORKSPACE}
          published={null}
          currencies={null}
          pin=""
          onName={noop}
          onPreview={() => setFlow(previewFlow)}
          onPin={noop}
          onCreate={noop}
          onBack={() => setFlow({ step: "idle" })}
          onCheckAgain={noop}
          onBind={noop}
        />
      );
    }
    await mounted?.unmount();
    mounted = await mountI18n(<Flow />);
    const start = byRole("button", "Save as measure…");
    start.focus();
    await click(start);
    expect(document.activeElement).toBe(byRole("button", "Create the draft"));
    await click(byRole("button", "Back"));
    expect(document.activeElement).toBe(byRole("textbox", "Measure name"));
  });

  it("a focus that left the section for the page stays there when the step changes (the model published meanwhile)", async () => {
    let publish: () => void = noop;
    function Flow() {
      const [published, setPublished] = useState<{ modelName: string } | null>(
        null,
      );
      publish = () => setPublished({ modelName: "Conversion" });
      return (
        <CompareMeasureSaveView
          flow={{ step: "draft", saved }}
          name="Conversion"
          canPublish
          workspaceId={WORKSPACE}
          published={published}
          currencies={null}
          pin=""
          onName={noop}
          onPreview={noop}
          onPin={noop}
          onCreate={noop}
          onBack={noop}
          onCheckAgain={noop}
          onBind={noop}
        />
      );
    }
    await mounted?.unmount();
    mounted = await mountI18n(<Flow />);
    const check = byRole("button", "I published it, check again");
    check.focus();
    // A press on the page outside any control: the focus goes to the body.
    check.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => publish());
    expect(byRole("button", "Use the measure in this widget")).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });

  it("keeps the currency picker after a pinned retry is refused", async () => {
    const flow: SaveFlow = {
      step: "refused",
      code: "compare_units_incompatible",
      currency: "USD",
    };
    const root = await save(flow, { currencies: ["EUR", "USD"], pin: "EUR" });
    expect(text(root)).toContain("can’t form this ratio as a measure");
    expect(byRole("combobox", "Currency to count")).toBeDefined();
    expect(byRole("button", "Try again with EUR")).toBeDefined();
    // A refusal without a pin offers no picker.
    await save(
      { ...flow, currency: null },
      { currencies: ["EUR", "USD"], pin: "EUR" },
    );
    expect(queryByRole("combobox", "Currency to count")).toBeNull();
  });

  it("says when the currencies can't load, and offers to try again", async () => {
    const flow: SaveFlow = {
      step: "refused",
      code: "compare_currency_unpinned",
      currency: null,
    };
    let reloads = 0;
    const root = await save(flow, {
      currencies: null,
      currencyError: "Network down.",
      onReloadCurrencies: () => (reloads += 1),
    });
    // The picker says it, with its named retry (#1470).
    const picker = byRole("combobox", "Currency to count");
    // The API's reason stays, after the list's sentence.
    expect(accessibleDescription(picker)).toContain(
      "The widget’s currencies could not be loaded. Network down.",
    );
    expect(text(root)).not.toContain("Loading currencies…");
    await click(picker);
    await click(byRole("button", "Try again: currencies"));
    expect(reloads).toBe(1);
    await save(flow, { currencies: null, currencyError: "Netz weg." }, "de");
    expect(
      accessibleDescription(byRole("combobox", "Gezählte Währung")),
    ).toContain("Die Währungen des Widgets konnten nicht geladen werden.");
  });

  it("other failures: the API's message", async () => {
    const root = await save({ step: "failed", message: "Try again later." });
    expect(text(byRole("alert", undefined, root))).toContain(
      "This compare couldn’t be checked (Try again later.)",
    );
  });

  it("compiled draft: publish it in Data & measures", async () => {
    const root = await save({ step: "draft", saved });
    expect(text(byRole("status", undefined, root))).toContain(
      "Draft model “Conversion” created",
    );
    const open = byRole("link", "Open the model to publish it", root);
    expect(open.getAttribute("href")).toBe(
      `/workspaces/${WORKSPACE}/data?model=${MODEL}`,
    );
    expect(open.getAttribute("target")).toBe("_blank");
    expect(byRole("button", "I published it, check again")).toBeDefined();
    expect(text(root)).not.toContain("The model isn’t published yet.");
    expect(
      text(await save({ step: "draft", saved, stillDraft: true })),
    ).toContain("The model isn’t published yet.");
    const de = await save({ step: "draft", saved }, {}, "de");
    expect(text(de)).toContain("Modellentwurf „Conversion“ erstellt");
    expect(byRole("link", "Modell zum Veröffentlichen öffnen")).toBeDefined();
  });

  it("a compiled draft can be started over (another name or currency)", async () => {
    for (const published of [null, { modelName: "Conversion" }]) {
      const en = await save({ step: "draft", saved }, { published });
      expect(byRole("button", "Start over", en)).toBeDefined();
      expect(text(en)).toContain("The model stays in Data & measures.");
      await save({ step: "draft", saved }, { published }, "de");
      expect(byRole("button", "Neu beginnen")).toBeDefined();
    }
  });

  it("without data:publish the section is disabled with its reason", async () => {
    // Nobody without the right can start: the button stays, disabled,
    // and says why.
    const idle = await save({ step: "idle" }, { canPublish: false });
    const section = byRole("group", title(), idle);
    const button = byRole("button", "Save as measure…", section);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(button)).toContain(
      "Your role cannot publish measures.",
    );
    expect(queryByRole("textbox", "Measure name")).toBeNull();
    await save({ step: "idle" }, { canPublish: false }, "de");
    expect(
      accessibleDescription(byRole("button", "Als Kennzahl speichern…")),
    ).toContain("Deine Rolle kann keine Kennzahlen veröffentlichen.");
    // A draft compiled by someone else in this tab: publishing is theirs.
    const draft = await save({ step: "draft", saved }, { canPublish: false });
    expect(text(draft)).toContain("You can’t publish models");
    expect(text(draft)).toContain("“publish data” permission");
    expect(queryByRole("link", "Open the model to publish it")).toBeNull();
    expect(
      text(await save({ step: "draft", saved }, { canPublish: false }, "de")),
    ).toContain("Du kannst keine Modelle veröffentlichen");
  });

  it("published: offers the rebind", async () => {
    const flow: SaveFlow = { step: "draft", saved };
    const en = await save(flow, { published: { modelName: "Conversion" } });
    expect(text(byRole("status", undefined, en))).toContain(
      "Model “Conversion” is published",
    );
    expect(
      byRole("button", "Use the measure in this widget", en),
    ).toBeDefined();
    expect(text(en)).toContain("only after you save the dashboard");
    const de = await save(
      flow,
      { published: { modelName: "Conversion" } },
      "de",
    );
    expect(text(de)).toContain("Modell „Conversion“ ist veröffentlicht");
    expect(byRole("button", "Kennzahl in diesem Widget nutzen")).toBeDefined();
  });
});

async function bound(
  props: Partial<Parameters<typeof CompareMeasureBoundView>[0]> = {},
  locale: "en" | "de" = "en",
) {
  await mounted?.unmount();
  mounted = await mountI18n(
    <CompareMeasureBoundView
      workspaceId={WORKSPACE}
      modelId={MODEL}
      bound={boundMeasureOf(binding, catalog)}
      error={null}
      kept={{ numerator: "Signups", denominator: "Visits" }}
      onUnbind={noop}
      {...props}
    />,
    locale,
  );
  return document.body;
}

describe("bound compare widgets", () => {
  it("bound: names the measure and links to its model", async () => {
    const root = await bound();
    const section = byRole("group", "Measure", root);
    expect(text(section)).toContain("Uses measure Conversion from Conversion");
    const model = byRole("link", "Conversion", section);
    expect(model.getAttribute("href")).toBe(
      `/workspaces/${WORKSPACE}/data?model=${MODEL}`,
    );
    expect(model.getAttribute("target")).toBe("_blank");
    expect(text(section)).toContain("Kept: Signups / Visits");
    expect(queryByRole("alert", undefined, root)).toBeNull();
    const de = text(await bound({}, "de"));
    expect(de).toContain("Nutzt die Kennzahl Conversion aus Conversion");
    expect(de).toContain("Erhalten: Signups / Visits");
  });

  it("unbind: brings back the inline definition", async () => {
    const en = await bound();
    expect(byRole("button", "Use the metrics again", en)).toBeDefined();
    expect(text(en)).toContain("shows its own metrics again");
    await bound({}, "de");
    expect(byRole("button", "Wieder die Metriken nutzen")).toBeDefined();
  });

  it("error states: unpublished, removed, and the reading's error", async () => {
    const unpublished = await bound({ bound: boundMeasureOf(binding, []) });
    expect(text(byRole("alert", undefined, unpublished))).toContain(
      "The model isn’t published",
    );
    expect(byRole("link", "Open the model", unpublished)).toBeDefined();
    expect(
      text(await bound({ bound: boundMeasureOf(binding, []) }, "de")),
    ).toContain("Das Modell ist nicht veröffentlicht");
    const withoutRatio = [
      {
        ...catalog[0]!,
        measures: catalog[0]!.measures.filter((m) => m.id !== "ratio"),
      },
    ];
    expect(
      text(await bound({ bound: boundMeasureOf(binding, withoutRatio) })),
    ).toContain("A measure this widget uses was removed");
    expect(
      text(await bound({ bound: boundMeasureOf(binding, withoutRatio) }, "de")),
    ).toContain("Eine Kennzahl dieses Widgets wurde");
    expect(
      text(await bound({ error: "The published measures can’t form" })),
    ).toContain("The published measures can’t form");
    // The reading's specific error wins over the catalog's guess.
    const dimension = text(
      await bound({
        bound: boundMeasureOf(binding, [{ ...catalog[0]!, dimensions: [] }]),
        error: "The model’s date dimension was removed.",
      }),
    );
    expect(dimension).toContain("The model’s date dimension was removed.");
    expect(dimension).not.toContain("A measure this widget uses was removed");
  });
});

describe("the inspector of a compare widget", () => {
  async function panel(w: CompareWidget, locale: "en" | "de" = "en") {
    await mounted?.unmount();
    const props = {
      widget: w,
      workspaceId: WORKSPACE,
      metrics: [signups, visits],
      images: [],
      dispatch: noop,
      models: catalog,
      canPublishData: true,
    };
    mounted = await mountI18n(
      <>
        <CompareDataFields {...props} />
        <CompareSaveMeasure {...props} />
      </>,
      locale,
    );
    return document.body;
  }

  it("offers the two sides as sections and “Save as measure” while unbound", async () => {
    const root = await panel(widget);
    const top = byRole("group", "Top", root);
    const bottom = byRole("group", "Bottom", root);
    expect(byRole("combobox", "Metric", top).textContent).toContain("Signups");
    expect(byRole("combobox", "Metric", bottom).textContent).toContain(
      "Visits",
    );
    // The period is the numerator's, for both sides.
    expect(accessibleDescription(byRole("combobox", "Period", top))).toContain(
      "Both sides use this period.",
    );
    expect(queryByRole("combobox", "Period", bottom)).toBeNull();
    expect(byRole("button", "Save as measure…", root)).toBeDefined();
  });

  it("shows the binding instead of the metrics while bound, keeping the period", async () => {
    const root = await panel({ ...widget, measure: binding });
    expect(text(root)).toContain("Uses measure Conversion from Conversion");
    expect(queryByRole("group", "Top", root)).toBeNull();
    expect(queryByRole("button", "Save as measure…", root)).toBeNull();
    expect(byRole("combobox", "Period", root).textContent).toContain(
      "Last 7 days",
    );
    await panel({ ...widget, measure: binding }, "de");
    expect(byRole("button", "Wieder die Metriken nutzen")).toBeDefined();
  });
});

describe("compare measure helpers", () => {
  afterEach(() => sessionStorage.clear());

  it("asks for the widget's sides, period, format and pinned currency", () => {
    expect(compareMeasureRequestOf(widget, " Conversion ", "EUR")).toEqual({
      name: "Conversion",
      connectionId: ID(9),
      metricKey: "shop.signups",
      aggregation: "sum",
      period: "last_7_days",
      dimensions: { resource: "app-1" },
      denominator: {
        connectionId: ID(9),
        metricKey: "shop.visits",
        aggregation: "avg",
      },
      format: "percent",
      currency: "EUR",
    });
  });

  it("knows the refusal codes", () => {
    for (const code of COMPARE_MEASURE_REFUSALS)
      expect(compareRefusalOf(code)).toBe(code);
    expect(compareRefusalOf("forbidden")).toBeNull();
  });

  it("suggests a name", () => {
    expect(defaultMeasureName(widget, signups, visits)).toBe("conversion");
    expect(
      defaultMeasureName(
        { ...widget, options: { ...widget.options, ratioLabel: null } },
        signups,
        visits,
      ),
    ).toBe("Signups / Visits");
    expect(
      defaultMeasureName(
        { ...widget, title: "Shop conversion" },
        signups,
        visits,
      ),
    ).toBe("Shop conversion");
  });

  it("finds the sides that need a pinned currency", () => {
    expect(unpinnedSides(widget, proceeds, visits)).toEqual([
      { side: "numerator", metric: proceeds, resourceId: "app-1" },
    ]);
    expect(
      unpinnedSides(
        { ...widget, dimensions: { currency: "EUR" } },
        proceeds,
        visits,
      ),
    ).toEqual([]);
    // The same metric on both sides: the side, and its resource, decide.
    expect(
      unpinnedSides(
        {
          ...widget,
          dimensions: { currency: "EUR", resource: "app-1" },
          denominator: {
            ...widget.denominator,
            dimensions: { resource: "app-2" },
          },
        },
        proceeds,
        proceeds,
      ),
    ).toEqual([{ side: "denominator", metric: proceeds, resourceId: "app-2" }]);
  });

  it("keeps a compiled draft for the widget's sides only", () => {
    expect(readSavedMeasure(WORKSPACE, widget)).toBeNull();
    writeSavedMeasure(WORKSPACE, saved);
    expect(readSavedMeasure(WORKSPACE, widget)).toEqual(saved);
    // The id a new widget gets when the dashboard is saved keeps it.
    expect(readSavedMeasure(WORKSPACE, { ...widget, id: ID(21) })).toEqual(
      saved,
    );
    // Another period reads the same model.
    expect(
      readSavedMeasure(WORKSPACE, { ...widget, period: "this_month" }),
    ).toEqual(saved);
    expect(compareMeasureSource({ ...widget, period: "this_month" })).toBe(
      compareMeasureSource(widget),
    );
    // Filters come back from the database in another key order (JSONB).
    const twoFilters = (dimensions: Record<string, string>) => ({
      ...widget,
      dimensions,
      denominator: { ...widget.denominator, dimensions },
    });
    expect(
      compareMeasureSource(twoFilters({ resource: "app-1", currency: "EUR" })),
    ).toBe(
      compareMeasureSource(twoFilters({ currency: "EUR", resource: "app-1" })),
    );
    // Starting over forgets it.
    forgetSavedMeasure(WORKSPACE, compareMeasureSource(widget));
    expect(readSavedMeasure(WORKSPACE, widget)).toBeNull();
    writeSavedMeasure(WORKSPACE, saved);
    // Other sides do not.
    expect(
      readSavedMeasure(WORKSPACE, { ...widget, metricKey: "shop.orders" }),
    ).toBeNull();
    expect(readSavedMeasure(ID(2), widget)).toBeNull();
  });

  it("maps a binding's typed errors", () => {
    expect(boundErrorKey("data_model_not_published")).toBe("unpublished");
    expect(boundErrorKey("model_measure_not_found")).toBe("measureRemoved");
    expect(boundErrorKey("compare_measure_not_found")).toBe("measureRemoved");
    expect(boundErrorKey("model_dimension_not_found")).toBe("dimensionRemoved");
    expect(boundErrorKey("compare_measure_date_required")).toBe("dateRequired");
    expect(boundErrorKey("data_query_timeout")).toBeNull();
  });
});
