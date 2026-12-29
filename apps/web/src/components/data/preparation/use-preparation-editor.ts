"use client";
import { useEffect, useId, useMemo, useState } from "react";
import type { DataField, PreparationGraph } from "@netrics/domain";
import { canonicalJson } from "@netrics/domain";
import {
  currentDraft,
  savePreparation,
  publishPreparation,
  readDataImpact,
  restorePreparation,
  type DataSource,
  type PreparationDraft,
} from "@/lib/data-api";
import { graphSources } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import { redoEdit, startHistory, undoEdit } from "@/lib/edit-history";
import { useDraftSources } from "@/lib/data-source-metadata";
import { useDraftRecord, useUnsavedReport } from "../editor/use-draft-record";
import { codeIs } from "@/components/save-conflict/use-save-conflict";
import {
  useDraftPreview,
  useDraftReset,
  useDraftState,
} from "./preparation-drafts";
import { useStepPanelFocus, type StepEditing } from "./step-panel-focus";
import { stepActions } from "./step-actions";
import { useStepSample } from "./use-step-sample";
import type { StepKind } from "./step-kinds";

export type PreparationEditorProps = {
  workspaceId: string;
  sources: DataSource[];
  initial: PreparationDraft | null;
  sourceId?: string;
  /** The project a new preparation starts in (#573). */
  projectId?: string | null;
  onSaved: (draft: PreparationDraft) => void;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
};

/**
 * The preparation editor's state and actions: the draft and its history,
 * the selected step, the open step form, the sample and its checks, save
 * and publish, and the errors to show. The editor's parts only render it.
 */
export function usePreparationEditor({
  workspaceId,
  sources: sourceCatalog,
  initial,
  sourceId,
  projectId = null,
  onSaved,
  onClose,
  onDirty,
}: PreparationEditorProps) {
  const t = useT("data"),
    nameId = useId(),
    sourceSelectId = useId();
  const [name, setName] = useState(initial?.name ?? t("defaultPreparation"));
  const [graphHistory, setGraphHistory] = useState(() =>
    startHistory<PreparationGraph>(
      initial?.graph ?? {
        version: 1,
        nodes: sourceId
          ? [{ id: "source", type: "source", datasetId: sourceId }]
          : [],
        outputs: sourceId ? ["source"] : [],
      },
    ),
  );
  const graph = graphHistory.present;
  const [selected, setSelected] = useState(graph.outputs[0] ?? "");
  const [editing, setEditing] = useState<StepEditing | null>(null);
  const [removing, setRemoving] = useState(false),
    [bypass, setBypass] = useState("");
  // The kind of step "Add a step" was opened for.
  const [addingKind, setAddingKind] = useState<StepKind>("calculate");
  const [adding, setAdding] = useState(false);
  // A step change whose own step failed: not applied, shown in the step list
  // with the failure while its form stays open (#643).
  const [proposal, setProposal] = useState<PreparationGraph | null>(null);
  const drafts = useDraftState();
  const { setDraftLoading, draftFailure, scheduler } = drafts;
  const current = useMemo(() => canonicalJson({ name, graph }), [name, graph]);
  const graphSignature = useMemo(() => canonicalJson(graph), [graph]);
  // The draft, its save, publish and restore (the shared state machine).
  const draft = useDraftRecord<PreparationDraft>({
    initial,
    name,
    title: name.trim() || t("defaultPreparation"),
    signature: current,
    signatureOf: (next) =>
      canonicalJson({ name: next.name, graph: next.graph }),
    // The published graph, when known: undoing back to it clears the mark
    // (the server reports differing inputs separately).
    release: {
      current: graphSignature,
      of: (saved) => canonicalJson(saved.graph),
    },
    inputs: {
      current: graphSources(graph),
      of: (saved) => graphSources(saved.graph),
    },
    // A graph with an output is checked once the editor mounts, so it starts
    // busy: the server markup, and the page until that check returns, offer
    // no step or action that hydration or the check would drop (#729).
    initialBusy: graph.outputs[0] ? "preview" : null,
    ready: () => !inputMetadata.loading && !inputMetadata.error,
    // A restore makes any sample still on its way out of date.
    onStart: (action) => {
      if (action === "history") request.current++;
    },
    // Publishing checks every step and can fail at one.
    onPersistError: (failure) => reportFailure(failure, graph),
    onRestored: (next) => {
      setName(next.name);
      setGraphHistory(startHistory(next.graph));
      setSelected(next.graph.outputs[0] ?? "");
      setAdding(false);
      setEditing(null);
      setRemoving(false);
      setPreview(null);
      setPreviewState("");
    },
    // The restored graph can equal the one with a marked step (adopting the
    // latest inputs never changes it), so check every output again: a passing
    // check clears the marker, a failing one marks the step for this graph.
    afterRestore: (restored) => {
      const output = restored.graph.outputs[0];
      if (output)
        void show(restored.graph, output, true, restored).catch(
          () => undefined,
        );
      else setStepError(null);
    },
    api: {
      // `name` arrives trimmed and never empty (the shared hook).
      save: async (saved, name) =>
        (
          await savePreparation(
            workspaceId,
            {
              name,
              graph,
              ...(saved ? { version: saved.version } : { projectId }),
            },
            saved?.id,
          )
        ).preparation,
      impact: async (saved) => ({
        impact: await readDataImpact(workspaceId, {
          kind: "preparation",
          id: saved.id,
        }),
      }),
      publish: async (saved) =>
        (await publishPreparation(workspaceId, saved.id, saved.version))
          .preparation,
      current: (saved) => currentDraft(workspaceId, "preparation", saved.id),
      restore: async (saved, version) =>
        (
          await restorePreparation(
            workspaceId,
            saved.id,
            saved.version,
            version,
          )
        ).preparation,
      adoptLatestInputs: async (saved, name) =>
        (
          await savePreparation(
            workspaceId,
            { name, graph, version: saved.version, adoptLatestInputs: true },
            saved.id,
          )
        ).preparation,
    },
    // Its own not-found is "deleted meanwhile"; a source's is not.
    conflict: {
      isGone: codeIs("data_preparation_not_found"),
      leave: { label: t("back"), onLeave: onClose },
    },
    onSaved,
  });
  // An open step form counts: Back, reload and links ask once.
  useUnsavedReport(draft.dirty || adding || !!editing || removing, onDirty);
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
  // The sample, its checks and the step they marked.
  const {
    preview,
    setPreview,
    previewState,
    setPreviewState,
    previewStale,
    setPreviewStale,
    stepError,
    setStepError,
    request,
    focusRequest,
    reportFailure,
    show,
  } = useStepSample({
    workspaceId,
    record,
    setBusy,
    setError,
    setNotice,
    setSelected,
    t,
  });
  const inputMetadata = useDraftSources(
    workspaceId,
    "preparations",
    record,
    sourceCatalog,
  );
  const sources = inputMetadata.sources;
  const formOpen = adding || !!editing || removing;
  // While a failed change's form is open, the list shows the proposed graph.
  // A draft that failed its automatic preview shows like a refused change.
  const listGraph = formOpen
    ? (proposal ?? draftFailure?.graph ?? graph)
    : graph;
  const listSignature = useMemo(() => canonicalJson(listGraph), [listGraph]);
  const shownStepError =
    stepError?.graph === listSignature
      ? stepError
      : draftFailure && !proposal && draftFailure.signature === listSignature
        ? { ...draftFailure, graph: draftFailure.signature }
        : null;
  useDraftReset({ drafts, adding, editing, setProposal });
  const currentOutput = graph.outputs.includes(selected)
    ? selected
    : (graph.outputs[0] ?? "");
  const { draftTarget, draftUnchanged, draftKey, previewDraft } =
    useDraftPreview({
      drafts,
      workspaceId,
      record,
      graph,
      adding,
      editing,
      currentOutput,
      setProposal,
      t,
    });
  useEffect(() => {
    if (graph.outputs[0])
      void show(graph, graph.outputs[0], true, record, 0, true).catch(
        () => undefined,
      );
    return () => {
      request.current++;
    };
    // Initial preview only; each change previews itself, and an open step
    // form's edits preview automatically (below).
  }, []);
  const fields: DataField[] = preview?.fields ?? [];
  const selectedNode = graph.nodes.find((node) => node.id === selected);
  const { stepFormTitle, stepPanel, stepPanelTitleId, openers, stepsAside } =
    useStepPanelFocus({
      removing,
      editing,
      adding,
      preview,
      selectedNode,
      busy,
    });
  /**
   * Anything open or running that a step change, a selection or a save
   * would cut short: the steps and the actions wait for it.
   */
  const locked =
    !!busy ||
    inputMetadata.loading ||
    !!inputMetadata.error ||
    adding ||
    !!editing ||
    removing;
  // What the editor does to its steps.
  const {
    editSelected,
    changeGraph,
    selectStep,
    travel,
    changeSource,
    cancelAdding,
    applyAdding,
    cancelEditing,
    applyEditing,
    startRemoving,
    cancelRemoving,
    confirmRemoving,
    moveStep,
    duplicateStep,
  } = stepActions({
    t,
    workspaceId,
    record,
    graph,
    graphHistory,
    setGraphHistory,
    selected,
    setSelected,
    currentOutput,
    preview,
    setPreview,
    previewStale,
    setPreviewStale,
    stepError,
    setStepError,
    request,
    reportFailure,
    show,
    setBusy,
    setError,
    setNotice,
    editing,
    setEditing,
    setAdding,
    setRemoving,
    bypass,
    setBypass,
    setProposal,
    scheduler,
    setDraftLoading,
  });
  return {
    t,
    workspaceId,
    initial,
    onClose,
    nameId,
    sourceSelectId,
    record,
    inputMetadata,
    sources,
    name,
    setName,
    graph,
    canUndo: graphHistory.past.length > 0,
    canRedo: graphHistory.future.length > 0,
    selected,
    preview,
    previewState,
    previewStale,
    editing,
    removing,
    bypass,
    setBypass,
    adding,
    busy,
    locked,
    error,
    notice,
    proposal,
    focusRequest,
    drafts,
    confirmation,
    dirty,
    nothingToSave: draft.nothingToSave,
    nameBlocked: draft.nameBlocked,
    graphSignature,
    unpublishedChanges,
    formOpen,
    listGraph,
    shownStepError,
    currentOutput,
    draftTarget,
    draftUnchanged,
    draftKey,
    previewDraft,
    show,
    /** Someone else saved first: the choice's Banner (#1207). */
    conflictBanner: draft.conflict.banner,
    save: draft.save,
    publish: draft.publish,
    restore: draft.restore,
    fields,
    selectedNode,
    stepFormTitle,
    stepPanel,
    stepPanelTitleId,
    openers,
    stepsAside,
    editSelected,
    changeGraph,
    selectStep,
    undo: () => travel(undoEdit),
    redo: () => travel(redoEdit),
    changeSource,
    addingKind,
    startAdding: (kind: StepKind = "calculate") => {
      setAddingKind(kind);
      setAdding(true);
    },
    cancelAdding,
    applyAdding,
    cancelEditing,
    applyEditing,
    startRemoving,
    cancelRemoving,
    confirmRemoving,
    moveStep,
    duplicateStep,
  };
}

/** What the preparation editor's parts read and call. */
export type PreparationEditorController = ReturnType<
  typeof usePreparationEditor
>;
