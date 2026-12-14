"use client";
import type { ReactNode } from "react";
import { Button } from "@netrics/ui/components/button";
import { PageAction } from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import type { PreparationEditorController } from "./use-preparation-editor";

/**
 * The editor's header, as EditorFrame's props: the name as the title, its
 * release state as a chip (draft, published, unpublished changes) with the
 * published version under it, Publish as the one primary action, Save
 * beside it, and History with the host's actions (Move to project,
 * Delete) in the overflow menu.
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
    menuActions?: ReactNode;
  },
) {
  const published = record?.publishedVersion;
  const status = unpublishedChanges ? (
    <StatusChip tone="warning">{t("changed")}</StatusChip>
  ) : published ? (
    <StatusChip tone="ok">{t("published", { version: published })}</StatusChip>
  ) : (
    <StatusChip tone="neutral">{t("draft")}</StatusChip>
  );
  // While the input versions load (or failed to), nothing can run; their
  // banner says so, and so does each action, as in the model's header. A
  // running action shows on its own button.
  const waiting = inputMetadata.loading || !!inputMetadata.error;
  const locked = !!busy || waiting;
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
  // An error of the last action (in the banner) never blocks Publish:
  // Publish retries it, as the model's does (#1213).
  const publishBlocked =
    blocked ??
    (shownStepError
      ? t("preparationEditor.publishFixStep")
      : previewState !== graphSignature
        ? t("previewBeforePublish")
        : undefined);
  const reason = (because: string | undefined) =>
    busy ? undefined : waiting ? t("inputsWaiting") : because;
  return {
    title: name.trim() || t("defaultPreparation"),
    status,
    // The release the dashboards read, while the draft differs from it.
    description:
      unpublishedChanges && published
        ? t("published", { version: published })
        : undefined,
    primaryAction: (
      <Button
        icon="check"
        loading={busy === "publish"}
        disabled={locked || !!publishBlocked}
        disabledReason={reason(publishBlocked)}
        onClick={() => void publish()}
      >
        {t(busy === "publish" ? "publishing" : "publish")}
      </Button>
    ),
    actions: (
      <PageAction
        disabled={locked || !!saveBlocked}
        disabledReason={reason(saveBlocked)}
        onClick={() => void save()}
      >
        {t(busy === "save" ? "saving" : "save")}
      </PageAction>
    ),
    menuActions: (
      <>
        <PageAction
          disabled={!record}
          disabledReason={
            record ? undefined : t("preparationEditor.historyNeedsSave")
          }
          onClick={onHistory}
        >
          {t("preparationEditor.history")}
        </PageAction>
        {menuActions}
      </>
    ),
    moreLabel: t("preparationEditor.more"),
  };
}
