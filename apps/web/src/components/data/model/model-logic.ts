import { recordChange, type EditHistory } from "@/lib/edit-history";
import {
  canonicalJson,
  missingModelMeasureScope,
  parseDataFormula,
  type DataExpression,
  type DataField,
  type SemanticModelDefinition,
  type ModelMeasure,
  type ModelDimension,
} from "@netrics/domain";
import { ApiError } from "@/lib/api";
import { readDataImpact, type ModelDraft } from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { previewFailureKey } from "@/lib/model-measures";
import type { ImpactCheck } from "../publish-impact-dialog";
import {
  resolveExpressionDraft,
  type ExpressionDraft,
} from "@/lib/expression-draft";

/**
 * What undo and redo restore: the definition and the expression drafts not
 * yet resolved into it, keyed `${measureId}:formula` (a calculated measure)
 * and `${measureId}:filter` (an aggregate's filter).
 */
export interface ModelEdit {
  definition: SemanticModelDefinition;
  expressionDrafts: Record<string, ExpressionDraft>;
}

/**
 * What Publish does for the editor's record: "publish" a draft, "republish"
 * a release whose input preparations were published again since (#697), or
 * "nothing" when the shown draft is the live release (#835).
 */
export function modelPublishKind(
  record: Pick<
    ModelDraft,
    "version" | "publishedVersion" | "restoredFromVersion" | "inputsDiffer"
  > | null,
  dirty: boolean,
): "publish" | "republish" | "nothing" {
  if (!record || dirty || record.publishedVersion !== record.version)
    return "publish";
  if (record.restoredFromVersion || !record.inputsDiffer) return "nothing";
  return "republish";
}
/**
 * The editor's state as compared for unsaved changes. Only edited drafts
 * count: switching views without typing is no change, and neither is key
 * order.
 */
export function modelEditorState(
  name: string,
  definition: SemanticModelDefinition,
  drafts: Record<string, ExpressionDraft>,
): string {
  return canonicalJson({
    name,
    definition,
    drafts: Object.fromEntries(
      Object.entries(drafts)
        .filter(([, draft]) => draft.edited)
        .map(([key, draft]) => [key, comparableDraft(draft)]),
    ),
  });
}

/** Formula text switched from rows and not typed in is still those rows. */
function comparableDraft(draft: ExpressionDraft): ExpressionDraft {
  return draft.view === "formula" &&
    draft.origin &&
    draft.text === draft.origin.text
    ? { view: "visual", model: draft.origin.model, edited: draft.edited }
    : draft;
}

/**
 * Applies a definition patch as one undo step (coalesced by `editKey`),
 * dropping drafts it orphans. A patch that changes nothing records nothing.
 */
export function changeModelDefinition(
  history: EditHistory<ModelEdit>,
  patch: Partial<SemanticModelDefinition>,
  editKey?: string,
): EditHistory<ModelEdit> {
  const definition = { ...history.present.definition, ...patch };
  return recordChange(
    history,
    {
      definition,
      expressionDrafts: liveDrafts(
        definition,
        history.present.expressionDrafts,
      ),
    },
    editKey,
  );
}

/** Drafts of measures that no longer exist or no longer have that kind are dropped. */
function liveDrafts(
  definition: SemanticModelDefinition,
  drafts: Record<string, ExpressionDraft>,
): Record<string, ExpressionDraft> {
  const kinds = new Map(definition.measures.map((m) => [m.id, m.kind]));
  return Object.fromEntries(
    Object.entries(drafts).filter(([key]) => {
      const at = key.lastIndexOf(":");
      const kind = kinds.get(key.slice(0, at)),
        part = key.slice(at + 1);
      return part === "formula" ? kind === "formula" : kind === "aggregate";
    }),
  );
}

export const EMPTY: SemanticModelDefinition = {
  version: 1,
  datasets: [],
  relationships: [],
  dimensions: [],
  measures: [],
};
/**
 * The model's impact for the publish confirmation, plus the widgets that
 * read a measure whose draft differs from the live release (asked per
 * measure, at most 50 at a time). Measures only in the release cannot be
 * asked about; a failed follow-up only drops the "changed" markers.
 */
export async function modelImpact(
  workspaceId: string,
  id: string,
  definition: SemanticModelDefinition,
  read: typeof readDataImpact = readDataImpact,
): Promise<ImpactCheck> {
  const impact = await read(workspaceId, { kind: "model", id });
  const changed = (impact.changedMeasureIds ?? []).filter((measure) =>
    definition.measures.some((m) => m.id === measure),
  );
  const changedWidgetIds: string[] = [];
  try {
    for (let start = 0; start < changed.length; start += 50) {
      const narrowed = await read(workspaceId, {
        kind: "model",
        id,
        measureIds: changed.slice(start, start + 50),
      });
      for (const dashboard of narrowed.dashboards)
        for (const widget of dashboard.widgets)
          changedWidgetIds.push(widget.id);
    }
  } catch {
    return { impact };
  }
  return { impact, changedWidgetIds };
}

/**
 * A new measure: a count with an empty name, which the name field's
 * placeholder explains. A prefilled name had to be deleted first (#631).
 */
export function newAggregateMeasure(
  id: string,
  datasetId: string,
  /** The aggregate's own name, which the API requires to be non-empty. */
  aggregateName: string,
): Extract<ModelMeasure, { kind: "aggregate" }> {
  return {
    id,
    name: "",
    kind: "aggregate",
    datasetId,
    aggregate: { id, name: aggregateName, op: "count" },
  };
}
/**
 * Renames a measure. An aggregate's own name follows, as the aggregate
 * fields already make it, so a measure named only after its aggregate was
 * edited never keeps an empty aggregate name.
 */
export function renameMeasure(
  measure: ModelMeasure,
  name: string,
): ModelMeasure {
  return measure.kind === "aggregate"
    ? { ...measure, name, aggregate: { ...measure.aggregate, name } }
    : { ...measure, name };
}
/**
 * How pickers name each measure: its name, or "Unnamed measure 1", "…2" in
 * order for measures not named yet, so two of them stay apart.
 */
export function measureLabels(
  measures: readonly { id: string; name: string }[],
  unnamed: (number: number) => string,
): Map<string, string> {
  let count = 0;
  return new Map(
    measures.map((m) => [m.id, m.name.trim() || unnamed(++count)]),
  );
}
/** As `measureLabels`, for dimensions: "Unnamed dimension 1", "…2" (#698). */
export const dimensionLabels = measureLabels;
/**
 * A new dimension: an empty name, which the name field's placeholder
 * explains, on the first selected source. A prefilled name had to be
 * deleted first (#698).
 */
export function newDimension(id: string, datasetId: string): ModelDimension {
  return { id, name: "", datasetId, fieldId: "", labelFieldId: undefined };
}

/**
 * The definition with every draft resolved. Unedited drafts keep the
 * stored expression object, so saving without edits changes nothing. A
 * draft that cannot be resolved throws, after `onProblem` heard its key.
 */
export function resolveModelDrafts(
  definition: SemanticModelDefinition,
  drafts: Record<string, ExpressionDraft>,
  formulaFields: ReadonlyMap<string, readonly DataField[]>,
  fieldsFor: (datasetId: string) => readonly DataField[],
  onProblem: (key: string, failure: unknown) => void,
): SemanticModelDefinition {
  const resolve = (
    key: string,
    initial: DataExpression | undefined,
    target: "condition" | "calculation",
    fields: readonly DataField[],
  ) => {
    try {
      return resolveExpressionDraft(drafts[key], initial, target, fields);
    } catch (failure) {
      onProblem(key, failure);
      throw failure;
    }
  };
  return {
    ...definition,
    measures: definition.measures.map((m) => {
      if (m.kind === "formula" && drafts[`${m.id}:formula`]) {
        const expression = resolve(
          `${m.id}:formula`,
          m.expression,
          "calculation",
          formulaFields.get(m.id) ?? [],
        );
        return expression === m.expression ? m : { ...m, expression };
      }
      if (m.kind === "aggregate" && drafts[`${m.id}:filter`]) {
        const filter = resolve(
          `${m.id}:filter`,
          m.aggregate.filter,
          "condition",
          fieldsFor(m.datasetId),
        );
        return filter === m.aggregate.filter
          ? m
          : { ...m, aggregate: { ...m.aggregate, filter } };
      }
      return m;
    }),
  };
}

/**
 * Sets an aggregate's filter draft, or removes the filter with its draft
 * (`draft` null), as one undo step.
 */
export function withMeasureFilter(
  history: EditHistory<ModelEdit>,
  measure: ModelMeasure,
  draft: ExpressionDraft | null,
): EditHistory<ModelEdit> {
  const key = `${measure.id}:filter`;
  const { [key]: _removed, ...drafts } = history.present.expressionDrafts;
  return recordChange(history, {
    definition: draft
      ? history.present.definition
      : {
          ...history.present.definition,
          measures: history.present.definition.measures.map((m) => {
            if (m.id !== measure.id || m.kind !== "aggregate") return m;
            const { filter: _filter, ...aggregate } = m.aggregate;
            return { ...m, aggregate };
          }),
        },
    expressionDrafts: draft ? { ...drafts, [key]: draft } : drafts,
  });
}

/**
 * The required dimensions a preview of `measureIds` neither groups by nor
 * filters to one value: the server refuses such a preview (and so
 * publishing). A filter that does not parse filters nothing here.
 */
export function previewMissingScope(
  definition: SemanticModelDefinition,
  query: { measureIds: string[]; groupBy: string[]; filterText: string },
): string[] {
  let filter: DataExpression | undefined;
  try {
    filter = query.filterText.trim()
      ? parseDataFormula(query.filterText, definition.dimensions)
      : undefined;
  } catch {
    filter = undefined;
  }
  return missingModelMeasureScope(definition, {
    measureIds: query.measureIds,
    groupBy: query.groupBy,
    ...(filter ? { filter } : {}),
  });
}

/**
 * What a failed preview says in its pane: a display name of several
 * values says how many, and of what; a missing scope says nothing while
 * the scope hint explains it (`scopeExplained`).
 */
export function previewErrorText(
  failure: unknown,
  {
    t,
    dimensionName,
    scopeExplained,
  }: {
    t: WebTranslator<"data">;
    dimensionName: (id: string) => string;
    scopeExplained: boolean;
  },
): string | null {
  if (
    failure instanceof ApiError &&
    failure.code === "model_filter_label_several_values" &&
    failure.details.count &&
    failure.details.fieldId
  )
    return t("errors.labelSeveralCount", {
      count: failure.details.count,
      dimension: dimensionName(failure.details.fieldId),
    });
  const key = previewFailureKey(dataErrorKey(failure), scopeExplained);
  return key ? t(`errors.${key}`) : null;
}
