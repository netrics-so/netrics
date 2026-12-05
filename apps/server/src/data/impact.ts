import { and, eq, isNotNull, isNull, or } from "drizzle-orm";
import {
  compareMeasureBindingSchema,
  dashboardDataFiltersSchema,
  itemsWidgetBindingSchema,
  stateWidgetBindingSchema,
  storedRowsWidgetBindingSchema,
  measureWidgetBindingSchema,
  preparationGraphSchema,
  semanticModelDefinitionSchema,
  type DataImpact,
  type DataImpactTarget,
} from "@netrics/contracts";
import {
  measureDependencies,
  type SemanticModelDefinition,
  measureQueryBinding,
  isTableBinding,
  tableBindingRefKind,
} from "@netrics/domain";
import { schema, type Transaction } from "@netrics/database";

/**
 * Everything one workspace's impact checks read (11C "Impact before
 * publish"): drafts and live versions of preparations and models, the
 * model-bound widgets, the shared-filter mappings and the paired screens.
 */
export interface ImpactGraph {
  preparations: Array<{
    id: string;
    name: string;
    /** preparation ids read by the draft graph (source nodes "prepared:<id>:<out>") */
    draftReads: string[];
    /** keys of the published version's dependencies.prepared (transitive) */
    publishedReads: string[];
    /**
     * Stored datasets (connector datasets and manual tables) the draft or
     * the published version reads directly, by id in lower case (#964).
     */
    sourceReads?: string[];
    /**
     * Stored datasets the published version reads directly, lower case
     * (#1023): what an unpinned table widget reads. Absent: sourceReads.
     */
    publishedSourceReads?: string[];
    /** The published version's pins, by preparation id: version (#964). */
    publishedPins?: Record<string, number>;
  }>;
  models: Array<{
    id: string;
    name: string;
    publishedVersion: number | null;
    draft: SemanticModelDefinition;
    released: SemanticModelDefinition | null;
    /** release dependencies.prepared (transitive pins) */
    releasePins: Record<string, number>;
  }>;
  widgets: Array<{
    id: string;
    dashboardId: string;
    type: string;
    title: string | null;
    modelId: string;
    measureIds: string[];
  }>;
  filterModels: Array<{ dashboardId: string; modelId: string }>;
  /**
   * Measure widgets bound directly to a table (#947), by its data source
   * id: a preparation output's (`prepared:<id>:<output>`) depend on that
   * preparation.
   */
  tableWidgets?: Array<{
    id: string;
    dashboardId: string;
    type: string;
    title: string | null;
    table: string;
    /**
     * A pinned preparation version's own pins (its dependencies): what the
     * widget reads besides its preparation, as a model release's pins.
     */
    pins?: string[];
    /** Pinned to a version: it reads exactly that version and its pins. */
    pinned?: true;
    /**
     * The preparation versions a pinned widget reads (#964): its own and
     * its version's pins, by preparation id.
     */
    pinnedVersions?: Record<string, number>;
  }>;
  /**
   * The stored datasets each pinned preparation version reads directly
   * (#964), by `<preparation id>@<version>`, ids in lower case: what a
   * model release, a pinned widget or a published preparation reads
   * through a version other than the latest.
   */
  versionSourceReads?: Record<string, string[]>;
  /** Shared filters mapped to a table's field (#947), by data source id. */
  filterTables?: Array<{ dashboardId: string; table: string }>;
  dashboards: Array<{ id: string; name: string }>;
  /** non-revoked devices with a dashboard */
  devices: Array<{ id: string; name: string; dashboardId: string }>;
}

type Collected = Omit<DataImpact, "hidden">;

const byName = <T extends { name: string; id: string }>(a: T, b: T) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1;

/** JSON with sorted keys, so jsonb key order never reads as a change. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + stable(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}

/**
 * The preparation a table ref reads, if it is a preparation's output; its
 * id in lower case, as the database stores ids (a ref may spell a UUID in
 * upper case).
 */
function tablePreparation(ref: string): string | undefined {
  return ref.startsWith("prepared:")
    ? ref.split(":")[1]?.toLowerCase()
    : undefined;
}
/** Every preparation a table-bound widget reads: its own and its pins. */
function tablePreparations(widget: {
  table: string;
  pins?: readonly string[];
}): string[] {
  const own = tablePreparation(widget.table);
  return [...(own === undefined ? [] : [own]), ...(widget.pins ?? [])];
}

/** Preparation ids a model definition reads directly. */
function preparationsRead(definition: SemanticModelDefinition | null) {
  return (definition?.datasets ?? [])
    .filter((source) => source.startsWith("prepared:"))
    .map((source) => source.split(":")[1]!);
}

/** Measures whose draft differs from the live release; null when never published. */
function changedMeasures(model: ImpactGraph["models"][number]) {
  if (!model.released) return null;
  const draft = new Map(model.draft.measures.map((m) => [m.id, stable(m)]));
  const live = new Map(model.released.measures.map((m) => [m.id, stable(m)]));
  const changed = new Set<string>();
  for (const [id, json] of draft) if (live.get(id) !== json) changed.add(id);
  for (const id of live.keys()) if (!draft.has(id)) changed.add(id);
  return [...changed].sort();
}

/** Measures of `definition` built on any of `ids`, transitively; `ids` excluded. */
function dependentMeasures(
  definition: SemanticModelDefinition,
  ids: readonly string[],
) {
  const affected = new Set(ids);
  for (let grew = true; grew;) {
    grew = false;
    for (const measure of definition.measures)
      if (
        !affected.has(measure.id) &&
        measureDependencies(measure).some((dep) => affected.has(dep))
      ) {
        affected.add(measure.id);
        grew = true;
      }
  }
  return definition.measures.filter(
    (m) => affected.has(m.id) && !ids.includes(m.id),
  );
}

/**
 * Lists what depends on `target`. Pure: the graph is one workspace's, loaded
 * by `loadImpactGraph`; redaction by the caller's capabilities is
 * `redactDataImpact`.
 */
export function collectDataImpact(
  graph: ImpactGraph,
  target: DataImpactTarget,
): Collected {
  const preparations: Collected["preparations"] = [];
  const models: Collected["models"] = [];
  let measures: Collected["measures"] = [];
  let changedMeasureIds: string[] | null = null;
  /** Affected model id → the measure ids that matter (null: all of them). */
  const affected = new Map<string, Set<string> | null>();
  /** The preparations a preparation target reaches, itself included. */
  const reach = new Set<string>();

  if (target.kind === "preparation") {
    reach.add(target.id);
    const queue = [target.id];
    while (queue.length) {
      const current = queue.shift()!;
      for (const prep of graph.preparations)
        if (
          !reach.has(prep.id) &&
          (prep.draftReads.includes(current) ||
            prep.publishedReads.includes(current))
        ) {
          reach.add(prep.id);
          queue.push(prep.id);
        }
    }
    for (const prep of graph.preparations)
      if (prep.id !== target.id && reach.has(prep.id))
        preparations.push({ id: prep.id, name: prep.name });
    for (const model of graph.models)
      if (
        [
          ...preparationsRead(model.draft),
          ...preparationsRead(model.released),
          ...Object.keys(model.releasePins),
        ].some((id) => reach.has(id))
      ) {
        models.push({
          id: model.id,
          name: model.name,
          publishedVersion: model.publishedVersion,
          pinnedVersion: model.releasePins[target.id] ?? null,
        });
        affected.set(model.id, null);
      }
  } else {
    const model = graph.models.find((m) => m.id === target.id);
    if (model) changedMeasureIds = changedMeasures(model);
    if (target.kind === "model") affected.set(target.id, null);
    else {
      const dependents = model
        ? dependentMeasures(model.draft, target.measureIds)
        : [];
      measures = dependents.map((m) => ({
        modelId: target.id,
        id: m.id,
        name: m.name,
      }));
      affected.set(
        target.id,
        new Set([...target.measureIds, ...dependents.map((m) => m.id)]),
      );
    }
  }

  const widgets = new Map<string, Collected["dashboards"][number]["widgets"]>();
  for (const widget of graph.widgets) {
    if (!affected.has(widget.modelId)) continue;
    const ids = affected.get(widget.modelId);
    if (ids && !widget.measureIds.some((id) => ids.has(id))) continue;
    const list = widgets.get(widget.dashboardId) ?? [];
    list.push({ id: widget.id, type: widget.type, title: widget.title });
    widgets.set(widget.dashboardId, list);
  }
  // Widgets bound directly to a preparation's output (#947).
  // A pinned widget reads what its version recorded, not the current
  // graph: it depends on the target only when that version did (#947).
  const readsReached = (read: {
    table: string;
    pins?: readonly string[];
    pinned?: true;
  }) =>
    read.pinned
      ? tablePreparations(read).includes(target.id.toLowerCase())
      : tablePreparations(read).some((preparation) => reach.has(preparation));
  for (const widget of graph.tableWidgets ?? []) {
    if (!readsReached(widget)) continue;
    const list = widgets.get(widget.dashboardId) ?? [];
    list.push({ id: widget.id, type: widget.type, title: widget.title });
    widgets.set(widget.dashboardId, list);
  }
  const viaFilter = new Set<string>();
  // A filter mapping reads the model's dimensions, never a measure.
  if (target.kind !== "measure")
    for (const { dashboardId, modelId } of graph.filterModels)
      if (affected.has(modelId) && !widgets.has(dashboardId))
        viaFilter.add(dashboardId);
  for (const filter of graph.filterTables ?? [])
    if (readsReached(filter) && !widgets.has(filter.dashboardId))
      viaFilter.add(filter.dashboardId);
  const dashboards = graph.dashboards
    .filter((d) => widgets.has(d.id) || viaFilter.has(d.id))
    .map((d) => ({
      id: d.id,
      name: d.name,
      widgets: (widgets.get(d.id) ?? []).sort((a, b) =>
        byName(
          { id: a.id, name: a.title ?? "" },
          { id: b.id, name: b.title ?? "" },
        ),
      ),
      viaFilter: !widgets.has(d.id),
    }))
    .sort(byName);
  const shown = new Set(dashboards.map((d) => d.id));
  const seen = new Set<string>();
  const screens = graph.devices
    .filter(
      (d) => shown.has(d.dashboardId) && !seen.has(d.id) && seen.add(d.id),
    )
    .map((d) => ({ id: d.id, name: d.name, dashboardId: d.dashboardId }))
    .sort(byName);

  return {
    target,
    preparations: preparations.sort(byName),
    models: models.sort(byName),
    measures: measures.sort(byName),
    dashboards,
    screens,
    changedMeasureIds,
  };
}

/**
 * What uses `target` directly, from the same graph as the publish impact:
 * preparations whose draft or live version reads it, models whose draft,
 * live release or pins read it, and for a model the dashboards bound to it
 * (a widget or a shared filter mapping). Unlike `collectDataImpact` it
 * stops at the first step: these are what must go before `target` can be
 * deleted (#671). `extraDashboards` adds dashboards the graph cannot read
 * (a widget whose binding no longer parses).
 */
export function collectDataUsers(
  graph: ImpactGraph,
  target: { kind: "preparation" | "model"; id: string },
  extraDashboards: readonly string[] = [],
): Pick<DataImpact, "preparations"> & {
  models: Array<{ id: string; name: string }>;
  dashboards: Array<{ id: string; name: string }>;
} {
  const preparations =
    target.kind === "preparation"
      ? graph.preparations
          .filter(
            (prep) =>
              prep.id !== target.id &&
              (prep.draftReads.includes(target.id) ||
                prep.publishedReads.includes(target.id)),
          )
          .map(({ id, name }) => ({ id, name }))
      : [];
  const models =
    target.kind === "preparation"
      ? graph.models
          .filter((model) =>
            [
              ...preparationsRead(model.draft),
              ...preparationsRead(model.released),
              ...Object.keys(model.releasePins),
            ].includes(target.id),
          )
          .map(({ id, name }) => ({ id, name }))
      : [];
  const bound = new Set<string>(extraDashboards);
  if (target.kind === "model") {
    for (const widget of graph.widgets)
      if (widget.modelId === target.id) bound.add(widget.dashboardId);
    for (const { dashboardId, modelId } of graph.filterModels)
      if (modelId === target.id) bound.add(dashboardId);
  } else {
    // A widget or shared filter bound to one of its outputs (#947), or to
    // a pinned version of a preparation that reads it.
    for (const read of [
      ...(graph.tableWidgets ?? []),
      ...(graph.filterTables ?? []),
    ])
      if (tablePreparations(read).includes(target.id.toLowerCase()))
        bound.add(read.dashboardId);
  }
  const dashboards = graph.dashboards
    .filter((d) => bound.has(d.id))
    .map(({ id, name }) => ({ id, name }));
  return {
    preparations: preparations.sort(byName),
    models: models.sort(byName),
    dashboards: dashboards.sort(byName),
  };
}

/**
 * What depends on several targets published in one step (#783), as one
 * impact: each dependent once, without the targets themselves (`own`, what
 * is being published), dashboards with their widgets merged. The target
 * named is a model one when the batch publishes a model (its screens
 * change at once), else a preparation one. Redact the result once.
 */
export function mergeDataImpacts(
  impacts: readonly Collected[],
  own: ReadonlySet<string>,
): Collected {
  if (!impacts.length) throw new Error("no impacts to merge");
  const unique = <T>(items: T[], key: (item: T) => string) => [
    ...new Map(items.map((item) => [key(item), item])).values(),
  ];
  const dashboards = new Map<string, Collected["dashboards"][number]>();
  for (const dashboard of impacts.flatMap((impact) => impact.dashboards)) {
    const known = dashboards.get(dashboard.id);
    dashboards.set(
      dashboard.id,
      known
        ? {
            ...known,
            widgets: unique(
              [...known.widgets, ...dashboard.widgets],
              (widget) => widget.id,
            ),
            viaFilter: known.viaFilter && dashboard.viaFilter,
          }
        : dashboard,
    );
  }
  const changed = impacts.flatMap((impact) => impact.changedMeasureIds ?? []);
  return {
    // A preparation-only batch keeps its "until the model is published
    // again" note; a batch that publishes a model changes its dashboards
    // and screens at once, so it is named by a model (no such note).
    target: (
      impacts.find((impact) => impact.target.kind !== "preparation") ??
      impacts[0]!
    ).target,
    preparations: unique(
      impacts.flatMap((impact) => impact.preparations),
      (p) => p.id,
    )
      .filter((p) => !own.has(p.id))
      .sort(byName),
    models: unique(
      impacts.flatMap((impact) => impact.models),
      (m) => m.id,
    )
      .filter((m) => !own.has(m.id))
      .sort(byName),
    measures: unique(
      impacts.flatMap((impact) => impact.measures),
      (m) => `${m.modelId}:${m.id}`,
    ),
    dashboards: [...dashboards.values()].sort(byName),
    screens: unique(
      impacts.flatMap((impact) => impact.screens),
      (s) => s.id,
    ).sort(byName),
    changedMeasureIds: impacts.some(
      (impact) => impact.changedMeasureIds !== null,
    )
      ? [...new Set(changed)]
      : null,
  };
}

/** What reads some stored datasets (#964), before they are turned off. */
export type SourceDatasetImpact = Omit<
  Collected,
  "target" | "measures" | "changedMeasureIds"
>;

/**
 * What reads the stored datasets `datasetIds` (#964): the preparations
 * and models that read one, and the dashboards whose widgets or shared
 * filters do. Pure, like `collectDataImpact`.
 *
 * A consumer pinned to a preparation version (a published preparation, a
 * model release, a pinned widget) reads what that version and its pins
 * read, never the preparation's latest graph (#1023): it is listed when
 * one of those versions read a dataset, and only then. Unpinned readers
 * (drafts, unpinned widgets and filters) follow the preparations whose
 * current graphs read one.
 */
export function collectSourceDatasetImpact(
  graph: ImpactGraph,
  datasetIds: readonly string[],
): SourceDatasetImpact {
  const ids = new Set(datasetIds.map((id) => id.toLowerCase()));
  const reads = (sources: readonly string[] | undefined) =>
    (sources ?? []).some((source) => ids.has(source.toLowerCase()));
  // Pins are transitive: a version's own pins are among them.
  const readsPinned = (pins: Record<string, number> | undefined) =>
    Object.entries(pins ?? {}).some(([preparation, version]) =>
      reads(
        graph.versionSourceReads?.[`${preparation.toLowerCase()}@${version}`],
      ),
    );
  // Preparations whose current graphs read a dataset: directly, through a
  // pinned version, or through a draft's unpinned read of another one.
  const reach = new Set(
    graph.preparations
      .filter(
        (prep) => reads(prep.sourceReads) || readsPinned(prep.publishedPins),
      )
      .map((prep) => prep.id.toLowerCase()),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const prep of graph.preparations)
      if (
        !reach.has(prep.id.toLowerCase()) &&
        prep.draftReads.some((id) => reach.has(id.toLowerCase()))
      ) {
        reach.add(prep.id.toLowerCase());
        grew = true;
      }
  }
  const preparations = graph.preparations.filter((prep) =>
    reach.has(prep.id.toLowerCase()),
  );
  // A release reads its preparations at its pins; a draft reads them as
  // they are now.
  const models = graph.models.filter(
    (model) =>
      reads(model.draft.datasets) ||
      reads(model.released?.datasets) ||
      readsPinned(model.releasePins) ||
      preparationsRead(model.draft).some((id) => reach.has(id.toLowerCase())),
  );
  // Dashboards and screens show the live release (#1023): what it reads
  // itself and through its pins, never what only the draft reads.
  const affected = new Set(
    models
      .filter(
        (model) =>
          reads(model.released?.datasets) || readsPinned(model.releasePins),
      )
      .map((model) => model.id),
  );
  const publishedReach = new Set(
    graph.preparations
      .filter(
        (prep) =>
          reads(prep.publishedSourceReads ?? prep.sourceReads) ||
          readsPinned(prep.publishedPins),
      )
      .map((prep) => prep.id.toLowerCase()),
  );
  const readsTable = (read: {
    table: string;
    pinned?: true;
    pinnedVersions?: Record<string, number>;
  }) => {
    if (ids.has(read.table.toLowerCase())) return true;
    if (read.pinned) return readsPinned(read.pinnedVersions);
    // Unpinned, it reads the latest published version and its pins
    // (#1023), not a draft.
    const preparation = tablePreparation(read.table);
    return preparation !== undefined && publishedReach.has(preparation);
  };
  const dashboards = new Map<string, Collected["dashboards"][number]>();
  const show = (
    dashboardId: string,
    widget?: { id: string; type: string; title: string | null },
  ) => {
    const known = graph.dashboards.find((d) => d.id === dashboardId);
    if (!known) return;
    const entry = dashboards.get(dashboardId) ?? {
      id: known.id,
      name: known.name,
      widgets: [],
      viaFilter: true,
    };
    if (widget && !entry.widgets.some((w) => w.id === widget.id))
      entry.widgets = [...entry.widgets, widget];
    if (widget) entry.viaFilter = false;
    dashboards.set(dashboardId, entry);
  };
  for (const widget of graph.widgets)
    if (affected.has(widget.modelId))
      show(widget.dashboardId, {
        id: widget.id,
        type: widget.type,
        title: widget.title,
      });
  for (const widget of graph.tableWidgets ?? [])
    if (readsTable(widget))
      show(widget.dashboardId, {
        id: widget.id,
        type: widget.type,
        title: widget.title,
      });
  for (const { dashboardId, modelId } of graph.filterModels)
    if (affected.has(modelId)) show(dashboardId);
  for (const filter of graph.filterTables ?? [])
    if (readsTable(filter)) show(filter.dashboardId);
  const shown = [...dashboards.values()]
    .map((dashboard) => ({
      ...dashboard,
      widgets: [...dashboard.widgets].sort((a, b) =>
        byName(
          { id: a.id, name: a.title ?? "" },
          { id: b.id, name: b.title ?? "" },
        ),
      ),
    }))
    .sort(byName);
  const visible = new Set(shown.map((d) => d.id));
  const seen = new Set<string>();
  const screens = graph.devices
    .filter(
      (d) => visible.has(d.dashboardId) && !seen.has(d.id) && seen.add(d.id),
    )
    .map((d) => ({ id: d.id, name: d.name, dashboardId: d.dashboardId }))
    .sort(byName);
  return {
    preparations: preparations
      .map(({ id, name }) => ({ id, name }))
      .sort(byName),
    models: models
      .map((model) => ({
        id: model.id,
        name: model.name,
        publishedVersion: model.publishedVersion,
        pinnedVersion: null,
      }))
      .sort(byName),
    dashboards: shown,
    screens,
  };
}

/** `redactDataImpact` for a dataset impact (#964). */
export function redactSourceDatasetImpact(
  impact: SourceDatasetImpact,
  may: { data: boolean; dashboards: boolean; screens: boolean },
): SourceDatasetImpact & { hidden: DataImpact["hidden"] } {
  const screens = may.screens && may.dashboards;
  return {
    preparations: may.data ? impact.preparations : [],
    models: may.data ? impact.models : [],
    dashboards: may.dashboards ? impact.dashboards : [],
    screens: screens ? impact.screens : [],
    hidden: {
      preparations: may.data ? 0 : impact.preparations.length,
      models: may.data ? 0 : impact.models.length,
      dashboards: may.dashboards ? 0 : impact.dashboards.length,
      screens: screens ? 0 : impact.screens.length,
    },
  };
}

/** Empties the lists the caller may not open, counting them in `hidden` instead. */
export function redactDataImpact(
  impact: Collected,
  may: { data: boolean; dashboards: boolean; screens: boolean },
): DataImpact {
  // A screen names the dashboard it shows, so screens are only named
  // when the caller may also see dashboards.
  const screens = may.screens && may.dashboards;
  return {
    ...impact,
    preparations: may.data ? impact.preparations : [],
    models: may.data ? impact.models : [],
    measures: may.data ? impact.measures : [],
    dashboards: may.dashboards ? impact.dashboards : [],
    screens: screens ? impact.screens : [],
    hidden: {
      preparations: may.data ? 0 : impact.preparations.length,
      models: may.data ? 0 : impact.models.length,
      dashboards: may.dashboards ? 0 : impact.dashboards.length,
      screens: screens ? 0 : impact.screens.length,
    },
  };
}

const EMPTY_DEFINITION: SemanticModelDefinition = {
  version: 1,
  datasets: [],
  relationships: [],
  dimensions: [],
  measures: [],
};

/** Preparation ids in a `dependencies` jsonb (`{ prepared: { <id>: version } }`). */
function pins(dependencies: unknown): Record<string, number> {
  const prepared = (dependencies as { prepared?: unknown } | null)?.prepared;
  if (!prepared || typeof prepared !== "object") return {};
  return Object.fromEntries(
    Object.entries(prepared).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number",
    ),
  );
}

/**
 * The table a widget reads directly: a table-bound measure widget's
 * (#947) or a rows widget's on a table (#948).
 */
function boundTableOf(
  type: string,
  binding: unknown,
): { ref: string; version?: number } | undefined {
  if (type === "measure") {
    const parsed = measureWidgetBindingSchema.safeParse(binding);
    return parsed.success && isTableBinding(parsed.data)
      ? parsed.data.table
      : undefined;
  }
  if (type === "rows") {
    const source =
      storedRowsWidgetBindingSchema.safeParse(binding).data?.source;
    return source && "table" in source ? source.table : undefined;
  }
  return undefined;
}

/** The measure ids a model-bound widget reads; null when its binding is unreadable. */
function widgetMeasures(type: string, binding: unknown): string[] | null {
  // A latest-items widget (#810) reads the model's dimensions and rows, no
  // measure: listed for its model and what the model reads, never for a
  // measure target.
  if (type === "items")
    return itemsWidgetBindingSchema.safeParse(binding).success ? [] : null;
  // A state widget (#875) likewise reads dimensions only.
  if (type === "state")
    return stateWidgetBindingSchema.safeParse(binding).success ? [] : null;
  // A rows widget (#948) likewise: its columns are dimensions.
  if (type === "rows")
    return storedRowsWidgetBindingSchema.safeParse(binding).success ? [] : null;
  if (type === "compare") {
    const parsed = compareMeasureBindingSchema.safeParse(binding);
    return parsed.success ? Object.values(parsed.data.measureIds) : null;
  }
  const parsed = measureWidgetBindingSchema.safeParse(binding);
  return parsed.success ? measureQueryBinding(parsed.data).measureIds : null;
}

/**
 * Reads one workspace's impact graph. Runs inside `withWorkspace` (RLS) and
 * still names the workspace on every table it reads.
 */
export async function loadImpactGraph(
  tx: Transaction,
  workspaceId: string,
): Promise<ImpactGraph> {
  const prep = schema.dataPreparations,
    prepVersion = schema.dataPreparationVersions,
    model = schema.dataModels,
    release = schema.dataModelReleases,
    widget = schema.dashboardWidgets,
    dashboard = schema.dashboards,
    device = schema.devices;
  const preparationRows = await tx
    .select({
      id: prep.id,
      name: prep.name,
      graph: prep.graph,
      dependencies: prepVersion.dependencies,
      publishedGraph: prepVersion.graph,
    })
    .from(prep)
    .leftJoin(
      prepVersion,
      and(
        eq(prepVersion.workspaceId, workspaceId),
        eq(prepVersion.preparationId, prep.id),
        eq(prepVersion.version, prep.publishedVersion),
      ),
    )
    .where(eq(prep.workspaceId, workspaceId));
  const modelRows = await tx
    .select({
      id: model.id,
      name: model.name,
      definition: model.definition,
      publishedVersion: model.publishedVersion,
      released: release.definition,
      dependencies: release.dependencies,
    })
    .from(model)
    .leftJoin(
      release,
      and(
        eq(release.workspaceId, workspaceId),
        eq(release.modelId, model.id),
        eq(release.version, model.publishedVersion),
      ),
    )
    .where(eq(model.workspaceId, workspaceId));
  const widgetRows = await tx
    .select({
      id: widget.id,
      dashboardId: widget.dashboardId,
      type: widget.type,
      title: widget.title,
      modelId: widget.modelId,
      binding: widget.modelBinding,
    })
    .from(widget)
    .where(
      and(
        eq(widget.workspaceId, workspaceId),
        // A measure widget bound to a table has no model (#947), nor
        // does a rows widget on a table (#948).
        or(
          isNotNull(widget.modelId),
          eq(widget.type, "measure"),
          eq(widget.type, "rows"),
        ),
      ),
    );
  const dashboardRows = await tx
    .select({
      id: dashboard.id,
      name: dashboard.name,
      dataFilters: dashboard.dataFilters,
    })
    .from(dashboard)
    .where(eq(dashboard.workspaceId, workspaceId));
  const deviceRows = await tx
    .select({
      id: device.id,
      name: device.name,
      dashboardId: device.dashboardId,
    })
    .from(device)
    .where(
      and(
        eq(device.workspaceId, workspaceId),
        isNull(device.revokedAt),
        isNotNull(device.dashboardId),
      ),
    );
  // Table-bound widgets (#947), with the pins of a pinned preparation
  // version: deleting a preparation it depends on would break them.
  const bound = widgetRows.flatMap((row) => {
    if (row.modelId) return [];
    const table = boundTableOf(row.type, row.binding);
    if (!table) return [];
    const { ref, version } = table;
    const preparation =
      tableBindingRefKind(ref) === "prepared"
        ? tablePreparation(ref)
        : undefined;
    return [
      {
        row,
        ref,
        pin:
          preparation && version !== undefined
            ? { preparation, version }
            : undefined,
      },
    ];
  });
  // The pinned versions' own pins, each distinct version once, in one
  // workspace-scoped query.
  const pinned = [
    ...new Map(
      bound.flatMap(({ pin }) =>
        pin ? [[`${pin.preparation}@${pin.version}`, pin] as const] : [],
      ),
    ).values(),
  ];
  const versionPins = new Map(
    (pinned.length
      ? await tx
          .select({
            preparationId: prepVersion.preparationId,
            version: prepVersion.version,
            dependencies: prepVersion.dependencies,
          })
          .from(prepVersion)
          .where(
            and(
              eq(prepVersion.workspaceId, workspaceId),
              or(
                ...pinned.map((pin) =>
                  and(
                    eq(prepVersion.preparationId, pin.preparation),
                    eq(prepVersion.version, pin.version),
                  ),
                ),
              ),
            ),
          )
      : []
    ).map((row) => [
      `${row.preparationId.toLowerCase()}@${row.version}`,
      Object.fromEntries(
        Object.entries(pins(row.dependencies)).map(([id, version]) => [
          id.toLowerCase(),
          version,
        ]),
      ),
    ]),
  );
  const tableWidgets: NonNullable<ImpactGraph["tableWidgets"]> = bound.map(
    ({ row, ref, pin }) => {
      const versionDeps = pin
        ? (versionPins.get(`${pin.preparation}@${pin.version}`) ?? {})
        : {};
      const reads = Object.keys(versionDeps);
      return {
        id: row.id,
        dashboardId: row.dashboardId,
        type: row.type,
        title: row.title,
        table: ref,
        ...(reads.length ? { pins: reads } : {}),
        ...(pin
          ? {
              pinned: true as const,
              pinnedVersions: {
                ...versionDeps,
                [pin.preparation]: pin.version,
              },
            }
          : {}),
      };
    },
  );
  // The graphs of every pinned preparation version (#964), in one
  // workspace-scoped query: what each read directly.
  const pinnedPairs = new Map<
    string,
    { preparation: string; version: number }
  >();
  const addPins = (map: Record<string, number> | undefined) => {
    for (const [preparation, version] of Object.entries(map ?? {}))
      pinnedPairs.set(`${preparation.toLowerCase()}@${version}`, {
        preparation: preparation.toLowerCase(),
        version,
      });
  };
  for (const row of preparationRows) addPins(pins(row.dependencies));
  for (const row of modelRows) addPins(pins(row.dependencies));
  for (const widget of tableWidgets) addPins(widget.pinnedVersions);
  const pairs = [...pinnedPairs.values()];
  const versionSourceReads = Object.fromEntries(
    (pairs.length
      ? await tx
          .select({
            preparationId: prepVersion.preparationId,
            version: prepVersion.version,
            graph: prepVersion.graph,
          })
          .from(prepVersion)
          .where(
            and(
              eq(prepVersion.workspaceId, workspaceId),
              or(
                ...pairs.map((pair) =>
                  and(
                    eq(prepVersion.preparationId, pair.preparation),
                    eq(prepVersion.version, pair.version),
                  ),
                ),
              ),
            ),
          )
      : []
    ).map((row) => {
      const parsed = preparationGraphSchema.safeParse(row.graph);
      return [
        `${row.preparationId.toLowerCase()}@${row.version}`,
        parsed.success
          ? parsed.data.nodes.flatMap((node) =>
              node.type === "source" &&
              tableBindingRefKind(node.datasetId) === "dataset"
                ? [node.datasetId.toLowerCase()]
                : [],
            )
          : [],
      ];
    }),
  );
  return {
    versionSourceReads,
    preparations: preparationRows.map((row) => {
      const graph = preparationGraphSchema.safeParse(row.graph);
      const published =
        row.publishedGraph === null
          ? null
          : preparationGraphSchema.safeParse(row.publishedGraph);
      return {
        id: row.id,
        name: row.name,
        publishedSourceReads: published?.success
          ? [
              ...new Set(
                published.data.nodes.flatMap((node) =>
                  node.type === "source" &&
                  tableBindingRefKind(node.datasetId) === "dataset"
                    ? [node.datasetId.toLowerCase()]
                    : [],
                ),
              ),
            ]
          : [],
        sourceReads: [
          ...new Set(
            [graph, published].flatMap((parsed) =>
              parsed?.success
                ? parsed.data.nodes.flatMap((node) =>
                    node.type === "source" &&
                    tableBindingRefKind(node.datasetId) === "dataset"
                      ? [node.datasetId.toLowerCase()]
                      : [],
                  )
                : [],
            ),
          ),
        ],
        draftReads: graph.success
          ? graph.data.nodes.flatMap((node) =>
              node.type === "source" && node.datasetId.startsWith("prepared:")
                ? [node.datasetId.split(":")[1]!]
                : [],
            )
          : [],
        publishedReads: Object.keys(pins(row.dependencies)),
        publishedPins: pins(row.dependencies),
      };
    }),
    models: modelRows.flatMap((row) => {
      const draft = semanticModelDefinitionSchema.safeParse(row.definition);
      const released =
        row.released === null
          ? null
          : semanticModelDefinitionSchema.safeParse(row.released);
      const live = released?.success ? released.data : null;
      return [
        {
          id: row.id,
          name: row.name,
          publishedVersion: row.publishedVersion,
          // A draft that no longer parses still leaves the live release
          // (and its pins) in force: read the release in its place.
          draft: draft.success ? draft.data : (live ?? EMPTY_DEFINITION),
          released: live,
          releasePins: pins(row.dependencies),
        },
      ];
    }),
    widgets: widgetRows.flatMap((row) => {
      const measureIds = widgetMeasures(row.type, row.binding);
      return measureIds && row.modelId
        ? [
            {
              id: row.id,
              dashboardId: row.dashboardId,
              type: row.type,
              title: row.title,
              modelId: row.modelId,
              measureIds,
            },
          ]
        : [];
    }),
    tableWidgets,
    filterTables: dashboardRows.flatMap((row) => {
      const filters = dashboardDataFiltersSchema.safeParse(row.dataFilters);
      return filters.success
        ? filters.data.flatMap((filter) =>
            filter.mappings.flatMap((mapping) =>
              "table" in mapping
                ? [{ dashboardId: row.id, table: mapping.table }]
                : [],
            ),
          )
        : [];
    }),
    filterModels: dashboardRows.flatMap((row) => {
      const filters = dashboardDataFiltersSchema.safeParse(row.dataFilters);
      return filters.success
        ? filters.data.flatMap((filter) =>
            filter.mappings.flatMap((mapping) =>
              "modelId" in mapping
                ? [{ dashboardId: row.id, modelId: mapping.modelId }]
                : [],
            ),
          )
        : [];
    }),
    dashboards: dashboardRows.map(({ id, name }) => ({ id, name })),
    devices: deviceRows.flatMap((row) =>
      row.dashboardId
        ? [{ id: row.id, name: row.name, dashboardId: row.dashboardId }]
        : [],
    ),
  };
}
