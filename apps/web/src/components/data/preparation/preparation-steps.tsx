"use client";
import {
  preparationFieldName,
  preparationStepInputs,
  preparationStepStates,
} from "@/lib/preparation-editing";
import { PreparationStepList } from "./preparation-step-list";
import { StepForm } from "./step-form";
import type { PreparationEditorController } from "./use-preparation-editor";

/** The side column: the name, the source, the steps, undo and redo. */
export function PreparationSteps({
  editor: {
    t,
    initial,
    nameId,
    sourceSelectId,
    stepsAside,
    name,
    setName,
    busy,
    graph,
    inputMetadata,
    sources,
    listGraph,
    selected,
    shownStepError,
    fields,
    adding,
    editing,
    removing,
    record,
    preview,
    previewStale,
    openers,
    canUndo,
    canRedo,
    undo,
    redo,
    selectStep,
    changeSource,
    startAdding,
    locked,
  },
}: {
  editor: PreparationEditorController;
}) {
  const initialSource = graph.nodes.find((n) => n.type === "source");
  return (
    <aside className="data-steps" ref={stepsAside}>
      <div className="field">
        <label htmlFor={nameId}>{t("preparationName")}</label>
        <input
          id={nameId}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={!!busy}
        />
      </div>
      {!initial || graph.nodes.length <= 1 ? (
        <div className="field">
          <label htmlFor={sourceSelectId}>{t("sourceName")}</label>
          <select
            id={sourceSelectId}
            value={
              initialSource?.type === "source" ? initialSource.datasetId : ""
            }
            disabled={
              !!busy ||
              inputMetadata.loading ||
              !!inputMetadata.error ||
              graph.nodes.length > 1
            }
            onChange={(e) => changeSource(e.target.value)}
          >
            <option value="" disabled>
              {t("chooseSource")}
            </option>
            {sources
              .filter(
                (source) =>
                  !initial ||
                  !source.id.startsWith("prepared:" + initial.id + ":"),
              )
              .map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
          </select>
        </div>
      ) : null}
      <h3>{t("steps")}</h3>
      <PreparationStepList
        nodes={listGraph.nodes}
        selected={selected}
        states={
          shownStepError
            ? preparationStepStates(listGraph, shownStepError.nodeId)
            : new Map()
        }
        failure={
          shownStepError
            ? {
                message: t(`errors.${shownStepError.key}`),
                ...(shownStepError.fieldId
                  ? {
                      column: preparationFieldName(
                        listGraph,
                        sources,
                        shownStepError.fieldId,
                        fields,
                      ),
                    }
                  : {}),
              }
            : null
        }
        label={(node) => ({
          title:
            node.type === "source"
              ? (sources.find((s) => s.id === node.datasetId)?.name ??
                t("source"))
              : t(node.type),
          ...(node.type === "calculate" ? { detail: node.name } : {}),
        })}
        disabled={locked}
        onSelect={selectStep}
      />
      <button
        type="button"
        disabled={
          !graph.outputs.length ||
          !!busy ||
          inputMetadata.loading ||
          !!inputMetadata.error ||
          adding ||
          !!editing ||
          removing ||
          !preview ||
          previewStale ||
          !graph.outputs.includes(selected)
        }
        ref={(button) => {
          openers.current.addStep = button;
        }}
        onClick={startAdding}
      >
        {t("addStep")}
      </button>
      {(
        [
          ["undo", undo, canUndo],
          ["redo", redo, canRedo],
        ] as const
      ).map(([key, step, available]) => (
        <button
          key={key}
          type="button"
          disabled={!available || locked}
          onClick={step}
        >
          {t(key)}
        </button>
      ))}
      <p className="page-meta">{t("outputHint")}</p>
      {record?.publishedVersion ? (
        <p className="help">{t("preparationAdoptionHint")}</p>
      ) : null}
    </aside>
  );
}

/** The open step form: add, edit or remove a step. */
export function PreparationStepPanel({
  editor: {
    t,
    workspaceId,
    stepPanel,
    stepPanelTitleId,
    removing,
    selectedNode,
    bypass,
    setBypass,
    busy,
    graph,
    sources,
    editing,
    record,
    drafts: { setDraftNodes },
    adding,
    preview,
    currentOutput,
    fields,
    cancelAdding,
    applyAdding,
    cancelEditing,
    applyEditing,
    cancelRemoving,
    confirmRemoving,
  },
  title,
}: {
  editor: PreparationEditorController;
  /** The open form's title key. */
  title: "addStep" | "editStep" | "removeStep";
}) {
  const nodeLabel = (nodeId: string) => {
    const node = graph.nodes.find((node) => node.id === nodeId);
    return node?.type === "source"
      ? (sources.find((source) => source.id === node.datasetId)?.name ??
          node.datasetId)
      : node?.type === "calculate"
        ? node.name
        : node
          ? t(node.type)
          : nodeId;
  };
  return (
    <section
      ref={stepPanel}
      className="data-step-panel"
      aria-labelledby={stepPanelTitleId}
      tabIndex={-1}
    >
      <h3 id={stepPanelTitleId}>{t(title)}</h3>
      {removing && selectedNode ? (
        <div
          className="data-step-form"
          role="group"
          aria-label={t("removeStep")}
        >
          <p>{t("removeStepHint")}</p>
          {preparationStepInputs(selectedNode).length > 1 ? (
            <label className="field">
              {t("continueInput")}
              <select
                value={bypass}
                onChange={(event) => setBypass(event.target.value)}
              >
                {preparationStepInputs(selectedNode).map((nodeId) => (
                  <option key={nodeId} value={nodeId}>
                    {nodeLabel(nodeId)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="data-form-actions">
            <button type="button" disabled={!!busy} onClick={confirmRemoving}>
              {t("removeStep")}
            </button>
            <button type="button" disabled={!!busy} onClick={cancelRemoving}>
              {t("cancel")}
            </button>
          </div>
        </div>
      ) : null}
      {editing ? (
        <StepForm
          key={editing.node.id}
          workspaceId={workspaceId}
          draft={
            record ? { id: record.id, version: record.version } : undefined
          }
          input={preparationStepInputs(editing.node)[0] ?? ""}
          graph={graph}
          initial={editing.node}
          fields={editing.fields}
          sources={sources.filter(
            (source) =>
              !record || !source.id.startsWith("prepared:" + record.id + ":"),
          )}
          busy={!!busy}
          onDraft={setDraftNodes}
          onCancel={cancelEditing}
          onApply={applyEditing}
        />
      ) : null}
      {adding && preview ? (
        <StepForm
          key={currentOutput}
          workspaceId={workspaceId}
          draft={
            record ? { id: record.id, version: record.version } : undefined
          }
          input={currentOutput}
          fields={fields}
          graph={graph}
          sources={sources.filter(
            (s) => !record || !s.id.startsWith("prepared:" + record.id + ":"),
          )}
          busy={!!busy}
          onDraft={setDraftNodes}
          onCancel={cancelAdding}
          onApply={applyAdding}
        />
      ) : null}
    </section>
  );
}
