"use client";
import { draftHeader } from "../editor/draft-header";
import type { PreparationEditorController } from "./use-preparation-editor";
import type { PageActions } from "@netrics/ui/components/page-header";

/**
 * The editor's header, as EditorFrame's props (draftHeader): the name,
 * its release state, Publish, Save, and History with the host's actions
 * (Move to project, Delete) in the overflow menu. A disabled Save or
 * Publish says why: a step form is open, no source, no name, nothing to
 * save, a failed step, or no check of the current steps yet.
 */
export function preparationHeader(
  {
    t,
    name,
    record,
    unpublishedChanges,
    busy,
    inputMetadata,
    formOpen,
    graph,
    dirty,
    save,
    publish,
    previewState,
    graphSignature,
    shownStepError,
  }: PreparationEditorController,
  {
    onHistory,
    menuActions,
  }: {
    /** Opens the version history. */
    onHistory: () => void;
    /** The host's PageActions after History. */
    menuActions?: PageActions;
  },
) {
  // While the input versions load (or failed to), nothing can run; their
  // banner says so, and so does each action.
  const waiting = inputMetadata.loading || !!inputMetadata.error;
  // Why Save or Publish cannot run now, in words.
  const blocked = formOpen
    ? t("finishStep")
    : !graph.nodes.length
      ? t("preparationEditor.chooseSourceFirst")
      : !name.trim()
        ? t("preparationEditor.nameFirst")
        : undefined;
  const saveBlocked =
    blocked ?? (!dirty ? t("preparationEditor.nothingToSave") : undefined);
  const publishBlocked =
    blocked ??
    (shownStepError
      ? t("preparationEditor.publishFixStep")
      : previewState !== graphSignature
        ? t("previewBeforePublish")
        : undefined);
  return draftHeader({
    t,
    title: name.trim() || t("defaultPreparation"),
    changed: unpublishedChanges,
    publishedVersion: record?.publishedVersion,
    busy,
    waiting,
    saveBlocked,
    publishBlocked,
    onSave: () => void save(),
    onPublish: () => void publish(),
    history: {
      label: t("preparationEditor.history"),
      available: !!record,
      needsSave: t("preparationEditor.historyNeedsSave"),
      onOpen: onHistory,
    },
    menuActions,
    moreLabel: t("preparationEditor.more"),
  });
}
