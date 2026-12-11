"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PreparationNode } from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { dataErrorKey } from "@/lib/data-editing";
import {
  preparationDuplicateProblem,
  preparationFieldName,
  preparationMoveProblem,
  preparationRemovalProblem,
  preparationStepInputs,
  preparationStepStates,
} from "@/lib/preparation-editing";
import { DatasetSelect } from "../fields/dataset-select";
import { PreparationStepList } from "./preparation-step-list";
import { operations } from "./step-kinds";
import { StepForm } from "./step-form";
import type { PreparationEditorController } from "./use-preparation-editor";

/**
 * The editor's left pane: the name, the dataset it starts from, then the
 * steps, each a row with its menu (move, duplicate, remove) and, while it
 * is open, its form under it; "Add a step" at the end opens the kinds.
 */
export function PreparationSteps({
  editor,
}: {
  editor: PreparationEditorController;
}) {
  const {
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
    formOpen,
    editing,
    removing,
    adding,
    preview,
    previewStale,
    record,
    dirty,
    openers,
    canUndo,
    canRedo,
    undo,
    redo,
    selectStep,
    changeSource,
    startAdding,
    editSelected,
    moveStep,
    duplicateStep,
    startRemoving,
    restore,
    locked,
    stepFormTitle,
  } = editor;
  const initialSource = graph.nodes.find((n) => n.type === "source");
  // A step moved by its menu keeps the focus once the check is back.
  const stepButtons = useRef(new Map<string, HTMLButtonElement>());
  const [focusStep, setFocusStep] = useState<string | null>(null);
  useEffect(() => {
    if (!focusStep || locked) return;
    setFocusStep(null);
    stepButtons.current.get(focusStep)?.focus();
  }, [focusStep, locked]);
  const unavailable = !!busy || inputMetadata.loading || !!inputMetadata.error;
  // Why a step's actions wait (a check or the input versions loading), or
  // why they cannot run (the input versions failed to load), in words.
  const waiting = inputMetadata.error
    ? t(`errors.${dataErrorKey(inputMetadata.error)}`)
    : t("preparationEditor.waitForCheck");
  const label = (node: PreparationNode) => ({
    title:
      node.type === "source"
        ? (sources.find((s) => s.id === node.datasetId)?.name ?? t("source"))
        : t(node.type),
    ...(node.type === "calculate" ? { detail: node.name } : {}),
  });
  const reason = (problem: string | null) =>
    problem
      ? t(`editErrors.${problem as "missingStep"}`)
      : formOpen
        ? t("finishStep")
        : undefined;
  // A source's form changes its dataset, as its menu item says.
  const panelTitle: PanelTitle | null =
    stepFormTitle === "editStep" && editing?.node.type === "source"
      ? "preparationEditor.changeDataset"
      : stepFormTitle;
  const panel = (content: ReactNode) =>
    panelTitle ? (
      <StepPanel editor={editor} title={panelTitle}>
        {content}
      </StepPanel>
    ) : null;
  const addBlocked = formOpen
    ? t("finishStep")
    : !graph.outputs.includes(selected)
      ? t("preparationEditor.addStepOutputOnly")
      : undefined;
  return (
    <div ref={stepsAside} className="flex flex-col gap-6 p-1 pb-6">
      {record?.restoredFromVersion ? (
        <Banner
          tone="info"
          title={t("restoredInputs", { version: record.restoredFromVersion })}
          action={
            <Button
              variant="secondary"
              size="small"
              disabled={locked || dirty}
              disabledReason={dirty ? t("historyUnsaved") : undefined}
              onClick={() => void restore()}
            >
              {t("adoptLatestInputs")}
            </Button>
          }
        />
      ) : null}
      <div className="grid gap-4 phone:grid-cols-2">
        <Field label={t("preparationName")}>
          <Input
            id={nameId}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!!busy}
          />
        </Field>
        {/* Until there is a source; then the source's row and its menu
            (Change dataset) hold it. */}
        {!initialSource ? (
          <DatasetSelect
            id={sourceSelectId}
            label={t("sourceName")}
            value={null}
            disabled={unavailable}
            onChange={changeSource}
            sources={sources.filter(
              (source) =>
                !initial ||
                !source.id.startsWith("prepared:" + initial.id + ":"),
            )}
          />
        ) : null}
      </div>
      <section
        aria-labelledby={`${nameId}-steps`}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2
            id={`${nameId}-steps`}
            className="m-0 min-w-0 text-[17px] font-semibold tracking-[-0.01em] text-ink"
          >
            {t("steps")}
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="small"
              disabled={!canUndo || locked}
              onClick={undo}
            >
              {t("undo")}
            </Button>
            <Button
              variant="ghost"
              size="small"
              disabled={!canRedo || locked}
              onClick={redo}
            >
              {t("redo")}
            </Button>
          </div>
        </div>
        {listGraph.nodes.length ? (
          <PreparationStepList
            title={t("steps")}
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
            label={label}
            disabled={locked}
            onSelect={selectStep}
            stepRef={(nodeId) => (button) => {
              if (button) stepButtons.current.set(nodeId, button);
              else stepButtons.current.delete(nodeId);
            }}
            actions={(node, title) => {
              const up = preparationMoveProblem(graph, node.id, "up"),
                down = preparationMoveProblem(graph, node.id, "down"),
                copy = preparationDuplicateProblem(graph, node.id),
                removal = preparationRemovalProblem(graph, node.id);
              const move = (direction: "up" | "down") => {
                void moveStep(direction, node.id).then(() =>
                  setFocusStep(node.id),
                );
              };
              return (
                <>
                  {node.id === selected &&
                  !formOpen &&
                  node.type !== "source" ? (
                    <Button
                      variant="secondary"
                      size="small"
                      icon="pencil"
                      aria-label={t("editStep")}
                      disabled={unavailable}
                      disabledReason={waiting}
                      ref={(button) => {
                        openers.current.editStep = button;
                      }}
                      onClick={() => void editSelected()}
                    >
                      {t("preparationEditor.editShort")}
                    </Button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <IconButton
                          icon="more"
                          variant="ghost"
                          label={t("preparationEditor.stepActions", {
                            name: node.type === "calculate" ? node.name : title,
                          })}
                          disabled={locked}
                          disabledReason={formOpen ? t("finishStep") : waiting}
                        />
                      }
                    />
                    <DropdownMenuContent align="end">
                      {node.type === "source" ? (
                        // A source changes its dataset (its form opens
                        // under it); it does not move or duplicate.
                        <DropdownMenuItem
                          disabled={formOpen || unavailable}
                          disabledReason={formOpen ? t("finishStep") : waiting}
                          onClick={() => void editSelected(node.id)}
                        >
                          {t("preparationEditor.changeDataset")}
                        </DropdownMenuItem>
                      ) : (
                        <>
                          <DropdownMenuItem
                            disabled={formOpen || !!up}
                            disabledReason={reason(up)}
                            onClick={() => move("up")}
                          >
                            {t("moveStepUp")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={formOpen || !!down}
                            disabledReason={reason(down)}
                            onClick={() => move("down")}
                          >
                            {t("moveStepDown")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={formOpen || !!copy}
                            disabledReason={
                              copy
                                ? t("preparationEditor.duplicateUnavailable")
                                : reason(null)
                            }
                            onClick={() => void duplicateStep(node.id)}
                          >
                            {t("preparationEditor.duplicateStep")}
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        tone="danger"
                        disabled={formOpen || !!removal}
                        disabledReason={reason(removal)}
                        onClick={() => startRemoving(node.id)}
                      >
                        {t("removeStep")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              );
            }}
            under={(node) =>
              node.id === selected && (editing || removing)
                ? panel(
                    removing ? (
                      <RemoveStep editor={editor} />
                    ) : (
                      <EditStep editor={editor} />
                    ),
                  )
                : null
            }
          />
        ) : (
          <EmptyState
            icon="database"
            title={t("preparationEditor.chooseSourceFirst")}
            description={t("emptyPreparationsHint")}
          />
        )}
        {listGraph.nodes.length ? (
          <div>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="secondary"
                    icon="plus"
                    ref={(button) => {
                      openers.current.addStep = button;
                    }}
                    disabled={
                      !graph.outputs.length ||
                      locked ||
                      !preview ||
                      previewStale ||
                      !graph.outputs.includes(selected)
                    }
                    disabledReason={addBlocked}
                  >
                    {t("addStep")}
                  </Button>
                }
              />
              <DropdownMenuContent align="start">
                {operations.map((kind) => (
                  <DropdownMenuItem
                    key={kind}
                    onClick={() => startAdding(kind)}
                  >
                    {t(kind)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
        {adding && preview ? panel(<AddStep editor={editor} />) : null}
        {listGraph.nodes.length ? (
          <p className="m-0 text-[13px] text-ink-muted">{t("outputHint")}</p>
        ) : null}
        {record?.publishedVersion ? (
          <p className="m-0 text-[13px] text-ink-muted">
            {t("preparationAdoptionHint")}
          </p>
        ) : null}
      </section>
    </div>
  );
}

type PanelTitle =
  "addStep" | "editStep" | "removeStep" | "preparationEditor.changeDataset";

/**
 * The open step form's panel (add, edit or remove): named by its title,
 * it takes the focus when it opens and keeps it through a failed check.
 */
function StepPanel({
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
function RemoveStep({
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
        <Button variant="secondary" disabled={!!busy} onClick={cancelRemoving}>
          {t("cancel")}
        </Button>
      </Actions>
    </div>
  );
}

/** The selected step's form. */
function EditStep({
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
function AddStep({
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
