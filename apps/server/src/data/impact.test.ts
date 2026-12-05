import { describe, expect, it } from "vitest";
import type { SemanticModelDefinition } from "@netrics/domain";
import {
  collectDataImpact,
  collectDataUsers,
  collectSourceDatasetImpact,
  redactSourceDatasetImpact,
  mergeDataImpacts,
  redactDataImpact,
  type ImpactGraph,
} from "./impact.js";

const P = "00000000-0000-4000-8000-000000000001";
const Q = "00000000-0000-4000-8000-000000000002";
const R = "00000000-0000-4000-8000-000000000003";
const M1 = "00000000-0000-4000-8000-000000000011";
const M2 = "00000000-0000-4000-8000-000000000012";
const D1 = "00000000-0000-4000-8000-000000000021";
const D2 = "00000000-0000-4000-8000-000000000022";
const D3 = "00000000-0000-4000-8000-000000000023";
const W1 = "00000000-0000-4000-8000-000000000031";
const W2 = "00000000-0000-4000-8000-000000000032";
const W3 = "00000000-0000-4000-8000-000000000033";
const LOBBY = "00000000-0000-4000-8000-000000000041";
const HALL = "00000000-0000-4000-8000-000000000042";

const revenue = {
  id: "revenue",
  name: "Revenue",
  kind: "aggregate",
  datasetId: "prepared:" + Q + ":out",
  aggregate: { id: "revenue", name: "Revenue", op: "sum", fieldId: "amount" },
} as const;
const revenue7 = {
  id: "revenue7",
  name: "Revenue 7 days",
  kind: "rolling",
  baseMeasureId: "revenue",
  timeDimensionId: "day",
  window: { unit: "day", length: 7 },
} as const;
const orders = {
  id: "orders",
  name: "Orders",
  kind: "aggregate",
  datasetId: "prepared:" + Q + ":out",
  aggregate: { id: "orders", name: "Orders", op: "count" },
} as const;
const perOrder = {
  id: "per_order",
  name: "Revenue per order",
  kind: "formula",
  expression: {
    kind: "call",
    fn: "divide",
    args: [
      { kind: "field", fieldId: "revenue7" },
      { kind: "field", fieldId: "orders" },
    ],
  },
} as const;

function definition(
  datasets: string[],
  measures: SemanticModelDefinition["measures"],
): SemanticModelDefinition {
  return {
    version: 1,
    datasets,
    relationships: [],
    dimensions: [],
    measures,
  } as SemanticModelDefinition;
}

const graph: ImpactGraph = {
  preparations: [
    { id: P, name: "Raw sales", draftReads: [], publishedReads: [] },
    { id: Q, name: "Clean sales", draftReads: [P], publishedReads: [P] },
    { id: R, name: "Unrelated", draftReads: [], publishedReads: [] },
  ],
  models: [
    {
      id: M1,
      name: "Revenue",
      publishedVersion: 4,
      draft: definition(["prepared:" + Q + ":out"], [
        { ...revenue, aggregate: { ...revenue.aggregate, op: "max" } },
        revenue7,
        orders,
        perOrder,
      ] as SemanticModelDefinition["measures"]),
      released: definition(["prepared:" + Q + ":out"], [
        revenue,
        revenue7,
        orders,
        perOrder,
      ] as SemanticModelDefinition["measures"]),
      releasePins: { [P]: 3, [Q]: 2 },
    },
    {
      id: M2,
      name: "Other",
      publishedVersion: 1,
      draft: definition(["source:x"], [orders] as never),
      released: definition(["source:x"], [orders] as never),
      releasePins: {},
    },
  ],
  widgets: [
    {
      id: W1,
      dashboardId: D1,
      type: "measure",
      title: "Weekly revenue",
      modelId: M1,
      measureIds: ["revenue7"],
    },
    {
      id: W2,
      dashboardId: D1,
      type: "measure",
      title: null,
      modelId: M1,
      measureIds: ["orders"],
    },
    {
      id: W3,
      dashboardId: D3,
      type: "measure",
      title: "Other",
      modelId: M2,
      measureIds: ["orders"],
    },
  ],
  filterModels: [
    { dashboardId: D2, modelId: M1 },
    { dashboardId: D1, modelId: M1 },
  ],
  dashboards: [
    { id: D1, name: "Sales" },
    { id: D2, name: "Filters only" },
    { id: D3, name: "Unrelated" },
  ],
  devices: [
    { id: LOBBY, name: "Lobby", dashboardId: D1 },
    { id: HALL, name: "Hall", dashboardId: D3 },
  ],
};

describe("collectDataImpact", () => {
  it("counts a pinned widget by what its version recorded (review 3 of #1002)", () => {
    const pinned = (pins?: string[]): ImpactGraph => ({
      ...graph,
      widgets: [],
      filterModels: [],
      tableWidgets: [
        {
          id: W3,
          dashboardId: D3,
          type: "measure",
          title: "Pinned",
          table: "prepared:" + Q + ":out",
          pinned: true,
          ...(pins ? { pins } : {}),
        },
      ],
    });
    // Q's current graph reads P, but the pinned version of Q did not.
    expect(
      collectDataImpact(pinned(), { kind: "preparation", id: P }).dashboards,
    ).toEqual([]);
    // It did: listed.
    expect(
      collectDataImpact(pinned([P]), {
        kind: "preparation",
        id: P,
      }).dashboards.map((d) => d.id),
    ).toEqual([D3]);
    // Its own preparation always.
    expect(
      collectDataImpact(pinned(), {
        kind: "preparation",
        id: Q,
      }).dashboards.map((d) => d.id),
    ).toEqual([D3]);
  });

  it("counts widgets and filters bound directly to a preparation's output (#947)", () => {
    const tables: ImpactGraph = {
      ...graph,
      widgets: [],
      filterModels: [],
      tableWidgets: [
        {
          id: W3,
          dashboardId: D3,
          type: "measure",
          title: "Sales table",
          table: "prepared:" + Q + ":out",
        },
        {
          id: W2,
          dashboardId: D1,
          type: "measure",
          title: "Elsewhere",
          table: "prepared:" + R + ":out",
        },
      ],
      filterTables: [{ dashboardId: D2, table: "prepared:" + Q + ":out" }],
    };
    // P feeds Q, which the widget reads: a dependent through the chain.
    const impact = collectDataImpact(tables, { kind: "preparation", id: P });
    expect(
      impact.dashboards.map((d) => [d.id, d.viaFilter, d.widgets]),
    ).toEqual([
      [D2, true, []],
      [D3, false, [{ id: W3, type: "measure", title: "Sales table" }]],
    ]);
    // A model's impact never counts them.
    expect(
      collectDataImpact(tables, { kind: "model", id: M1 }).dashboards,
    ).toEqual([]);
    // They keep the preparation they read from being deleted.
    expect(
      collectDataUsers(tables, { kind: "preparation", id: Q }).dashboards.map(
        (d) => d.id,
      ),
    ).toEqual([D2, D3]);
    expect(
      collectDataUsers(tables, { kind: "preparation", id: P }).dashboards,
    ).toEqual([]);
  });

  it("follows preparations transitively and reports the pinned version", () => {
    const impact = collectDataImpact(graph, { kind: "preparation", id: P });
    expect(impact.preparations).toEqual([{ id: Q, name: "Clean sales" }]);
    expect(impact.models).toEqual([
      { id: M1, name: "Revenue", publishedVersion: 4, pinnedVersion: 3 },
    ]);
    expect(impact.measures).toEqual([]);
    expect(impact.dashboards.map((d) => d.id)).toEqual([D2, D1]);
    expect(impact.screens).toEqual([
      { id: LOBBY, name: "Lobby", dashboardId: D1 },
    ]);
    expect(impact.changedMeasureIds).toBeNull();
  });

  it("finds models that read a dependent only through their release pins", () => {
    const pinnedOnly: ImpactGraph = {
      ...graph,
      models: [
        {
          ...graph.models[1]!,
          releasePins: { [Q]: 1 },
        },
      ],
    };
    const impact = collectDataImpact(pinnedOnly, {
      kind: "preparation",
      id: P,
    });
    expect(impact.models).toEqual([
      { id: M2, name: "Other", publishedVersion: 1, pinnedVersion: null },
    ]);
    expect(impact.dashboards.map((d) => d.id)).toEqual([D3]);
  });

  it("terminates on cycles and never lists the target itself", () => {
    const cyclic: ImpactGraph = {
      ...graph,
      preparations: [
        { id: P, name: "P", draftReads: [Q, P], publishedReads: [] },
        { id: Q, name: "Q", draftReads: [], publishedReads: [P] },
      ],
    };
    expect(
      collectDataImpact(cyclic, {
        kind: "preparation",
        id: P,
      }).preparations.map((p) => p.id),
    ).toEqual([Q]);
  });

  it("limits a measure target to widgets using it or a measure built on it", () => {
    const impact = collectDataImpact(graph, {
      kind: "measure",
      id: M1,
      measureIds: ["revenue"],
    });
    expect(impact.preparations).toEqual([]);
    expect(impact.models).toEqual([]);
    expect(impact.measures).toEqual([
      { modelId: M1, id: "revenue7", name: "Revenue 7 days" },
      { modelId: M1, id: "per_order", name: "Revenue per order" },
    ]);
    expect(impact.dashboards).toEqual([
      {
        id: D1,
        name: "Sales",
        widgets: [{ id: W1, type: "measure", title: "Weekly revenue" }],
        viaFilter: false,
      },
    ]);
    expect(impact.screens.map((s) => s.id)).toEqual([LOBBY]);
  });

  it("lists a latest items widget for its model, never for a measure (#810)", () => {
    const W4 = "00000000-0000-4000-8000-000000000034";
    const withItems: ImpactGraph = {
      ...graph,
      widgets: [
        ...graph.widgets,
        {
          id: W4,
          dashboardId: D3,
          type: "items",
          title: "Photos",
          modelId: M2,
          measureIds: [],
        },
      ],
    };
    const model = collectDataImpact(withItems, { kind: "model", id: M2 });
    expect(model.dashboards.find((d) => d.id === D3)!.widgets).toContainEqual({
      id: W4,
      type: "items",
      title: "Photos",
    });
    const measure = collectDataImpact(withItems, {
      kind: "measure",
      id: M2,
      measureIds: ["orders"],
    });
    expect(
      measure.dashboards.flatMap((d) => d.widgets.map((w) => w.id)),
    ).not.toContain(W4);
  });

  it("lists a dashboard bound only through a filter mapping for a model target", () => {
    const impact = collectDataImpact(graph, { kind: "model", id: M1 });
    expect(impact.dashboards.find((d) => d.id === D2)).toEqual({
      id: D2,
      name: "Filters only",
      widgets: [],
      viaFilter: true,
    });
    expect(impact.dashboards.find((d) => d.id === D1)).toMatchObject({
      viaFilter: false,
    });
    expect(
      impact.dashboards.find((d) => d.id === D1)!.widgets.map((w) => w.id),
    ).toEqual([W2, W1]);
    expect(impact.preparations).toEqual([]);
    expect(impact.models).toEqual([]);
  });

  it("ignores revoked devices (the graph never contains them) and lists a device once", () => {
    const impact = collectDataImpact(graph, { kind: "model", id: M1 });
    expect(impact.screens).toEqual([
      { id: LOBBY, name: "Lobby", dashboardId: D1 },
    ]);
  });

  it("reports changed measures against the live release, null when unpublished", () => {
    expect(
      collectDataImpact(graph, { kind: "model", id: M1 }).changedMeasureIds,
    ).toEqual(["revenue"]);
    expect(
      collectDataImpact(graph, {
        kind: "measure",
        id: M1,
        measureIds: ["orders"],
      }).changedMeasureIds,
    ).toEqual(["revenue"]);
    const added: ImpactGraph = {
      ...graph,
      models: [
        {
          ...graph.models[1]!,
          draft: definition(["source:x"], [revenue7] as never),
        },
      ],
    };
    expect(
      collectDataImpact(added, { kind: "model", id: M2 }).changedMeasureIds,
    ).toEqual(["orders", "revenue7"]);
    const unpublished: ImpactGraph = {
      ...graph,
      models: [{ ...graph.models[0]!, publishedVersion: null, released: null }],
    };
    expect(
      collectDataImpact(unpublished, { kind: "model", id: M1 })
        .changedMeasureIds,
    ).toBeNull();
  });

  it("ignores key order when comparing measures", () => {
    const reordered: ImpactGraph = {
      ...graph,
      models: [
        {
          ...graph.models[1]!,
          draft: definition(["source:x"], [
            {
              aggregate: { op: "count", name: "Orders", id: "orders" },
              datasetId: orders.datasetId,
              kind: "aggregate",
              name: "Orders",
              id: "orders",
            },
          ] as never),
        },
      ],
    };
    expect(
      collectDataImpact(reordered, { kind: "model", id: M2 }).changedMeasureIds,
    ).toEqual([]);
  });
});

describe("redactDataImpact", () => {
  const full = collectDataImpact(
    {
      ...graph,
      devices: [...graph.devices, { id: HALL, name: "Hall", dashboardId: D2 }],
    },
    { kind: "preparation", id: P },
  );

  it("counts what the caller may not see instead of naming it", () => {
    const out = redactDataImpact(full, {
      data: true,
      dashboards: false,
      screens: false,
    });
    expect(out.preparations).toEqual(full.preparations);
    expect(out.models).toEqual(full.models);
    expect(out.dashboards).toEqual([]);
    expect(out.screens).toEqual([]);
    expect(out.hidden).toEqual({
      preparations: 0,
      models: 0,
      dashboards: 2,
      screens: 2,
    });
    expect(JSON.stringify(out)).not.toContain("Lobby");
    expect(JSON.stringify(out)).not.toContain("Sales");
  });

  it("hides data items when the caller may not edit data", () => {
    const out = redactDataImpact(full, {
      data: false,
      dashboards: true,
      screens: true,
    });
    expect(out.preparations).toEqual([]);
    expect(out.models).toEqual([]);
    expect(out.measures).toEqual([]);
    expect(out.dashboards).toEqual(full.dashboards);
    expect(out.screens).toEqual(full.screens);
    expect(out.hidden).toEqual({
      preparations: 1,
      models: 1,
      dashboards: 0,
      screens: 0,
    });
  });

  it("counts screens instead of naming them when dashboards are hidden", () => {
    const out = redactDataImpact(full, {
      data: true,
      dashboards: false,
      screens: true,
    });
    expect(out.dashboards).toEqual([]);
    expect(out.screens).toEqual([]);
    expect(out.hidden).toMatchObject({ dashboards: 2, screens: 2 });
    for (const dashboard of full.dashboards)
      expect(JSON.stringify(out)).not.toContain(dashboard.id);
  });

  it("names everything when the caller may see everything", () => {
    expect(
      redactDataImpact(full, { data: true, dashboards: true, screens: true }),
    ).toEqual({
      ...full,
      hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
    });
  });
});

describe("one impact for several drafts (#783)", () => {
  it("lists each dependent once, without the drafts, and counts hidden ones once", () => {
    const widget = (id: string) => ({ id, type: "metric", title: null });
    const base = {
      measures: [],
      changedMeasureIds: null,
    };
    const merged = mergeDataImpacts(
      [
        {
          ...base,
          target: { kind: "model", id: M1 },
          preparations: [],
          models: [],
          dashboards: [
            { id: D1, name: "Apps", widgets: [widget(W1)], viaFilter: false },
          ],
          screens: [{ id: LOBBY, name: "Lobby", dashboardId: D1 }],
        },
        {
          ...base,
          target: { kind: "preparation", id: P },
          preparations: [{ id: Q, name: "Append" }],
          models: [
            {
              id: M1,
              name: "Downloads",
              publishedVersion: 1,
              pinnedVersion: 1,
            },
          ],
          dashboards: [
            {
              id: D1,
              name: "Apps",
              widgets: [widget(W1), widget(W2)],
              viaFilter: false,
            },
          ],
          screens: [{ id: LOBBY, name: "Lobby", dashboardId: D1 }],
        },
      ],
      new Set([P, M1]),
    );
    // A model is published too: its screens change at once, no "only
    // after the model is published again" note (preparation target).
    expect(merged.target).toEqual({ kind: "model", id: M1 });
    expect(merged.models).toEqual([]);
    expect(merged.preparations).toEqual([{ id: Q, name: "Append" }]);
    expect(merged.dashboards).toEqual([
      {
        id: D1,
        name: "Apps",
        widgets: [widget(W1), widget(W2)],
        viaFilter: false,
      },
    ]);
    expect(
      redactDataImpact(merged, {
        data: true,
        dashboards: false,
        screens: false,
      }).hidden,
    ).toEqual({ preparations: 0, models: 0, dashboards: 1, screens: 1 });
  });
});

describe("collectSourceDatasetImpact (#964)", () => {
  const S = "00000000-0000-4000-8000-0000000000a1";
  const T = "00000000-0000-4000-8000-0000000000a2";
  const W4 = "00000000-0000-4000-8000-000000000034";
  const sources: ImpactGraph = {
    ...graph,
    preparations: graph.preparations.map((prep) =>
      // Raw sales reads the stored dataset S; nothing reads T.
      prep.id === P ? { ...prep, sourceReads: [S] } : prep,
    ),
    tableWidgets: [
      {
        id: W4,
        dashboardId: D3,
        type: "rows",
        title: "Raw rows",
        table: S.toUpperCase(),
      },
    ],
    filterTables: [{ dashboardId: D2, table: S }],
    // Revenue's release pins Raw sales at version 3, which read S too.
    versionSourceReads: { [`${P}@3`]: [S] },
  };

  it("lists the preparations, models, dashboards and screens a dataset reaches", () => {
    const impact = collectSourceDatasetImpact(sources, [S]);
    // Directly: Raw sales; through it: Clean sales and the Revenue model.
    expect(impact.preparations.map((p) => p.name)).toEqual([
      "Clean sales",
      "Raw sales",
    ]);
    expect(impact.models.map((m) => m.id)).toEqual([M1]);
    expect(
      impact.dashboards.map((d) => [
        d.name,
        d.widgets.map((w) => w.id),
        d.viaFilter,
      ]),
    ).toEqual([
      ["Filters only", [], true],
      ["Sales", [W2, W1], false],
      ["Unrelated", [W4], false],
    ]);
    expect(impact.screens.map((s) => s.name)).toEqual(["Hall", "Lobby"]);
  });

  it("lists a model that reads the dataset itself, and nothing for an unread one", () => {
    const direct: ImpactGraph = {
      ...graph,
      models: graph.models.map((model) =>
        model.id === M2
          ? {
              ...model,
              draft: definition([T], [orders] as never),
              released: definition([T], [orders] as never),
            }
          : model,
      ),
    };
    const impact = collectSourceDatasetImpact(direct, [T]);
    expect(impact.models).toEqual([
      { id: M2, name: "Other", publishedVersion: 1, pinnedVersion: null },
    ]);
    expect(impact.dashboards.map((d) => d.name)).toEqual(["Unrelated"]);
    expect(collectSourceDatasetImpact(graph, [T])).toEqual({
      preparations: [],
      models: [],
      dashboards: [],
      screens: [],
    });
  });

  it("counts what the caller may not open", () => {
    const redacted = redactSourceDatasetImpact(
      collectSourceDatasetImpact(sources, [S]),
      { data: false, dashboards: true, screens: false },
    );
    expect(redacted.preparations).toEqual([]);
    expect(redacted.hidden).toEqual({
      preparations: 2,
      models: 1,
      dashboards: 0,
      screens: 2,
    });
  });
});

describe("collectSourceDatasetImpact through pinned versions (#964 review)", () => {
  const S = "00000000-0000-4000-8000-0000000000b1";
  const W5 = "00000000-0000-4000-8000-000000000035";
  // R's latest version reads nothing; its version 2 read S. A model
  // release, a published preparation and a widget pin version 2.
  const pinnedGraph: ImpactGraph = {
    ...graph,
    preparations: graph.preparations.map((prep) =>
      prep.id === Q
        ? { ...prep, publishedPins: { [R]: 2 } }
        : prep.id === R
          ? { ...prep, sourceReads: [] }
          : prep,
    ),
    models: graph.models.map((model) =>
      model.id === M2 ? { ...model, releasePins: { [R]: 2 } } : model,
    ),
    tableWidgets: [
      {
        id: W5,
        dashboardId: D2,
        type: "measure",
        title: "Pinned",
        table: `prepared:${R}:out`,
        pinned: true,
        pinnedVersions: { [R]: 2 },
      },
    ],
    versionSourceReads: { [`${R}@2`]: [S], [`${R}@3`]: [] },
  };

  it("lists what reads the dataset through a pinned version", () => {
    const impact = collectSourceDatasetImpact(pinnedGraph, [S]);
    expect(impact.preparations.map((p) => p.id)).toContain(Q);
    expect(impact.models.map((m) => m.id)).toEqual(
      expect.arrayContaining([M2]),
    );
    expect(
      impact.dashboards.find((d) => d.id === D2)?.widgets.map((w) => w.id),
    ).toContain(W5);
  });

  it("lists nothing for a version that does not read it", () => {
    const later: ImpactGraph = {
      ...pinnedGraph,
      versionSourceReads: { [`${R}@2`]: [] },
    };
    expect(collectSourceDatasetImpact(later, [S])).toEqual({
      preparations: [],
      models: [],
      dashboards: [],
      screens: [],
    });
  });
});

describe("collectSourceDatasetImpact resolves pinned consumers by their version (#1023)", () => {
  const S = "00000000-0000-4000-8000-0000000000c1";
  const W6 = "00000000-0000-4000-8000-000000000036";
  const W7 = "00000000-0000-4000-8000-000000000037";
  // P's current graph reads S; its version 1 did not, its version 2 did.
  // Q's published version, model M2's release and widget W6 pin P@1;
  // widget W7 pins P@2.
  const graphOf = (): ImpactGraph => ({
    ...graph,
    preparations: [
      {
        id: P,
        name: "Raw sales",
        draftReads: [],
        publishedReads: [],
        sourceReads: [S],
      },
      {
        id: Q,
        name: "Clean sales",
        draftReads: [],
        publishedReads: [P],
        publishedPins: { [P]: 1 },
      },
      { id: R, name: "Unrelated", draftReads: [], publishedReads: [] },
    ],
    models: graph.models.map((model): ImpactGraph["models"][number] =>
      model.id === M1
        ? {
            ...model,
            draft: definition(["source:x"], [orders] as never),
            released: definition(["source:x"], [orders] as never),
            releasePins: {},
          }
        : { ...model, releasePins: { [P]: 1 } },
    ),
    filterModels: [],
    tableWidgets: [
      {
        id: W6,
        dashboardId: D2,
        type: "measure",
        title: "Pinned to 1",
        table: `prepared:${P}:out`,
        pinned: true,
        pinnedVersions: { [P]: 1 },
      },
      {
        id: W7,
        dashboardId: D1,
        type: "measure",
        title: "Pinned to 2",
        table: `prepared:${P}:out`,
        pinned: true,
        pinnedVersions: { [P]: 2 },
      },
    ],
    versionSourceReads: { [`${P}@1`]: [], [`${P}@2`]: [S] },
  });

  it("lists no consumer pinned to a version that never read the dataset", () => {
    const impact = collectSourceDatasetImpact(graphOf(), [S]);
    expect(impact.preparations.map((p) => p.id)).toEqual([P]);
    expect(impact.models).toEqual([]);
    expect(
      impact.dashboards.map((d) => [d.id, d.widgets.map((w) => w.id)]),
    ).toEqual([[D1, [W7]]]);
    expect(impact.screens.map((s) => s.id)).toEqual([LOBBY]);
  });

  it("lists them once their version read it", () => {
    const later = graphOf();
    later.versionSourceReads = { [`${P}@1`]: [S], [`${P}@2`]: [S] };
    const impact = collectSourceDatasetImpact(later, [S]);
    expect(impact.preparations.map((p) => p.id).sort()).toEqual([P, Q].sort());
    expect(impact.models.map((m) => m.id)).toEqual([M2]);
    expect(
      impact.dashboards.map((d) => [d.id, d.widgets.map((w) => w.id)]),
    ).toEqual([
      [D2, [W6]],
      [D1, [W7]],
      [D3, [W3]],
    ]);
  });
});

describe("collectSourceDatasetImpact shows live dashboards by the release (#1023)", () => {
  const S = "00000000-0000-4000-8000-0000000000d1";
  it("lists a model whose draft reads it, but not the dashboards of its release that does not", () => {
    // P now reads S; M1's draft reads Q (which reads P), its release pins
    // P@1 and Q@1, neither of which read S.
    const draftOnly: ImpactGraph = {
      ...graph,
      preparations: graph.preparations.map((prep) =>
        prep.id === P ? { ...prep, sourceReads: [S] } : prep,
      ),
      models: graph.models.map((model): ImpactGraph["models"][number] =>
        model.id === M1 ? { ...model, releasePins: { [P]: 1, [Q]: 1 } } : model,
      ),
      versionSourceReads: { [`${P}@1`]: [], [`${Q}@1`]: [] },
    };
    const impact = collectSourceDatasetImpact(draftOnly, [S]);
    expect(impact.models.map((m) => m.id)).toEqual([M1]);
    expect(impact.dashboards).toEqual([]);
    expect(impact.screens).toEqual([]);
    // Its release pins P@2, which reads S: its dashboards are listed.
    const live = collectSourceDatasetImpact(
      {
        ...draftOnly,
        models: draftOnly.models.map((model) =>
          model.id === M1
            ? { ...model, releasePins: { [P]: 2, [Q]: 1 } }
            : model,
        ),
        versionSourceReads: { [`${P}@2`]: [S], [`${Q}@1`]: [] },
      },
      [S],
    );
    expect(live.dashboards.map((d) => d.id).sort()).toEqual([D1, D2].sort());
  });
});

describe("collectSourceDatasetImpact reads unpinned table widgets from the published version (#1023)", () => {
  const S = "00000000-0000-4000-8000-0000000000e1";
  const W8 = "00000000-0000-4000-8000-000000000038";
  const tableGraph = (published: string[]): ImpactGraph => ({
    ...graph,
    widgets: [],
    filterModels: [],
    preparations: graph.preparations.map((prep) =>
      prep.id === R
        ? { ...prep, sourceReads: [S], publishedSourceReads: published }
        : prep,
    ),
    tableWidgets: [
      {
        id: W8,
        dashboardId: D3,
        type: "rows",
        title: "Unpinned",
        table: `prepared:${R}:out`,
      },
    ],
  });
  it("lists the preparation for its draft, but not the widget of the published version that does not read it", () => {
    const draftOnly = collectSourceDatasetImpact(tableGraph([]), [S]);
    expect(draftOnly.preparations.map((p) => p.id)).toEqual([R]);
    expect(draftOnly.dashboards).toEqual([]);
    const live = collectSourceDatasetImpact(tableGraph([S]), [S]);
    expect(
      live.dashboards.map((d) => [d.id, d.widgets.map((w) => w.id)]),
    ).toEqual([[D3, [W8]]]);
  });
});
