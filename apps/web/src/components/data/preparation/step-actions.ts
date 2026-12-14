"use client";
import type { Dispatch, SetStateAction } from "react";
import type { PreparationGraph, PreparationNode } from "@netrics/domain";
import { previewPreparation, type PreparationDraft } from "@/lib/data-api";
import {
  appendPreparation,
  newDataId,
  preparationAt,
  dataErrorLocation,
} from "@/lib/data-editing";
import {
  recordChange,
  recordEdit,
  undoEdit,
  type EditHistory,
} from "@/lib/edit-history";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  duplicatePreparationStep,
  movePreparationStep,
  PreparationEditError,
  removePreparationStep,
  replacePreparationStep,
  preparationStepInputs,
  preparationChangeFailure,
  preparationChangeRejection,
  preparationStepErrorKey,
  PreparationStepFailureShown,
} from "@/lib/preparation-editing";
import type { DraftRecordController } from "../editor/use-draft-record";
import type { useDraftState } from "./preparation-drafts";
import type { StepEditing } from "./step-panel-focus";
import type { useStepSample } from "./use-step-sample";

type Sample = ReturnType<typeof useStepSample>;
type Draft = DraftRecordController<PreparationDraft>;

/**
 * What the preparation editor does to its steps: open a step's form,
 * check and apply a change (a failure in a changed step refuses it),
 * select a step, undo and redo, change the first dataset, add, edit,
 * remove, move and duplicate a step. Called on each render with the
 * editor's state; the actions read and set it.
 */
export function stepActions({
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
}: Pick<
  Sample,
  | "preview"
  | "setPreview"
  | "previewStale"
  | "setPreviewStale"
  | "stepError"
  | "setStepError"
  | "request"
  | "reportFailure"
  | "show"
> &
  Pick<Draft, "record" | "setBusy" | "setError" | "setNotice"> &
  Pick<ReturnType<typeof useDraftState>, "scheduler" | "setDraftLoading"> & {
    t: WebTranslator<"data">;
    workspaceId: string;
    graph: PreparationGraph;
    graphHistory: EditHistory<PreparationGraph>;
    setGraphHistory: Dispatch<SetStateAction<EditHistory<PreparationGraph>>>;
    selected: string;
    setSelected: Dispatch<SetStateAction<string>>;
    currentOutput: string;
    editing: StepEditing | null;
    setEditing: Dispatch<SetStateAction<StepEditing | null>>;
    setAdding: Dispatch<SetStateAction<boolean>>;
    setRemoving: Dispatch<SetStateAction<boolean>>;
    bypass: string;
    setBypass: Dispatch<SetStateAction<string>>;
    setProposal: Dispatch<SetStateAction<PreparationGraph | null>>;
  }) {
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
  };
}
