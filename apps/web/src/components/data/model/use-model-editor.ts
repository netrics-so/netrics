"use client";
import {
  recordChange,
  replacePresent,
  startHistory,
  undoEdit,
} from "@/lib/edit-history";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  canonicalJson,
  DataProcessingError,
  formulaMeasureFields,
  missingModelMeasureScope,
  modelMeasureDateScope,
  parseDataFormula,
  probeModelMeasures,
  type DataExpression,
  type SemanticModelDefinition,
  type ModelMeasure,
  type DataField,
} from "@netrics/domain";
import {
  previewModelDefinition,
  saveModel,
  publishModel,
  restoreModel,
  type DataSource,
  type ModelDraft,
  type ModelResult,
} from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import {
  keepModelSelection,
  previewFailureKey,
  withMeasureScope,
} from "@/lib/model-measures";
import type { ModelPreviewQuery } from "../model-preview-table";
import { ApiError } from "@/lib/api";
import {
  publishAfterConfirmation,
  useImpactConfirmation,
} from "../publish-impact-dialog";
import { useDraftSources } from "@/lib/data-source-metadata";
import {
  resolveExpressionDraft,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import {
  changeModelDefinition,
  dimensionLabels,
  EMPTY,
  measureLabels,
  modelEditorState,
  modelImpact,
  modelPublishKind,
  type ModelEdit,
} from "./model-logic";

export interface ModelEditorProps {
  workspaceId: string;
  sources: DataSource[];
  initial: ModelDraft | null;
  /** The project a new model starts in (#573). */
  projectId?: string | null;
  onSaved: (model: ModelDraft) => void;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
}

/** The model editor's state and actions; its parts render from them. */
export function useModelEditor({
  workspaceId,
  sources: sourceCatalog,
  initial,
  projectId = null,
  onSaved,
  onClose,
  onDirty,
}: ModelEditorProps) {
  const t = useT("data"),
    nameId = useId(),
    filterId = useId(),
    scopeHintId = useId(),
    publishHintId = useId();
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const valid = () => {
    const input = fieldsRef.current?.querySelector<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input:invalid,select:invalid,textarea:invalid");
    if (input) {
      input.reportValidity();
      return false;
    }
    return true;
  };
  const [record, setRecord] = useState(initial),
    [name, setName] = useState(initial?.name ?? t("defaultModel"));
  const confirmation = useImpactConfirmation(name.trim() || t("defaultModel"));
  const inputMetadata = useDraftSources(
    workspaceId,
    "models",
    record,
    sourceCatalog,
  );
  const sources = inputMetadata.sources;
  // Undo/redo covers the definition and the expression drafts. The name,
  // preview selection and filter stay outside it.
  const [edits, setEdits] = useState(() =>
    startHistory<ModelEdit>({
      definition: initial?.definition ?? EMPTY,
      expressionDrafts: {},
    }),
  );
  const { definition, expressionDrafts } = edits.present;
  const [savedState, setSavedState] = useState(() =>
    modelEditorState(
      initial?.name ?? t("defaultModel"),
      initial?.definition ?? EMPTY,
      {},
    ),
  );
  const [measureIds, setMeasureIds] = useState(
    initial?.definition.measures.map((m) => m.id) ?? [],
  );
  // Scoped measures (e.g. per store) preview grouped by their scope.
  const [groupBy, setGroupBy] = useState<string[]>(() =>
      initial
        ? withMeasureScope(
            initial.definition,
            initial.definition.measures.map((m) => m.id),
            [],
          )
        : [],
    ),
    [filterText, setFilterText] = useState("");
  const [result, setResult] = useState<ModelResult | null>(null),
    [previewState, setPreviewState] = useState("");
  // The draft and query the shown preview ran with.
  const [previewed, setPreviewed] = useState<ModelPreviewQuery | null>(null);
  // The measure or dimension just added, whose empty name field takes the
  // focus.
  const [addedMeasureId, setAddedMeasureId] = useState<string | null>(null);
  const [addedDimensionId, setAddedDimensionId] = useState<string | null>(null);
  const [busy, setBusy] = useState<
    "preview" | "save" | "publish" | "history" | null
  >(null);
  const [error, setError] = useState<string | null>(null),
    // Shown beside the Preview button, which sits far below the page header.
    [previewError, setPreviewError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  // The expression whose draft failed to save, to mark its rows.
  const [expressionProblem, setExpressionProblem] = useState<{
    key: string;
    code: string;
    fieldId?: string;
  } | null>(null);
  const current = useMemo(
      () => modelEditorState(name, definition, expressionDrafts),
      [name, definition, expressionDrafts],
    ),
    queryState = canonicalJson({ measureIds, groupBy, filterText });
  // The published definition, when known: undoing back to it clears the
  // "Unpublished changes" mark (the server reports differing inputs
  // separately). The name is not part of a release.
  const [publishedState, setPublishedState] = useState(() =>
    // The server says whether a saved draft equals the release (#697).
    initial?.publishedVersion &&
    (initial.publishedVersion === initial.version ||
      initial.hasUnpublishedChanges === false)
      ? modelEditorState("", initial.definition, {})
      : undefined,
  );
  const definitionState = useMemo(
    () => modelEditorState("", definition, expressionDrafts),
    [definition, expressionDrafts],
  );
  // The saved draft's definition, in the published state's form.
  const savedRelease = useMemo(
    () => (record ? modelEditorState("", record.definition, {}) : undefined),
    [record],
  );
  const dirty = current !== savedState,
    fresh = previewState === current + queryState;
  const publishKind = modelPublishKind(record, dirty);
  // Publish needs a preview of the current draft; when that is all it
  // waits for, a hint says so (#835).
  const publishBlocked =
    !!busy ||
    inputMetadata.loading ||
    !!inputMetadata.error ||
    !!error ||
    !name.trim() ||
    publishKind === "nothing";
  const previewFirst = !publishBlocked && !fresh;
  // The required dimensions the chosen preview neither groups by nor filters
  // to one value: the server refuses such a preview (and so publishing).
  const missingScope = useMemo(() => {
    let filter: DataExpression | undefined;
    try {
      filter = filterText.trim()
        ? parseDataFormula(filterText, definition.dimensions)
        : undefined;
    } catch {
      filter = undefined;
    }
    return missingModelMeasureScope(definition, {
      measureIds,
      groupBy,
      ...(filter ? { filter } : {}),
    });
  }, [definition, measureIds, groupBy, filterText]);
  const scopeHintShown = missingScope.length > 0 && measureIds.length > 0;
  const dateScope = modelMeasureDateScope(definition, measureIds);
  const dimensionNames = dimensionLabels(definition.dimensions, (number) =>
    t("unnamedDimension", { number }),
  );
  const dimensionName = (id: string) => dimensionNames.get(id) ?? id;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const selectedSources = sources.filter((s) =>
    definition.datasets.includes(s.id),
  );
  const fieldsFor = (id: string) =>
    sources.find((s) => s.id === id)?.fields ?? [];
  // The measures each calculated measure may use, typed by the checker.
  // One probe of the model per definition; each formula's fields derive from it.
  // The same probe types each measure's result: only numbers take a
  // format (review of #1019).
  const { formulaFields, probed } = useMemo(() => {
    const sourceMap = new Map(sources.map((s) => [s.id, s]));
    const probed = probeModelMeasures(definition, sourceMap);
    return {
      probed,
      formulaFields: new Map(
        definition.measures
          .filter((m) => m.kind === "formula")
          .map((m) => [
            m.id,
            formulaMeasureFields(definition, sourceMap, m.id, probed),
          ]),
      ),
    };
  }, [definition, sources]);
  /** `editKey` coalesces consecutive edits of one text field into one undo step. */
  const change = (
    patch: Partial<SemanticModelDefinition>,
    editKey?: string,
  ) => {
    setEdits((h) => changeModelDefinition(h, patch, editKey));
    setNotice(null);
  };
  /**
   * Keeps an expression draft. Views switched without edits replace the
   * present (no undo step, no change); an unchanged draft records nothing.
   */
  function changeDraft(key: string, draft: ExpressionDraft) {
    setEdits((h) => {
      const next = {
        ...h.present,
        expressionDrafts: { ...h.present.expressionDrafts, [key]: draft },
      };
      return draft.edited
        ? recordChange(h, next, `draft:${key}`)
        : replacePresent(h, next);
    });
    setExpressionProblem(null);
    setNotice(null);
  }
  /** Sets or removes an aggregate's filter, with its draft, as one edit. */
  function changeMeasureFilter(
    measure: ModelMeasure,
    draft: ExpressionDraft | null,
  ) {
    const key = `${measure.id}:filter`;
    setEdits((h) => {
      const { [key]: _removed, ...drafts } = h.present.expressionDrafts;
      return recordChange(h, {
        definition: draft
          ? h.present.definition
          : {
              ...h.present.definition,
              measures: h.present.definition.measures.map((m) => {
                if (m.id !== measure.id || m.kind !== "aggregate") return m;
                const { filter: _filter, ...aggregate } = m.aggregate;
                return { ...m, aggregate };
              }),
            },
        expressionDrafts: draft ? { ...drafts, [key]: draft } : drafts,
      });
    });
    setExpressionProblem(null);
    setNotice(null);
  }
  function stepHistory(step: typeof undoEdit) {
    const next = step(edits);
    setEdits(next);
    const kept = keepModelSelection(
      next.present.definition,
      measureIds,
      groupBy,
    );
    setMeasureIds(kept.measureIds);
    setGroupBy(kept.groupBy);
    setNotice(null);
    setError(null);
    setPreviewError(null);
  }
  /**
   * The definition with every draft resolved. Unedited drafts keep the stored
   * expression object, so saving without edits changes nothing.
   */
  function build(): SemanticModelDefinition {
    const resolve = (
      key: string,
      initial: DataExpression | undefined,
      target: "condition" | "calculation",
      fields: readonly DataField[],
    ) => {
      try {
        return resolveExpressionDraft(
          expressionDrafts[key],
          initial,
          target,
          fields,
        );
      } catch (failure) {
        if (failure instanceof DataProcessingError)
          setExpressionProblem({
            key,
            code: failure.code,
            ...(failure.fieldId ? { fieldId: failure.fieldId } : {}),
          });
        throw failure;
      }
    };
    return {
      ...definition,
      measures: definition.measures.map((m) => {
        if (m.kind === "formula" && expressionDrafts[`${m.id}:formula`]) {
          const expression = resolve(
            `${m.id}:formula`,
            m.expression,
            "calculation",
            formulaFields.get(m.id) ?? [],
          );
          return expression === m.expression ? m : { ...m, expression };
        }
        if (m.kind === "aggregate" && expressionDrafts[`${m.id}:filter`]) {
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
  /** `grouping` previews with another grouping, which the editor then shows. */
  async function preview(grouping = groupBy) {
    if (inputMetadata.loading || inputMetadata.error || !valid()) return;
    const ranWith = canonicalJson({
      measureIds,
      groupBy: grouping,
      filterText,
    });
    setBusy("preview");
    setError(null);
    setPreviewError(null);
    setNotice(null);
    try {
      const model = build();
      const filter = filterText.trim()
        ? parseDataFormula(filterText, model.dimensions)
        : undefined;
      const next = await previewModelDefinition(
        workspaceId,
        model,
        {
          measureIds,
          groupBy: grouping,
          ...(filter ? { filter } : {}),
        },
        record ? { id: record.id, version: record.version } : undefined,
      );
      setResult(next);
      setPreviewed({ model, measureIds, groupBy: grouping });
      setPreviewState(current + ranWith);
    } catch (failure) {
      // A missing scope is explained, with its fix, by the scope hint while
      // it is shown for the grouping the preview ran with.
      const key = previewFailureKey(
        dataErrorKey(failure),
        scopeHintShown && grouping === groupBy,
      );
      // A display name of several values says how many, and of what.
      const shared =
        failure instanceof ApiError &&
        failure.code === "model_filter_label_several_values" &&
        failure.details.count &&
        failure.details.fieldId
          ? t("errors.labelSeveralCount", {
              count: failure.details.count,
              dimension: dimensionName(failure.details.fieldId),
            })
          : null;
      setPreviewError(shared ?? (key ? t(`errors.${key}`) : null));
      setResult(null);
    } finally {
      setBusy(null);
    }
  }
  async function persist(publish: boolean) {
    if (inputMetadata.loading || inputMetadata.error || !valid()) return;
    setBusy(publish ? "publish" : "save");
    setError(null);
    setPreviewError(null);
    setNotice(null);
    try {
      const model = build();
      let saved = false;
      const save = async () => {
        const result =
          record &&
          !dirty &&
          (!publish || record.publishedVersion !== record.version)
            ? { model: record }
            : await saveModel(
                workspaceId,
                {
                  name: name.trim(),
                  definition: model,
                  ...(record ? { version: record.version } : { projectId }),
                },
                record?.id,
              );
        saved = result.model !== record;
        setRecord(result.model);
        setEdits((h) =>
          replacePresent(h, { definition: model, expressionDrafts: {} }),
        );
        const signature = modelEditorState(name, model, {});
        setSavedState(signature);
        if (fresh) setPreviewState(signature + queryState);
        onSaved(result.model);
        return result.model;
      };
      if (!publish) {
        await save();
        setNotice(t("saved"));
        return;
      }
      const outcome = await publishAfterConfirmation({
        save,
        confirm: (draft) =>
          confirmation.ask(() =>
            modelImpact(workspaceId, draft.id, draft.definition),
          ),
        publish: async (draft) => {
          const published = await publishModel(
            workspaceId,
            draft.id,
            draft.version,
          );
          setRecord(published.model);
          setPublishedState(
            modelEditorState("", published.model.definition, {}),
          );
          onSaved(published.model);
        },
      });
      if (outcome === "published") setNotice(t("publishedNotice"));
      else if (saved) setNotice(t("saved"));
    } catch (failure) {
      setError(t(`errors.${dataErrorKey(failure)}`));
    } finally {
      setBusy(null);
    }
  }
  async function restore(version?: number) {
    if (!record) return;
    setBusy("history");
    setError(null);
    setPreviewError(null);
    setNotice(null);
    try {
      const saved =
        version === undefined
          ? await saveModel(
              workspaceId,
              {
                name,
                definition,
                version: record.version,
                adoptLatestInputs: true,
              },
              record.id,
            )
          : await restoreModel(workspaceId, record.id, record.version, version);
      const next = saved.model;
      setRecord(next);
      // Restoring the live release shows the published definition.
      if (version !== undefined && version === record.publishedVersion)
        setPublishedState(modelEditorState("", next.definition, {}));
      setName(next.name);
      setEdits(
        startHistory({ definition: next.definition, expressionDrafts: {} }),
      );
      setExpressionProblem(null);
      setSavedState(modelEditorState(next.name, next.definition, {}));
      const ids = next.definition.measures.map((measure) => measure.id);
      setMeasureIds(ids);
      setGroupBy(withMeasureScope(next.definition, ids, []));
      setFilterText("");
      setResult(null);
      setPreviewState("");
      onSaved(next);
      setNotice(
        t(version === undefined ? "latestInputsNotice" : "restoredNotice"),
      );
    } catch (failure) {
      setError(t(`errors.${dataErrorKey(failure)}`));
    } finally {
      setBusy(null);
    }
  }
  const labels = measureLabels(definition.measures, (number) =>
    t("unnamedMeasure", { number }),
  );
  return {
    t,
    nameId,
    filterId,
    scopeHintId,
    publishHintId,
    fieldsRef,
    record,
    name,
    setName,
    confirmation,
    inputMetadata,
    sources,
    edits,
    definition,
    expressionDrafts,
    measureIds,
    setMeasureIds,
    groupBy,
    setGroupBy,
    filterText,
    setFilterText,
    result,
    previewed,
    addedMeasureId,
    setAddedMeasureId,
    addedDimensionId,
    setAddedDimensionId,
    busy,
    error,
    previewError,
    notice,
    expressionProblem,
    publishedState,
    definitionState,
    savedRelease,
    dirty,
    fresh,
    publishKind,
    publishBlocked,
    previewFirst,
    missingScope,
    scopeHintShown,
    dateScope,
    dimensionName,
    selectedSources,
    fieldsFor,
    formulaFields,
    probed,
    change,
    changeDraft,
    changeMeasureFilter,
    stepHistory,
    preview,
    persist,
    restore,
    labels,
    workspaceId,
    onClose,
  };
}

export type ModelEditorController = ReturnType<typeof useModelEditor>;
