"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  DataField,
  PreparationGraph,
  PreparationNode,
} from "@netrics/domain";
import { canonicalJson } from "@netrics/domain";
import {
  previewPreparation,
  savePreparation,
  publishPreparation,
  readDataImpact,
  restorePreparation,
  type DataSource,
  type PreparationDraft,
} from "@/lib/data-api";
import {
  appendPreparation,
  newDataId,
  preparationAt,
  dataErrorKey,
  dataErrorLocation,
  graphSources,
  hasUnpublishedChanges,
} from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import {
  recordChange,
  recordEdit,
  redoEdit,
  startHistory,
  undoEdit,
} from "@/lib/edit-history";
import { useDraftSources } from "@/lib/data-source-metadata";
import {
  duplicatePreparationStep,
  movePreparationStep,
  PreparationEditError,
  removePreparationStep,
  replacePreparationStep,
  preparationStepInputs,
  preparationStepFailure,
  preparationChangeFailure,
  preparationChangeRejection,
  preparationStepErrorKey,
  PreparationStepFailureShown,
} from "@/lib/preparation-editing";
import type { SamplePage } from "../sample-pager";
import {
  publishAfterConfirmation,
  usePublishImpact,
} from "../fields/publish-impact";
import {
  useDraftPreview,
  useDraftReset,
  useDraftState,
} from "./preparation-drafts";
import { useStepPanelFocus, type StepEditing } from "./step-panel-focus";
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
  const [record, setRecord] = useState(initial);
  const inputMetadata = useDraftSources(
    workspaceId,
    "preparations",
    record,
    sourceCatalog,
  );
  const sources = inputMetadata.sources;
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
  const [savedState, setSavedState] = useState(
    canonicalJson({
      name: initial?.name ?? t("defaultPreparation"),
      graph: initial?.graph ?? graph,
    }),
  );
  const [selected, setSelected] = useState(graph.outputs[0] ?? "");
  const [preview, setPreview] = useState<SamplePage | null>(null),
    [previewState, setPreviewState] = useState(""),
    // The sample is the last valid one, from before a check that failed.
    [previewStale, setPreviewStale] = useState(false);
  const [editing, setEditing] = useState<StepEditing | null>(null);
  const [removing, setRemoving] = useState(false),
    [bypass, setBypass] = useState("");
  // The kind of step "Add a step" was opened for.
  const [addingKind, setAddingKind] = useState<StepKind>("calculate");
  const [adding, setAdding] = useState(false),
    // A graph with an output is checked once the editor mounts, so it starts
    // busy: the server markup, and the page until that check returns, offer
    // no step or action that hydration or the check would drop (#729).
    [busy, setBusy] = useState<
      "preview" | "save" | "publish" | "history" | null
    >(graph.outputs[0] ? "preview" : null);
  const [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  // A data error attributed to one step, kept with the graph it was found in.
  // It is shown only while that graph is the current one, so undo, edits and
  // restores never leave a marker on a step that changed or no longer exists.
  const [stepError, setStepError] = useState<{
    graph: string;
    nodeId: string;
    fieldId?: string;
    key: ReturnType<typeof preparationStepErrorKey>;
  } | null>(null);
  // A step change whose own step failed: not applied, shown in the step list
  // with the failure while its form stays open (#643).
  const [proposal, setProposal] = useState<PreparationGraph | null>(null);
  const request = useRef(0);
  // Counts explicit selections whose sample arrived: the table scrolls to
  // the step's column on each.
  const [focusRequest, setFocusRequest] = useState(0);
  const drafts = useDraftState();
  const { setDraftLoading, draftFailure, scheduler } = drafts;
  const confirmation = usePublishImpact(name.trim() || t("defaultPreparation"));
  const current = useMemo(() => canonicalJson({ name, graph }), [name, graph]),
    dirty = current !== savedState || (!record && graph.nodes.length > 0);
  const graphSignature = useMemo(() => canonicalJson(graph), [graph]);
  // The published graph, when known: undoing back to it clears the mark
  // (the server reports differing inputs separately).
  const [publishedGraph, setPublishedGraph] = useState(() =>
    // The server says whether a saved draft equals the release (#697).
    initial?.publishedVersion &&
    (initial.publishedVersion === initial.version ||
      initial.hasUnpublishedChanges === false)
      ? canonicalJson(initial.graph)
      : undefined,
  );
  // The saved draft's graph, in the published state's form.
  const savedRelease = useMemo(
    () => (record ? canonicalJson(record.graph) : undefined),
    [record],
  );
  const unpublishedChanges = hasUnpublishedChanges({
    version: record?.version,
    publishedVersion: record?.publishedVersion,
    savedDiffers: record?.hasUnpublishedChanges,
    inputsDiffer: record?.inputsDiffer,
    saved: savedRelease,
    savedSources: record ? graphSources(record.graph) : undefined,
    currentSources: graphSources(graph),
    published: publishedGraph,
    current: graphSignature,
    dirty,
  });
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
  /** Mark the failing step when the error names one in `failed`; otherwise show the banner. */
  function reportFailure(failure: unknown, failed: PreparationGraph) {
    const step = preparationStepFailure(dataErrorLocation(failure), failed);
    if (step)
      setStepError({
        graph: canonicalJson(failed),
        ...step,
        key: preparationStepErrorKey(failure, failed, step.nodeId),
      });
    else setError(t(`errors.${dataErrorKey(failure)}`));
    return step;
  }
  const currentOutput = graph.outputs.includes(selected)
    ? selected
    : (graph.outputs[0] ?? "");
  useEffect(() => {
    onDirty(dirty || adding || !!editing || removing);
    return () => onDirty(false);
  }, [dirty, adding, editing, removing, onDirty]);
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
  async function show(
    next: PreparationGraph,
    output: string,
    validateAll = false,
    // The saved draft to check against; a restore passes the record it just received.
    saved: PreparationDraft | null = record,
    // The sample page's first row (#950).
    offset = 0,
    // Scroll the table to the step's column once the sample arrives: only
    // for an explicit step selection or an applied change, never for a
    // background refresh while a form is being typed in (#950).
    focus = false,
  ) {
    const sequence = ++request.current;
    const draft = saved ? { id: saved.id, version: saved.version } : undefined;
    setBusy("preview");
    setError(null);
    setNotice(null);
    try {
      const validation = validateAll
        ? await previewPreparation(workspaceId, next, draft, { offset })
        : null;
      const result = validation?.outputs[output]
        ? validation
        : await previewPreparation(
            workspaceId,
            preparationAt(next, output),
            draft,
            { offset },
          );
      if (sequence !== request.current) return;
      const table = result.outputs[output]!;
      setPreview({ ...table, warnings: result.warnings });
      setSelected(output);
      setPreviewState(canonicalJson(next));
      setPreviewStale(false);
      if (focus) setFocusRequest((count) => count + 1);
      // Only a check of every output proves the marked step is fixed.
      if (validateAll) setStepError(null);
    } catch (failure) {
      if (sequence === request.current) {
        const step = reportFailure(failure, next);
        const shown = preparationAt(next, output);
        if (
          step &&
          validateAll &&
          !shown.nodes.some((node) => node.id === step.nodeId)
        ) {
          // The failure is in another branch: this step still previews.
          try {
            const result = await previewPreparation(workspaceId, shown, draft, {
              offset,
            });
            if (sequence === request.current) {
              setPreview({
                ...result.outputs[output]!,
                warnings: result.warnings,
              });
              setSelected(output);
              setPreviewState(canonicalJson(next));
              setPreviewStale(false);
            }
          } catch {
            if (sequence === request.current) setPreviewStale(true);
          }
          // Keep the last valid sample, marked as out of date, so an open
          // step form and its columns stay usable (#629, #643).
        } else setPreviewStale(true);
      }
      throw failure;
    } finally {
      if (sequence === request.current) setBusy(null);
    }
  }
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
  /** Saves the draft, or saves and publishes it (after its impact check). */
  // A save or publish under way: a second click (before the busy state
  // renders the buttons disabled) sends nothing.
  const persisting = useRef(false);
  async function persist(publish: boolean) {
    if (inputMetadata.loading || inputMetadata.error) return;
    if (persisting.current) return;
    persisting.current = true;
    setError(null);
    setNotice(null);
    setBusy(publish ? "publish" : "save");
    let saved = false;
    const save = async () => {
      const result =
        record && !dirty
          ? { preparation: record }
          : await savePreparation(
              workspaceId,
              {
                name: name.trim(),
                graph,
                ...(record ? { version: record.version } : { projectId }),
              },
              record?.id,
            );
      saved = result.preparation !== record;
      setRecord(result.preparation);
      setSavedState(current);
      onSaved(result.preparation);
      return result.preparation;
    };
    try {
      if (!publish) {
        await save();
        setNotice(t("saved"));
        return;
      }
      const outcome = await publishAfterConfirmation({
        save,
        confirm: (draft) =>
          confirmation.ask(async () => ({
            impact: await readDataImpact(workspaceId, {
              kind: "preparation",
              id: draft.id,
            }),
          })),
        publish: async (draft) => {
          const published = await publishPreparation(
            workspaceId,
            draft.id,
            draft.version,
          );
          setRecord(published.preparation);
          setPublishedGraph(canonicalJson(published.preparation.graph));
          onSaved(published.preparation);
        },
      });
      if (outcome === "published") setNotice(t("publishedNotice"));
      else if (saved) setNotice(t("saved"));
    } catch (failure) {
      // Publishing checks every step and can fail at one.
      reportFailure(failure, graph);
    } finally {
      persisting.current = false;
      setBusy(null);
    }
  }
  async function restore(version?: number) {
    if (!record) return;
    setBusy("history");
    setError(null);
    setNotice(null);
    request.current++;
    let restored: PreparationDraft | null = null;
    try {
      const result =
        version === undefined
          ? await savePreparation(
              workspaceId,
              { name, graph, version: record.version, adoptLatestInputs: true },
              record.id,
            )
          : await restorePreparation(
              workspaceId,
              record.id,
              record.version,
              version,
            );
      const next = result.preparation;
      setRecord(next);
      // Restoring the live release shows the published graph.
      if (version !== undefined && version === record.publishedVersion)
        setPublishedGraph(canonicalJson(next.graph));
      setName(next.name);
      setGraphHistory(startHistory(next.graph));
      setSavedState(canonicalJson({ name: next.name, graph: next.graph }));
      setSelected(next.graph.outputs[0] ?? "");
      setAdding(false);
      setEditing(null);
      setRemoving(false);
      setPreview(null);
      setPreviewState("");
      onSaved(next);
      restored = next;
    } catch (failure) {
      setError(t(`errors.${dataErrorKey(failure)}`));
    } finally {
      setBusy(null);
    }
    if (!restored) return;
    // The restored graph can equal the one with a marked step (adopting the
    // latest inputs never changes it), so check every output again: a passing
    // check clears the marker, a failing one marks the step for this graph.
    const output = restored.graph.outputs[0];
    if (output)
      void show(restored.graph, output, true, restored).catch(() => undefined);
    else setStepError(null);
    // After show(), which clears notices when it starts.
    setNotice(
      t(version === undefined ? "latestInputsNotice" : "restoredNotice"),
    );
  }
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
  /** Opens the form of a step (the selected one by default) and selects it. */
  async function editSelected(nodeId = selected) {
    const node = graph.nodes.find((node) => node.id === nodeId);
    if (!node) return;
    if (nodeId !== selected) setSelected(nodeId);
    const sequence = ++request.current;
    setBusy("preview");
    setError(null);
    setNotice(null);
    try {
      const inputId =
        node.type === "append" ? undefined : preparationStepInputs(node)[0];
      const input = inputId
        ? await previewPreparation(
            workspaceId,
            preparationAt(graph, inputId),
            record ? { id: record.id, version: record.version } : undefined,
          )
        : null;
      if (sequence === request.current)
        setEditing({
          node,
          fields:
            node.type === "append"
              ? (preview?.fields ?? [])
              : inputId
                ? input!.outputs[inputId]!.fields
                : [],
        });
    } catch (failure) {
      if (sequence === request.current) reportFailure(failure, graph);
    } finally {
      if (sequence === request.current) setBusy(null);
    }
  }
  /**
   * Check `next` and apply it. A failure in a step the change did not touch
   * still applies the change and marks that step, so it can be fixed or
   * undone; a failure in a changed step rejects the change.
   */
  async function changeGraph(
    next: PreparationGraph,
    output: string,
    changedIds: string[],
    // A step form is open for the change and can show its failure.
    fromForm = false,
  ) {
    // What the sample and the step markers showed before the check: a
    // refused change leaves the graph, and so both, as they were (#654).
    const staleBefore = previewStale,
      stepErrorBefore = stepError;
    // The applied change is checked below; a draft preview still waiting
    // or running would only repeat it.
    scheduler.cancel();
    setDraftLoading(false);
    try {
      await show(next, output, true, record, 0, true);
    } catch (failure) {
      const outcome = preparationChangeFailure(failure, next, changedIds);
      const reaction = preparationChangeRejection(
        outcome,
        fromForm,
        staleBefore,
      );
      setProposal(reaction.proposal ? next : null);
      if (reaction.previewStale !== null) {
        setPreviewStale(reaction.previewStale);
        // The check marked the refused graph; the shown one keeps its mark.
        setStepError(stepErrorBefore);
      }
      if (reaction.banner === "clear") setError(null);
      if (reaction.banner === "step")
        setError(
          t(
            `errors.${preparationStepErrorKey(
              failure,
              next,
              dataErrorLocation(failure).nodeId!,
            )}`,
          ),
        );
      // The list shows it on the proposed step; the form shows nothing more.
      if (reaction.proposal)
        throw new PreparationStepFailureShown(dataErrorLocation(failure));
      if (outcome !== "applied") throw failure;
    }
    // A step applied unchanged leaves no undo step.
    setGraphHistory((h) => recordChange(h, next));
  }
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
  /** Shows a step's sample and scrolls to its column. */
  function selectStep(nodeId: string) {
    setAdding(false);
    void show(graph, nodeId, false, record, 0, true).catch(() => undefined);
  }
  function travel(step: typeof undoEdit) {
    const present = step(graphHistory).present;
    setGraphHistory(step(graphHistory));
    setAdding(false);
    if (present.outputs[0]) {
      if (!present.outputs.includes(selected)) setSelected(present.outputs[0]);
      void show(present, present.outputs[0], true).catch(() => undefined);
    } else {
      setPreview(null);
      setSelected("");
    }
  }
  /** Sets the first step's dataset (a new preparation, or one source). */
  function changeSource(id: string) {
    const initialSource = graph.nodes.find((n) => n.type === "source");
    const outputId = initialSource?.id ?? "source";
    const next: PreparationGraph = initialSource
      ? replacePreparationStep(graph, outputId, [
          { ...initialSource, datasetId: id },
        ])
      : {
          version: 1,
          nodes: [{ id: outputId, type: "source", datasetId: id }],
          outputs: [outputId],
        };
    setGraphHistory((h) => recordEdit(h, next));
    setSelected(outputId);
    setAdding(false);
    void show(next, outputId).catch(() => undefined);
  }
  function cancelAdding() {
    setAdding(false);
    void show(graph, currentOutput).catch(() => undefined);
  }
  async function applyAdding(nodes: PreparationNode[]) {
    const next = appendPreparation(graph, nodes, currentOutput);
    await changeGraph(
      next,
      currentOutput,
      next.nodes.slice(graph.nodes.length).map((node) => node.id),
      true,
    );
    setAdding(false);
  }
  function cancelEditing() {
    setEditing(null);
    void show(graph, selected).catch(() => undefined);
  }
  async function applyEditing(nodes: PreparationNode[]) {
    if (!editing) return;
    await changeGraph(
      replacePreparationStep(graph, editing.node.id, nodes),
      editing.node.id,
      [editing.node.id],
      true,
    );
    setEditing(null);
  }
  /** Opens the removal of a step (the selected one by default). */
  function startRemoving(nodeId = selected) {
    const node = graph.nodes.find((node) => node.id === nodeId);
    if (!node) return;
    if (nodeId !== selected) {
      setSelected(nodeId);
      void show(graph, nodeId).catch(() => undefined);
    }
    setBypass(preparationStepInputs(node)[0] ?? "");
    setRemoving(true);
  }
  function cancelRemoving() {
    setRemoving(false);
    void show(graph, selected).catch(() => undefined);
  }
  function confirmRemoving() {
    try {
      const next = removePreparationStep(graph, selected, bypass);
      void changeGraph(
        next,
        next.nodes.some((node) => node.id === selected)
          ? selected
          : next.outputs[0]!,
        [],
      )
        .then(() => setRemoving(false))
        .catch(() => undefined);
    } catch (failure) {
      if (failure instanceof PreparationEditError)
        setError(t(`editErrors.${failure.problem}`));
    }
  }
  /** Moves a step (the selected one by default) and selects it. */
  async function moveStep(direction: "up" | "down", nodeId = selected) {
    try {
      await changeGraph(movePreparationStep(graph, nodeId, direction), nodeId, [
        nodeId,
      ]);
    } catch (failure) {
      if (failure instanceof PreparationEditError)
        setError(t(`editErrors.${failure.problem}`));
    }
  }
  /**
   * Duplicates a step with one input: the copy goes right before it, so
   * the outputs keep their identity; a copied calculation gets a column
   * of its own. The copy is selected.
   */
  async function duplicateStep(nodeId: string) {
    const node = graph.nodes.find((node) => node.id === nodeId);
    if (!node) return;
    const taken = new Set(graph.nodes.map((node) => node.id));
    let id = newDataId();
    while (taken.has(id)) id = newDataId();
    try {
      await changeGraph(
        duplicatePreparationStep(
          graph,
          nodeId,
          node.type === "calculate"
            ? {
                id,
                fieldId: newDataId(),
                name: t("preparationEditor.copyName", { name: node.name }),
              }
            : { id },
        ),
        id,
        [id],
      );
    } catch (failure) {
      if (failure instanceof PreparationEditError)
        setError(t(`editErrors.${failure.problem}`));
    }
  }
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
    save: () => persist(false),
    publish: () => persist(true),
    restore,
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
