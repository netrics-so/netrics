"use client";
import { formatDataFormula } from "@netrics/domain";
import { writeAutoPreview } from "@/lib/auto-preview";
import {
  movePreparationStep,
  PreparationEditError,
  preparationMoveProblem,
  preparationRemovalProblem,
  preparationStepInputs,
} from "@/lib/preparation-editing";
import { PreviewNotes } from "../preview-notes";
import { PreviewTable } from "../preview-table";
import { SamplePager } from "../sample-pager";
import { browserStorage } from "./preparation-drafts";
import type { PreparationEditorController } from "./use-preparation-editor";

/** The selected step's sample, its step actions and the preview switch. */
export function PreparationPreview({
  editor: {
    t,
    graph,
    selected,
    selectedNode,
    busy,
    inputMetadata,
    formOpen,
    adding,
    editing,
    preview,
    previewStale,
    proposal,
    focusRequest,
    drafts: {
      draftNodes,
      draftShown,
      draftLoading,
      draftFailure,
      draftMessage,
      autoPreview,
      setAutoPreview,
    },
    draftTarget,
    draftUnchanged,
    draftKey,
    previewDraft,
    show,
    record,
    openers,
    editSelected,
    changeGraph,
    setError,
    setBypass,
    setRemoving,
  },
}: {
  editor: PreparationEditorController;
}) {
  // An open form shows its draft's sample once one previewed (#950); what
  // goes with the sample comes from the target that produced it.
  const shownDraft = formOpen && !draftUnchanged ? draftShown : null;
  const shownSample = shownDraft ? shownDraft.sample : preview;
  const shownNode = shownDraft
    ? shownDraft.target.graph.nodes.find(
        (node) => node.id === shownDraft.target.output,
      )
    : graph.nodes.find((node) => node.id === selected);
  const shownCalculation =
    shownNode?.type === "calculate" ? shownNode : undefined;
  // Out of date: a shown draft sample is when the form's newer step failed
  // (or was refused on apply); the step's own sample when its last check
  // failed or the open form's step fails.
  const draftFailed = !!draftFailure || !!draftMessage;
  const sampleStale = shownDraft
    ? !!proposal || draftFailed
    : previewStale || (formOpen && !proposal && draftFailed);
  // A page of the shown draft sample would replace the newer step's
  // preview that is waiting or running, so paging waits for it.
  const pagingWaits =
    !!shownDraft && autoPreview && !!draftKey && draftKey !== shownDraft.key;
  const draftIncomplete = (!!adding || !!editing) && draftNodes === null;
  // An open form previews its step as it stands; with no step to preview
  // (incomplete, or a change the editor refuses) there is nothing to ask.
  const draftUnpreviewable = (!!adding || !!editing) && !draftTarget;
  const moveUp = selectedNode
    ? preparationMoveProblem(graph, selected, "up")
    : "missingStep";
  const moveDown = selectedNode
    ? preparationMoveProblem(graph, selected, "down")
    : "missingStep";
  const removal = selectedNode
    ? preparationRemovalProblem(graph, selected)
    : "missingStep";
  async function move(direction: "up" | "down") {
    try {
      await changeGraph(
        movePreparationStep(graph, selected, direction),
        selected,
        [selected],
      );
    } catch (failure) {
      if (failure instanceof PreparationEditError)
        setError(t(`editErrors.${failure.problem}`));
    }
  }
  return (
    <div className="data-preview-panel">
      <div className="data-preview-header">
        <div>
          <h3>{t("sample")}</h3>
          <p className="page-meta">{t("sampleHint")}</p>
        </div>
        <div className="data-preview-controls">
          <label className="data-auto-preview">
            <input
              type="checkbox"
              checked={autoPreview}
              onChange={(event) => {
                setAutoPreview(event.target.checked);
                writeAutoPreview(browserStorage(), event.target.checked);
              }}
            />
            {t("autoPreview")}
          </label>
          <button
            type="button"
            disabled={
              !!busy ||
              inputMetadata.loading ||
              !!inputMetadata.error ||
              !selected ||
              draftUnpreviewable
            }
            onClick={() => {
              // An open form previews its step as it stands.
              if (draftKey && draftTarget) previewDraft(draftTarget, 0, 0);
              else void show(graph, selected).catch(() => undefined);
            }}
          >
            {t(busy === "preview" ? "previewing" : "preview")}
          </button>
        </div>
      </div>
      {selectedNode ? (
        <div className="data-step-actions">
          <div className="data-form-actions">
            <button
              type="button"
              disabled={
                !!busy ||
                inputMetadata.loading ||
                !!inputMetadata.error ||
                formOpen
              }
              ref={(button) => {
                openers.current.editStep = button;
              }}
              onClick={() => void editSelected()}
            >
              {t("editStep")}
            </button>
            <button
              type="button"
              disabled={
                !!busy ||
                inputMetadata.loading ||
                !!inputMetadata.error ||
                formOpen ||
                !!moveUp
              }
              title={moveUp ? t(`editErrors.${moveUp}`) : undefined}
              onClick={() => void move("up")}
            >
              {t("moveStepUp")}
            </button>
            <button
              type="button"
              disabled={
                !!busy ||
                inputMetadata.loading ||
                !!inputMetadata.error ||
                formOpen ||
                !!moveDown
              }
              title={moveDown ? t(`editErrors.${moveDown}`) : undefined}
              onClick={() => void move("down")}
            >
              {t("moveStepDown")}
            </button>
            <button
              type="button"
              disabled={
                !!busy ||
                inputMetadata.loading ||
                !!inputMetadata.error ||
                formOpen ||
                !!removal
              }
              ref={(button) => {
                openers.current.removeStep = button;
              }}
              title={removal ? t(`editErrors.${removal}`) : undefined}
              onClick={() => {
                setBypass(preparationStepInputs(selectedNode)[0] ?? "");
                setRemoving(true);
              }}
            >
              {t("removeStep")}
            </button>
          </div>
          <p className="help">
            {graph.outputs.includes(selected)
              ? removal
                ? t("editErrors.outputIdentity")
                : t("outputRemovalHint")
              : t("stepMoveHint")}
          </p>
          {formOpen ? <p className="help">{t("finishStep")}</p> : null}
        </div>
      ) : null}
      <PreviewTable
        fields={shownSample?.fields ?? []}
        rows={shownSample?.rows ?? []}
        loading={busy === "preview"}
        refreshing={draftLoading}
        focusColumn={shownCalculation?.fieldId}
        focusRequest={focusRequest}
      />
      {shownSample ? (
        <SamplePager
          sample={shownSample}
          disabled={!!busy || draftLoading || pagingWaits}
          onPage={(offset) => {
            // The rows shown are paged, whatever the form says now.
            if (shownDraft) previewDraft(shownDraft.target, offset, 0);
            else
              void show(graph, selected, false, record, offset).catch(
                () => undefined,
              );
          }}
        />
      ) : null}
      {draftIncomplete ? (
        <p className="help" role="status">
          {t("stepIncomplete")}
        </p>
      ) : null}
      {draftMessage ? (
        <p className="error" role="alert">
          {draftMessage}
        </p>
      ) : null}
      {shownSample && sampleStale ? (
        <p className="help" role="status">
          {t("sampleOutdated")}
        </p>
      ) : null}
      <PreviewNotes warnings={shownSample?.warnings ?? []} />
      {shownCalculation && shownSample ? (
        <p className="data-formula-summary">
          {formatDataFormula(shownCalculation.expression, shownSample.fields)}
        </p>
      ) : null}
    </div>
  );
}
