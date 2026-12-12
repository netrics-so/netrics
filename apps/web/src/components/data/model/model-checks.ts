import type {
  DataField,
  ModelRelationship,
  SemanticModelDefinition,
} from "@netrics/domain";
import { dimensionProblems, measureProblems } from "./model-items";

/** The left pane's tabs, in order. */
export const MODEL_TABS = [
  "tables",
  "relationships",
  "measures",
  "dimensions",
] as const;
export type ModelTab = (typeof MODEL_TABS)[number];

/**
 * The tab a model opens on: a `?tab=` deep link, else the first tab that
 * holds something to fix, else Measures for a model that has measures
 * (edited most), else Tables, where a model starts.
 */
export function initialModelTab({
  linked,
  problems,
  measures,
}: {
  linked: string | null;
  problems: ReadonlySet<ModelTab>;
  measures: number;
}): ModelTab {
  const deep = MODEL_TABS.find((tab) => tab === linked);
  if (deep) return deep;
  const marked = MODEL_TABS.find((tab) => problems.has(tab));
  if (marked) return marked;
  return measures ? "measures" : "tables";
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
 * columns or with columns of two types, a measure or a dimension with a
 * problem (`measureProblems`, `dimensionProblems`: a blank name, a
 * column gone or that its aggregation cannot read (#631), a missing base
 * or date), or the expression that failed to resolve (`problemKey`,
 * `<measureId>:…`).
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
    definition.measures.some(
      (m) =>
        problemKey?.startsWith(m.id + ":") ||
        measureProblems(definition, fieldsFor, known, m).length > 0,
    )
  )
    tabs.add("measures");
  if (
    definition.dimensions.some(
      (d) => dimensionProblems(definition, fieldsFor, known, d).length > 0,
    )
  )
    tabs.add("dimensions");
  return tabs;
}
