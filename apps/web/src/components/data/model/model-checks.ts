import {
  aggregateAcceptsField,
  type DataField,
  type ModelRelationship,
  type SemanticModelDefinition,
} from "@netrics/domain";
import type { DataImpact } from "@netrics/contracts";

/** The left pane's tabs, in order. */
export const MODEL_TABS = [
  "tables",
  "relationships",
  "measures",
  "dimensions",
] as const;
export type ModelTab = (typeof MODEL_TABS)[number];

/**
 * The tab a model opens on: a model without tables starts where they are
 * chosen; one with tables at its measures, what is edited most.
 */
export function initialModelTab(
  definition: Pick<SemanticModelDefinition, "datasets">,
): ModelTab {
  return definition.datasets.length ? "measures" : "tables";
}

/** What reads a table of the model, which keeps it from being removed. */
export function tableUses(
  definition: SemanticModelDefinition,
  datasetId: string,
): { relationships: number; dimensions: number; measures: number } {
  return {
    relationships: definition.relationships.filter(
      (r) => r.from.datasetId === datasetId || r.to.datasetId === datasetId,
    ).length,
    dimensions: definition.dimensions.filter((d) => d.datasetId === datasetId)
      .length,
    measures: definition.measures.filter(
      (m) => m.kind === "aggregate" && m.datasetId === datasetId,
    ).length,
  };
}

type FieldsFor = (datasetId: string) => readonly DataField[];

/** Whether `fieldId` is a column of a chosen, known table. */
function knownColumn(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  datasetId: string,
  fieldId: string | undefined,
): boolean {
  return (
    !!fieldId &&
    definition.datasets.includes(datasetId) &&
    fieldsFor(datasetId).some((f) => f.id === fieldId)
  );
}

/** Both ends name a column of a chosen table. */
export function relationshipComplete(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  r: ModelRelationship,
): boolean {
  return (
    knownColumn(definition, fieldsFor, r.from.datasetId, r.from.fieldId) &&
    knownColumn(definition, fieldsFor, r.to.datasetId, r.to.fieldId)
  );
}

/**
 * The tabs that hold something to fix before the model can publish: a
 * chosen table missing from the catalog, a relationship or a dimension
 * without its columns, a measure without a name, a column its
 * aggregation cannot read (#631), a missing base or date, or the
 * expression that failed to resolve (`problemKey`, `<measureId>:…`).
 */
export function modelTabProblems(
  definition: SemanticModelDefinition,
  known: ReadonlySet<string>,
  fieldsFor: FieldsFor,
  problemKey: string | null = null,
): Set<ModelTab> {
  const tabs = new Set<ModelTab>();
  if (definition.datasets.some((id) => !known.has(id))) tabs.add("tables");
  if (
    definition.relationships.some(
      (r) => !relationshipComplete(definition, fieldsFor, r),
    )
  )
    tabs.add("relationships");
  if (
    definition.dimensions.some(
      (d) =>
        !d.name.trim() ||
        !knownColumn(definition, fieldsFor, d.datasetId, d.fieldId),
    )
  )
    tabs.add("dimensions");
  const dimensions = new Set(definition.dimensions.map((d) => d.id));
  const measures = new Set(definition.measures.map((m) => m.id));
  if (
    definition.measures.some((m) => {
      if (!m.name.trim() || problemKey?.startsWith(m.id + ":")) return true;
      if (m.kind === "aggregate") {
        const { op, fieldId, orderBy } = m.aggregate;
        if (!definition.datasets.includes(m.datasetId)) return true;
        const fields = fieldsFor(m.datasetId);
        const field = fields.find((f) => f.id === fieldId);
        if (fieldId ? !field : op !== "count") return true;
        if (field && !aggregateAcceptsField(op, field.type)) return true;
        return op === "last" && !fields.some((f) => f.id === orderBy);
      }
      if (m.kind === "rolling" || m.kind === "period_offset")
        return (
          !measures.has(m.baseMeasureId) || !dimensions.has(m.timeDimensionId)
        );
      return false;
    })
  )
    tabs.add("measures");
  return tabs;
}

/**
 * A publish that changes what people see: a dashboard or a screen reads
 * the model (named or hidden from the caller). Only such a publish asks
 * first; one nothing reads publishes at once.
 */
export function breakingImpact(impact: DataImpact): boolean {
  return (
    impact.dashboards.length +
      impact.screens.length +
      impact.hidden.dashboards +
      impact.hidden.screens >
    0
  );
}
