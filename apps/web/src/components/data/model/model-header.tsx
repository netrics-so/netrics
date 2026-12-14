"use client";
import type { ReactNode } from "react";
import { Button } from "@netrics/ui/components/button";
import { PageAction } from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { hasUnpublishedChanges } from "@/lib/data-editing";
import { MODEL_TABS } from "./model-checks";
import type { ModelEditorController } from "./use-model-editor";

/**
 * The editor's header, as EditorFrame's props: the name as the title
 * (the default name while it is empty), its release state as a chip with
 * the live version under it, Publish (or "Publish updated inputs") as the
 * one primary action, Save beside it, and History with the host's
 * actions (Move to project, Delete) in the overflow menu. A disabled
 * Save, Publish or History says why; Publish names the tab to fix.
 */
export function modelHeader(
  {
    t,
    title,
    name,
    record,
    definition,
    busy,
    locked,
    inputMetadata,
    dirty,
    fresh,
    publishKind,
    problems,
    publishedState,
    definitionState,
    savedRelease,
    persist,
  }: Pick<
    ModelEditorController,
    | "t"
    | "title"
    | "name"
    | "record"
    | "definition"
    | "busy"
    | "locked"
    | "inputMetadata"
    | "dirty"
    | "fresh"
    | "publishKind"
    | "problems"
    | "publishedState"
    | "definitionState"
    | "savedRelease"
    | "persist"
  >,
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
  const changed = hasUnpublishedChanges({
    version: record?.version,
    publishedVersion: published,
    savedDiffers: record?.hasUnpublishedChanges,
    inputsDiffer: record?.inputsDiffer,
    saved: savedRelease,
    savedSources: JSON.stringify(record?.definition.datasets),
    currentSources: JSON.stringify(definition.datasets),
    published: publishedState,
    current: definitionState,
    dirty,
  });
  const status = changed ? (
    <StatusChip tone="warning">{t("changed")}</StatusChip>
  ) : published ? (
    <StatusChip tone="ok">{t("published", { version: published })}</StatusChip>
  ) : (
    <StatusChip tone="neutral">{t("draft")}</StatusChip>
  );
  // While the input versions load (or failed to), nothing can run; their
  // banner says so. A running action shows on its own button.
  const waiting = inputMetadata.loading || !!inputMetadata.error;
  const nameFirst = name.trim() ? undefined : t("modelEditor.nameFirst");
  const saveBlocked =
    nameFirst ??
    (!definition.measures.length
      ? t("modelEditor.measureFirst")
      : record && !dirty
        ? t("modelEditor.nothingToSave")
        : undefined);
  const problemTab = MODEL_TABS.find((tab) => problems.has(tab));
  const publishBlocked =
    nameFirst ??
    (publishKind === "nothing"
      ? t("modelEditor.nothingToPublish")
      : problemTab
        ? t("modelEditor.publishFixTab", {
            tab: t(`modelEditor.tabs.${problemTab}`),
          })
        : !fresh
          ? t("previewBeforePublish")
          : undefined);
  // An error of the last action (in the banner) never blocks Publish:
  // Publish retries it (#1213).
  const reason = (blocked: string | undefined) =>
    busy ? undefined : waiting ? t("inputsWaiting") : blocked;
  return {
    title,
    status,
    // The release the dashboards read, while the draft differs from it.
    description:
      changed && published ? t("published", { version: published }) : undefined,
    primaryAction: (
      <Button
        icon="check"
        loading={busy === "publish"}
        disabled={locked || !!publishBlocked}
        disabledReason={reason(publishBlocked)}
        onClick={() => void persist(true)}
      >
        {t(
          busy === "publish"
            ? "publishing"
            : publishKind === "republish"
              ? "republish"
              : "publish",
        )}
      </Button>
    ),
    actions: (
      <PageAction
        disabled={locked || !!saveBlocked}
        disabledReason={reason(saveBlocked)}
        onClick={() => void persist(false)}
      >
        {t(busy === "save" ? "saving" : "save")}
      </PageAction>
    ),
    menuActions: (
      <>
        <PageAction
          disabled={!record}
          disabledReason={
            record ? undefined : t("modelEditor.historyNeedsSave")
          }
          onClick={onHistory}
        >
          {t("modelEditor.history")}
        </PageAction>
        {menuActions}
      </>
    ),
    moreLabel: t("modelEditor.more"),
  };
}
