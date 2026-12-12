import {
  aggregateAcceptsField,
  type DataField,
  type ModelRelationship,
  type SemanticModelDefinition,
} from "@netrics/domain";

/** The left pane's tabs, in order. */
export const MODEL_TABS = [
  "tables",
  "relationships",
  "measures",
  "dimensions",
] as const;
export type ModelTab = (typeof MODEL_TABS)[number];

/**
 * The tab a model opens on: Tables, where a model starts. (Measures,
 * edited most, keeps its legacy body until Task 31, which revisits this.)
 */
export function initialModelTab(): ModelTab {
  return "tables";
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

/**
 * What keeps a relationship from joining, per end: "missing" (no column
 * of a chosen table) or, for the matching column, "type" (its type
 * differs from the column in this data's). Empty when it is complete.
 */
export function relationshipProblems(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  r: ModelRelationship,
): { from?: "missing"; to?: "missing" | "type" } {
  const from = knownColumn(
    definition,
    fieldsFor,
    r.from.datasetId,
    r.from.fieldId,
  )
    ? undefined
    : ("missing" as const);
  const to = knownColumn(definition, fieldsFor, r.to.datasetId, r.to.fieldId)
    ? undefined
    : ("missing" as const);
  const type = (end: ModelRelationship["from"]) =>
    fieldsFor(end.datasetId).find((f) => f.id === end.fieldId)?.type;
  return {
    ...(from ? { from } : {}),
    ...(to
      ? { to }
      : !from && type(r.from) !== type(r.to)
        ? { to: "type" as const }
        : {}),
  };
}

/** Both ends name a column of a chosen table, of the same type. */
export function relationshipComplete(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  r: ModelRelationship,
): boolean {
  const problems = relationshipProblems(definition, fieldsFor, r);
  return !problems.from && !problems.to;
}

/**
 * The first relationship the server would refuse: a draft is saved with
 * every key chosen (a column gone or of another type is stored, and
 * refused only by a preview or a publish, "query"), so Save stops only
 * at an empty key.
 */
export function unsendableRelationship(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  sending: "save" | "query",
): ModelRelationship | undefined {
  return definition.relationships.find((r) =>
    sending === "save"
      ? !r.from.fieldId || !r.to.fieldId
      : !relationshipComplete(definition, fieldsFor, r),
  );
}

/**
 * The tabs that hold something to fix before the model can publish: a
 * chosen table missing from the catalog, a relationship without its
 * columns or with columns of two types, a dimension without its column, a measure without a name, a column its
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
