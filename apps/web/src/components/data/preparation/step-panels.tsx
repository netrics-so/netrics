"use client";
import type { ReactNode } from "react";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import { preparationStepInputs } from "@/lib/preparation-editing";
import { StepForm } from "./step-form";
import type { PreparationEditorController } from "./use-preparation-editor";

/*
 * The preparation editor's step panels: the open panel (add, edit or
 * remove a step) and what each holds.
 */

export type PanelTitle =
  "addStep" | "editStep" | "removeStep" | "preparationEditor.changeDataset";

/**
 * The open step form's panel (add, edit or remove): named by its title,
 * it takes the focus when it opens and keeps it through a failed check.
 */
export function StepPanel({
  editor: { t, stepPanel, stepPanelTitleId },
  title,
  children,
}: {
  editor: PreparationEditorController;
  title: PanelTitle;
  children: ReactNode;
}) {
  return (
    <section
      ref={stepPanel}
      aria-labelledby={stepPanelTitleId}
      tabIndex={-1}
      className="flex min-w-0 flex-col overflow-clip rounded-card bg-surface shadow-raised ring-1 ring-line outline-none focus-visible:focus-ring motion-safe:animate-rise-in"
    >
      <h3
        id={stepPanelTitleId}
        className="m-0 px-4 pt-3.5 text-[15px] font-semibold text-ink"
      >
        {t(title)}
      </h3>
      {children}
    </section>
  );
}

/** Removes the selected step, choosing what continues after a merge. */
export function RemoveStep({
  editor: {
    t,
    graph,
    sources,
    selectedNode,
    bypass,
    setBypass,
    busy,
    cancelRemoving,
    confirmRemoving,
  },
}: {
  editor: PreparationEditorController;
}) {
  if (!selectedNode) return null;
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
  const inputs = preparationStepInputs(selectedNode);
  return (
    <div
      role="group"
      aria-label={t("removeStep")}
      className="flex flex-col gap-4 p-4"
    >
      <p className="m-0 text-ink-muted">{t("removeStepHint")}</p>
      {graph.outputs.includes(selectedNode.id) ? (
        // Where the person decides: what removing the output's last
        // operation does to the output models read.
        <p className="m-0 text-ink-muted">{t("outputRemovalHint")}</p>
      ) : null}
      {inputs.length > 1 ? (
        <Field label={t("continueInput")}>
          <Select
            value={bypass}
            onValueChange={setBypass}
            options={inputs.map((nodeId) => ({
              value: nodeId,
              label: nodeLabel(nodeId),
            }))}
          />
        </Field>
      ) : null}
      <Actions>
        <Button
          variant="danger"
          icon="trash"
          disabled={!!busy}
          onClick={confirmRemoving}
        >
          {t("removeStep")}
        </Button>
        <Button variant="ghost" disabled={!!busy} onClick={cancelRemoving}>
          {t("cancel")}
        </Button>
      </Actions>
    </div>
  );
}

/** The selected step's form. */
export function EditStep({
  editor: {
    workspaceId,
    editing,
    record,
    graph,
    sources,
    busy,
    drafts: { setDraftNodes },
    cancelEditing,
    applyEditing,
  },
}: {
  editor: PreparationEditorController;
}) {
  if (!editing) return null;
  return (
    <StepForm
      key={editing.node.id}
      workspaceId={workspaceId}
      draft={record ? { id: record.id, version: record.version } : undefined}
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
  );
}

/** A new step's form, after the last step. */
export function AddStep({
  editor: {
    workspaceId,
    record,
    graph,
    sources,
    busy,
    fields,
    currentOutput,
    addingKind,
    drafts: { setDraftNodes },
    cancelAdding,
    applyAdding,
  },
}: {
  editor: PreparationEditorController;
}) {
  return (
    <StepForm
      key={currentOutput}
      workspaceId={workspaceId}
      draft={record ? { id: record.id, version: record.version } : undefined}
      input={currentOutput}
      kind={addingKind}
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
  );
}
