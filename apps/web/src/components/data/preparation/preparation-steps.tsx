"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { PreparationGraph, PreparationNode } from "@netrics/domain";
import { appendPreparation } from "@/lib/data-editing";
import { recordEdit, redoEdit, undoEdit } from "@/lib/edit-history";
import {
  PreparationEditError,
  preparationFieldName,
  preparationStepInputs,
  preparationStepStates,
  removePreparationStep,
  replacePreparationStep,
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
    setSelected,
    shownStepError,
    fields,
    adding,
    setAdding,
    editing,
    removing,
    show,
    record,
    preview,
    previewStale,
    openers,
    graphHistory,
    setGraphHistory,
    setPreview,
  },
}: {
  editor: PreparationEditorController;
}) {
  const initialSource = graph.nodes.find((n) => n.type === "source");
  function changeSource(id: string) {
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
        disabled={
          !!busy ||
          inputMetadata.loading ||
          !!inputMetadata.error ||
          adding ||
          !!editing ||
          removing
        }
        onSelect={(nodeId) => {
          setAdding(false);
          void show(graph, nodeId, false, record, 0, true).catch(
            () => undefined,
          );
        }}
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
        onClick={() => setAdding(true)}
      >
        {t("addStep")}
      </button>
      {(
        [
          ["undo", undoEdit, graphHistory.past.length],
          ["redo", redoEdit, graphHistory.future.length],
        ] as const
      ).map(([key, step, available]) => (
        <button
          key={key}
          type="button"
          disabled={
            !available ||
            !!busy ||
            inputMetadata.loading ||
            !!inputMetadata.error ||
            adding ||
            !!editing ||
            removing
          }
          onClick={() => {
            const present = step(graphHistory).present;
            setGraphHistory(step(graphHistory));
            setAdding(false);
            if (present.outputs[0]) {
              if (!present.outputs.includes(selected))
                setSelected(present.outputs[0]);
              void show(present, present.outputs[0], true).catch(
                () => undefined,
              );
            } else {
              setPreview(null);
              setSelected("");
            }
          }}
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
    stepFormTitle,
    removing,
    setRemoving,
    selectedNode,
    bypass,
    setBypass,
    busy,
    graph,
    selected,
    changeGraph,
    setError,
    show,
    sources,
    editing,
    setEditing,
    record,
    drafts: { setDraftNodes },
    adding,
    setAdding,
    preview,
    currentOutput,
    fields,
  },
}: {
  editor: PreparationEditorController;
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
      <h3 id={stepPanelTitleId}>{t(stepFormTitle!)}</h3>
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
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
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
              }}
            >
              {t("removeStep")}
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                setRemoving(false);
                void show(graph, selected).catch(() => undefined);
              }}
            >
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
          onCancel={() => {
            setEditing(null);
            void show(graph, selected).catch(() => undefined);
          }}
          onApply={async (nodes) => {
            await changeGraph(
              replacePreparationStep(graph, editing.node.id, nodes),
              editing.node.id,
              [editing.node.id],
              true,
            );
            setEditing(null);
          }}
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
          onCancel={() => {
            setAdding(false);
            void show(graph, currentOutput).catch(() => undefined);
          }}
          onApply={async (nodes) => {
            const next = appendPreparation(graph, nodes, currentOutput);
            await changeGraph(
              next,
              currentOutput,
              next.nodes.slice(graph.nodes.length).map((node) => node.id),
              true,
            );
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}

/**
 * Focus around the open step form: its panel takes focus when it opens and
 * keeps it through a failed check; when it closes, focus goes back to the
 * control that opened it.
 */
export function useStepPanelFocus({
  removing,
  editing,
  adding,
  preview,
  selectedNode,
  busy,
}: {
  removing: boolean;
  editing: object | null;
  adding: boolean;
  preview: object | null;
  selectedNode: PreparationNode | undefined;
  busy: string | null;
}) {
  // The open step form's panel sits between the step list and the sample,
  // outside the sample's scrolling table, and takes focus when it opens
  // (#628).
  const stepFormTitle =
    removing && selectedNode
      ? ("removeStep" as const)
      : editing
        ? ("editStep" as const)
        : adding && preview
          ? ("addStep" as const)
          : null;
  const stepPanel = useRef<HTMLElement>(null),
    stepPanelTitleId = useId();
  useEffect(() => {
    if (stepFormTitle) stepPanel.current?.focus();
  }, [stepFormTitle]);
  // A form kept open after a failed check keeps focus in its panel: the
  // apply button it was on is disabled while the check runs.
  useEffect(() => {
    const panel = stepPanel.current;
    if (
      panel &&
      !busy &&
      (!document.activeElement || document.activeElement === document.body)
    )
      panel.focus();
  }, [busy, stepFormTitle]);
  // When the form closes (applied, cancelled, removed), focus goes back to
  // the control that opened it, or to the selected step when that control
  // is no longer available.
  const openForm = removing
    ? ("removeStep" as const)
    : editing
      ? ("editStep" as const)
      : adding
        ? ("addStep" as const)
        : null;
  const openers = useRef<
      Partial<Record<NonNullable<typeof openForm>, HTMLButtonElement | null>>
    >({}),
    stepsAside = useRef<HTMLElement>(null),
    lastForm = useRef(openForm);
  const [returnFocus, setReturnFocus] = useState<typeof openForm>(null);
  useEffect(() => {
    if (lastForm.current && !openForm) setReturnFocus(lastForm.current);
    lastForm.current = openForm;
  }, [openForm]);
  useEffect(() => {
    if (!returnFocus || busy) return;
    setReturnFocus(null);
    const opener = openers.current[returnFocus];
    (opener && !opener.disabled
      ? opener
      : stepsAside.current?.querySelector<HTMLButtonElement>(
          '[aria-current="step"]:not(:disabled)',
        )
    )?.focus();
  }, [returnFocus, busy]);
  return { stepFormTitle, stepPanel, stepPanelTitleId, openers, stepsAside };
}
