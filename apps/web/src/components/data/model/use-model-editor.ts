"use client";
import { replacePresent, startHistory, undoEdit } from "@/lib/edit-history";
import { useEffect, useId, useMemo, useState } from "react";
import { useUrlState } from "@/components/page/use-url-state";
import {
  canonicalJson,
  modelMeasureDateScope,
  parseDataFormula,
  type SemanticModelDefinition,
} from "@netrics/domain";
import {
  currentDraft,
  previewModelDefinition,
  saveModel,
  publishModel,
  restoreModel,
  type DataSource,
  type ModelDraft,
  type ModelResult,
} from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";
import { keepModelSelection, withMeasureScope } from "@/lib/model-measures";
import type { ModelPreviewQuery } from "../model-preview-table";
import { useDraftRecord, useUnsavedReport } from "../editor/use-draft-record";
import { codeIs } from "@/components/save-conflict/use-save-conflict";
import { useDraftSources } from "@/lib/data-source-metadata";
import {
  changeModelDefinition,
  dimensionLabels,
  EMPTY,
  measureLabels,
  modelEditorState,
  modelImpact,
  modelPublishKind,
  previewErrorText,
  previewMissingScope,
  type ModelEdit,
} from "./model-logic";
import { initialModelTab, modelTabProblems } from "./model-checks";
import { useModelParts } from "./use-model-parts";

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
    scopeHintId = useId();
  const [name, setName] = useState(initial?.name ?? t("defaultModel"));
  // An empty or spaces-only name reads as the default wherever it shows.
  const title = name.trim() || t("defaultModel");
  // Undo/redo covers the definition and the expression drafts. The name,
  // preview selection and filter stay outside it.
  const [edits, setEdits] = useState(() =>
    startHistory<ModelEdit>({
      definition: initial?.definition ?? EMPTY,
    }),
  );
  const { definition } = edits.present;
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
  // The preview's own failure, shown in the preview pane.
  const [previewError, setPreviewError] = useState<string | null>(null);
  const current = useMemo(
      () => modelEditorState(name, definition),
      [name, definition],
    ),
    queryState = canonicalJson({ measureIds, groupBy, filterText });
  const definitionState = useMemo(
    () => modelEditorState("", definition),
    [definition],
  );
  const fresh = previewState === current + queryState;
  // The draft, its save, publish and restore (the shared state machine).
  const draft = useDraftRecord<ModelDraft>({
    initial,
    name,
    title,
    signature: current,
    signatureOf: (next) => modelEditorState(next.name, next.definition),
    // The published definition, when known: undoing back to it clears the
    // "Unpublished changes" mark (the server reports differing inputs
    // separately). The name is not part of a release.
    release: {
      current: definitionState,
      of: (saved) => modelEditorState("", saved.definition),
    },
    inputs: {
      current: JSON.stringify(definition.datasets),
      of: (saved) => JSON.stringify(saved.definition.datasets),
    },
    ready: (publish) =>
      !inputMetadata.loading &&
      !inputMetadata.error &&
      valid(publish ? "query" : "save"),
    // "Publish updated inputs": the draft is the release, so a save takes
    // the latest inputs before it is published again.
    saveAgainBeforePublish: (saved) => saved.publishedVersion === saved.version,
    onStart: () => setPreviewError(null),
    afterSave: () => {
      setEdits((h) => replacePresent(h, { definition }));
      if (fresh) setPreviewState(current + queryState);
    },
    onRestored: (next) => {
      setName(next.name);
      setEdits(startHistory({ definition: next.definition }));
      const ids = next.definition.measures.map((measure) => measure.id);
      setMeasureIds(ids);
      setGroupBy(withMeasureScope(next.definition, ids, []));
      setFilterText("");
      setResult(null);
      setPreviewState("");
    },
    api: {
      // `name` arrives trimmed and never empty (the shared hook).
      save: async (saved, name) =>
        (
          await saveModel(
            workspaceId,
            {
              name,
              definition,
              ...(saved ? { version: saved.version } : { projectId }),
            },
            saved?.id,
          )
        ).model,
      // Every publish asks, as a preparation's does (#632): what reads the
      // model, or that nothing does yet.
      impact: (saved) => modelImpact(workspaceId, saved.id, saved.definition),
      publish: async (saved) =>
        (await publishModel(workspaceId, saved.id, saved.version)).model,
      current: (saved) => currentDraft(workspaceId, "model", saved.id),
      restore: async (saved, version) =>
        (await restoreModel(workspaceId, saved.id, saved.version, version))
          .model,
      adoptLatestInputs: async (saved, name) =>
        (
          await saveModel(
            workspaceId,
            {
              name,
              definition,
              version: saved.version,
              adoptLatestInputs: true,
            },
            saved.id,
          )
        ).model,
    },
    // Its own not-found is "deleted meanwhile"; a source's is not.
    conflict: {
      isGone: codeIs("data_model_not_found"),
      leave: { label: t("back"), onLeave: onClose },
    },
    onSaved,
  });
  const {
    record,
    busy,
    setBusy,
    error,
    setError,
    notice,
    setNotice,
    dirty,
    confirmation,
    unpublishedChanges,
  } = draft;
  const inputMetadata = useDraftSources(
    workspaceId,
    "models",
    record,
    sourceCatalog,
  );
  const sources = inputMetadata.sources;
  const publishKind = modelPublishKind(record, dirty);
  // A save, publish, preview or restore runs, or the input versions are
  // not there (yet): the fields wait.
  const locked = !!busy || inputMetadata.loading || !!inputMetadata.error;
  const fieldsFor = (id: string) =>
    sources.find((s) => s.id === id)?.fields ?? [];
  const known = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);
  // The tabs holding something to fix; Publish names the first.
  const problems = useMemo(
    () =>
      modelTabProblems(
        definition,
        known,
        (id) => sources.find((s) => s.id === id)?.fields ?? [],
      ),
    [definition, sources, known],
  );
  // The tab it opens on (a `?tab=` link, else a problem's, else
  // Measures or Tables); the link is read once and taken out of the URL.
  const url = useUrlState();
  const linked = url.get("tab");
  const parts = useModelParts(() =>
    initialModelTab({
      linked,
      problems,
      measures: definition.measures.length,
    }),
  );
  const { shallow } = url;
  useEffect(() => {
    if (linked !== null) shallow({ tab: null });
  }, [linked, shallow]);
  const valid = (sending: "save" | "query" = "query") =>
    parts.valid(definition, fieldsFor, known, sending);
  // The required dimensions the chosen preview neither groups by nor filters
  // to one value: the server refuses such a preview (and so publishing).
  const missingScope = useMemo(
    () => previewMissingScope(definition, { measureIds, groupBy, filterText }),
    [definition, measureIds, groupBy, filterText],
  );
  const scopeHintShown = missingScope.length > 0 && measureIds.length > 0;
  const dateScope = modelMeasureDateScope(definition, measureIds);
  const dimensionNames = dimensionLabels(definition.dimensions, (number) =>
    t("unnamedDimension", { number }),
  );
  const dimensionName = (id: string) => dimensionNames.get(id) ?? id;
  // The flyout's unapplied input counts too (as the preparation
  // editor's open step form does): Back, reload and links ask once.
  useUnsavedReport(dirty || parts.itemDirty, onDirty);
  // The chosen tables the catalog knows, in the order the model lists
  // them: a new measure or dimension starts on the first.
  const selectedSources = definition.datasets.flatMap((id) => {
    const source = sources.find((s) => s.id === id);
    return source ? [source] : [];
  });
  /** `editKey` coalesces consecutive edits of one text field into one undo step. */
  const change = (
    patch: Partial<SemanticModelDefinition>,
    editKey?: string,
  ) => {
    setEdits((h) => changeModelDefinition(h, patch, editKey));
    setNotice(null);
  };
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
  /** The measures to preview; one just ticked brings its scope along. */
  function chooseMeasures(ids: string[]) {
    const added = ids.filter((id) => !measureIds.includes(id));
    setMeasureIds(ids);
    setGroupBy((now) => withMeasureScope(definition, added, now));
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
      const model = definition;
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
      setPreviewError(
        previewErrorText(failure, {
          t,
          dimensionName,
          // The scope hint explains a missing scope, with its fix, while
          // it is shown for the grouping the preview ran with.
          scopeExplained: scopeHintShown && grouping === groupBy,
        }),
      );
      setResult(null);
    } finally {
      setBusy(null);
    }
  }
  /** Groups by the missing scope and previews (the scope hint's fix). */
  function fixScope() {
    const next = [...groupBy, ...missingScope];
    setGroupBy(next);
    void preview(next);
  }
  const labels = measureLabels(definition.measures, (number) =>
    t("unnamedMeasure", { number }),
  );
  return {
    t,
    nameId,
    filterId,
    scopeHintId,
    parts,
    record,
    name,
    title,
    setName,
    confirmation,
    inputMetadata,
    sources,
    edits,
    definition,
    measureIds,
    setMeasureIds,
    chooseMeasures,
    groupBy,
    setGroupBy,
    filterText,
    setFilterText,
    result,
    previewed,
    busy,
    locked,
    error,
    previewError,
    notice,
    dirty,
    nothingToSave: draft.nothingToSave,
    nameBlocked: draft.nameBlocked,
    unpublishedChanges,
    fresh,
    publishKind,
    problems,
    missingScope,
    scopeHintShown,
    dateScope,
    dimensionName,
    selectedSources,
    fieldsFor,
    change,
    stepHistory,
    preview,
    fixScope,
    /** Someone else saved first: the choice's Banner (#1207). */
    conflictBanner: draft.conflict.banner,
    save: draft.save,
    publish: draft.publish,
    restore: draft.restore,
    labels,
    workspaceId,
    onClose,
  };
}

export type ModelEditorController = ReturnType<typeof useModelEditor>;
