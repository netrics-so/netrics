"use client";
import { draftHeader } from "../editor/draft-header";
import { MODEL_TABS } from "./model-checks";
import type { ModelEditorController } from "./use-model-editor";
import type { PageActions } from "@netrics/ui/components/page-header";

/**
 * The editor's header, as EditorFrame's props (draftHeader): the name as
 * the title (the default name while it is empty), its release state,
 * Publish (or "Publish updated inputs"), Save, and History with the
 * host's actions (Move to project, Delete) in the overflow menu. A
 * disabled Save, Publish or History says why; Publish names the tab to
 * fix.
 */
export function modelHeader(
  {
    t,
    title,
    record,
    definition,
    busy,
    inputMetadata,
    nothingToSave,
    nameBlocked,
    fresh,
    publishKind,
    problems,
    unpublishedChanges,
    save,
    publish,
  }: Pick<
    ModelEditorController,
    | "t"
    | "title"
    | "record"
    | "definition"
    | "busy"
    | "inputMetadata"
    | "nothingToSave"
    | "nameBlocked"
    | "fresh"
    | "publishKind"
    | "problems"
    | "unpublishedChanges"
    | "save"
    | "publish"
  >,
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
  // banner says so.
  const waiting = inputMetadata.loading || !!inputMetadata.error;
  const saveBlocked =
    nameBlocked ??
    (!definition.measures.length
      ? t("modelEditor.measureFirst")
      : nothingToSave
        ? t("modelEditor.nothingToSave")
        : undefined);
  const problemTab = MODEL_TABS.find((tab) => problems.has(tab));
  const publishBlocked =
    nameBlocked ??
    (publishKind === "nothing"
      ? t("modelEditor.nothingToPublish")
      : problemTab
        ? t("modelEditor.publishFixTab", {
            tab: t(`modelEditor.tabs.${problemTab}`),
          })
        : !fresh
          ? t("previewBeforePublish")
          : undefined);
  return draftHeader({
    t,
    title,
    changed: unpublishedChanges,
    publishedVersion: record?.publishedVersion,
    busy,
    waiting,
    saveBlocked,
    publishBlocked,
    republish: publishKind === "republish",
    onSave: () => void save(),
    onPublish: () => void publish(),
    history: {
      label: t("modelEditor.history"),
      available: !!record,
      needsSave: t("modelEditor.historyNeedsSave"),
      onOpen: onHistory,
    },
    menuActions,
    moreLabel: t("modelEditor.more"),
  });
}
