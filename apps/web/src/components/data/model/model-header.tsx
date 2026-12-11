"use client";
import { redoEdit, undoEdit } from "@/lib/edit-history";
import { hasUnpublishedChanges } from "@/lib/data-editing";
import type { ModelEditorController } from "./use-model-editor";

/** The editor's header: back, title, release state, undo, redo, Save and Publish. */
export function ModelHeader({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    publishHintId,
    record,
    name,
    inputMetadata,
    edits,
    definition,
    busy,
    publishedState,
    definitionState,
    savedRelease,
    dirty,
    fresh,
    publishKind,
    publishBlocked,
    previewFirst,
    stepHistory,
    persist,
    onClose,
  } = editor;
  return (
    <header className="data-editor-header">
      <div>
        <button type="button" className="link-button" onClick={onClose}>
          {t("back")}
        </button>
        <h2 id="model-title">{name || t("defaultModel")}</h2>
        <p className="page-meta">
          {record?.publishedVersion
            ? t("published", { version: record.publishedVersion })
            : t("unpublished")}
          {hasUnpublishedChanges({
            version: record?.version,
            publishedVersion: record?.publishedVersion,
            savedDiffers: record?.hasUnpublishedChanges,
            inputsDiffer: record?.inputsDiffer,
            saved: savedRelease,
            savedSources: JSON.stringify(record?.definition.datasets),
            currentSources: JSON.stringify(definition.datasets),
            published: publishedState,
            current: definitionState,
            dirty,
          })
            ? " · " + t("changed")
            : ""}
        </p>
      </div>
      <div className="data-form-actions">
        {(
          [
            ["undo", undoEdit, edits.past.length],
            ["redo", redoEdit, edits.future.length],
          ] as const
        ).map(([key, step, available]) => (
          <button
            key={key}
            type="button"
            disabled={
              !available ||
              !!busy ||
              inputMetadata.loading ||
              !!inputMetadata.error
            }
            onClick={() => stepHistory(step)}
          >
            {t(key)}
          </button>
        ))}
        <button
          type="button"
          disabled={
            !!busy ||
            inputMetadata.loading ||
            !!inputMetadata.error ||
            !name.trim() ||
            !definition.measures.length ||
            (!!record && !dirty)
          }
          onClick={() => void persist(false)}
        >
          {t(busy === "save" ? "saving" : "save")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={publishBlocked || !fresh}
          aria-describedby={previewFirst ? publishHintId : undefined}
          onClick={() => void persist(true)}
        >
          {t(
            busy === "publish"
              ? "publishing"
              : publishKind === "republish"
                ? "republish"
                : "publish",
          )}
        </button>
      </div>
    </header>
  );
}
