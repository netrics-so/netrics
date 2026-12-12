import {
  aggregateAcceptsField,
  measureDependencies,
  MODEL_WINDOW_LIMITS,
  parseDataFormula,
  type DataExpression,
  type DataField,
  type ModelDimension,
  type ModelMeasure,
  type SemanticModelDefinition,
} from "@netrics/domain";
import { isWindowedMeasure } from "@/lib/model-measures";

/*
 * The model's measures and dimensions one at a time: what keeps one from
 * working (at which of its fields), what reads it, and how the editor
 * opens. Pure, so the tab marks, the list's status, the flyout's field
 * errors and the check before Save, Preview and Publish agree.
 */

type FieldsFor = (datasetId: string) => readonly DataField[];

/** A field of a measure's or a dimension's form. */
export type ItemField =
  | "name"
  | "table"
  | "field"
  | "orderBy"
  | "base"
  | "timeDimension"
  | "length"
  | "label";

/** What is wrong, in words the form and the list say (`modelEditor.problems.<code>`). */
export type ItemProblemCode =
  | "name"
  | "tableNotInModel"
  | "tableUnavailable"
  | "columnRequired"
  | "columnGone"
  | "columnUnfit"
  | "snapshotRequired"
  | "baseRequired"
  | "timeRequired"
  | "lengthInvalid"
  | "labelGone";

export type ItemProblem = {
  field: ItemField;
  code: ItemProblemCode;
  /**
   * "incomplete": something is still to be chosen or typed; "error": a
   * choice that no longer works (gone, of the wrong type, too long).
   */
  kind: "incomplete" | "error";
  /** The server refuses it on save too, not only in a preview or publish. */
  save: boolean;
};

const incomplete = (
  field: ItemField,
  code: ItemProblemCode,
  save = false,
): ItemProblem => ({ field, code, kind: "incomplete", save });
const error = (
  field: ItemField,
  code: ItemProblemCode,
  save = false,
): ItemProblem => ({ field, code, kind: "error", save });

/**
 * What is wrong with an item's table: not (any more) among the model's
 * tables, or chosen but gone from the catalog; null when it is fine.
 */
const tableProblem = (
  definition: SemanticModelDefinition,
  known: ReadonlySet<string>,
  datasetId: string,
): ItemProblem | null =>
  !definition.datasets.includes(datasetId)
    ? error("table", "tableNotInModel")
    : !known.has(datasetId)
      ? error("table", "tableUnavailable")
      : null;

/** What keeps a measure from working, field by field, in form order. */
export function measureProblems(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  known: ReadonlySet<string>,
  measure: ModelMeasure,
): ItemProblem[] {
  const problems: ItemProblem[] = [];
  // The contract takes any non-empty name; a blank one marks the tab.
  if (!measure.name.trim())
    problems.push(incomplete("name", "name", measure.name === ""));
  if (measure.kind === "aggregate") {
    const table = tableProblem(definition, known, measure.datasetId);
    if (table) {
      problems.push(table);
      return problems;
    }
    const { op, fieldId, orderBy } = measure.aggregate;
    const fields = fieldsFor(measure.datasetId);
    const field = fields.find((f) => f.id === fieldId);
    if (fieldId && !field) problems.push(error("field", "columnGone"));
    else if (!fieldId && op !== "count")
      problems.push(incomplete("field", "columnRequired"));
    else if (field && !aggregateAcceptsField(op, field.type))
      problems.push(error("field", "columnUnfit"));
    if (op === "last" && !fields.some((f) => f.id === orderBy))
      problems.push(
        orderBy
          ? error("orderBy", "columnGone")
          : incomplete("orderBy", "snapshotRequired"),
      );
  } else if (isWindowedMeasure(measure)) {
    if (!definition.measures.some((m) => m.id === measure.baseMeasureId))
      problems.push(
        incomplete("base", "baseRequired", measure.baseMeasureId === ""),
      );
    if (!definition.dimensions.some((d) => d.id === measure.timeDimensionId))
      problems.push(
        incomplete(
          "timeDimension",
          "timeRequired",
          measure.timeDimensionId === "",
        ),
      );
    const span = measure.kind === "rolling" ? measure.window : measure.offset;
    if (span.length > MODEL_WINDOW_LIMITS[span.unit])
      problems.push(error("length", "lengthInvalid", true));
  }
  return problems;
}

/** What keeps a dimension from working, field by field, in form order. */
export function dimensionProblems(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  known: ReadonlySet<string>,
  dimension: ModelDimension,
): ItemProblem[] {
  const problems: ItemProblem[] = [];
  if (!dimension.name.trim())
    problems.push(incomplete("name", "name", dimension.name === ""));
  const table = tableProblem(definition, known, dimension.datasetId);
  if (table) {
    problems.push(table);
    return problems;
  }
  const fields = fieldsFor(dimension.datasetId);
  if (!dimension.fieldId)
    problems.push(incomplete("field", "columnRequired", true));
  else if (!fields.some((f) => f.id === dimension.fieldId))
    problems.push(error("field", "columnGone"));
  if (
    dimension.labelFieldId &&
    !fields.some((f) => f.id === dimension.labelFieldId)
  )
    problems.push(error("label", "labelGone"));
  return problems;
}

/** A measure or a dimension of the model, as the editor opens one. */
export type ItemRef = { kind: "measure" | "dimension"; id: string };

/**
 * The first measure, then dimension, the server would refuse: on save
 * only what the contract refuses (an empty name, an empty column, base or
 * date, a window too long), in a preview or publish ("query") anything
 * that keeps it from working.
 */
export function unsendableItem(
  definition: SemanticModelDefinition,
  fieldsFor: FieldsFor,
  known: ReadonlySet<string>,
  sending: "save" | "query",
): ItemRef | undefined {
  const refused = (problems: ItemProblem[]) =>
    problems.some((p) => sending === "query" || p.save);
  const measure = definition.measures.find((m) =>
    refused(measureProblems(definition, fieldsFor, known, m)),
  );
  if (measure) return { kind: "measure", id: measure.id };
  const dimension = definition.dimensions.find((d) =>
    refused(dimensionProblems(definition, fieldsFor, known, d)),
  );
  return dimension ? { kind: "dimension", id: dimension.id } : undefined;
}

/** Whether an expression names the field (here: dimension) `id`. */
function references(expression: DataExpression, id: string): boolean {
  if (expression.kind === "field") return expression.fieldId === id;
  return expression.kind === "call"
    ? expression.args.some((arg) => references(arg, id))
    : false;
}

/** The measures that read `id`: as a window's base or in a formula. */
export function measureUses(
  definition: SemanticModelDefinition,
  id: string,
): ModelMeasure[] {
  return definition.measures.filter((measure) => {
    if (measure.id === id) return false;
    try {
      return measureDependencies(measure).includes(id);
    } catch {
      return false;
    }
  });
}

/**
 * What reads a dimension: the windows it dates (`measures`), the measures
 * that keep it separate (`scoped`), and whether the preview's shared
 * filter names it (a filter that does not parse names nothing).
 */
export function dimensionUses(
  definition: SemanticModelDefinition,
  id: string,
  filterText: string,
): {
  measures: ModelMeasure[];
  scoped: ModelMeasure[];
  sharedFilter: boolean;
} {
  let sharedFilter = false;
  if (filterText.trim())
    try {
      sharedFilter = references(
        parseDataFormula(filterText, definition.dimensions),
        id,
      );
    } catch {
      sharedFilter = false;
    }
  return {
    measures: definition.measures.filter(
      (m) => isWindowedMeasure(m) && m.timeDimensionId === id,
    ),
    scoped: definition.measures.filter((m) =>
      m.requiredDimensions?.includes(id),
    ),
    sharedFilter,
  };
}
