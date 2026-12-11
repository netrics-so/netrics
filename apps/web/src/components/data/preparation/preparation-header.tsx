"use client";
import type { PreparationEditorController } from "./use-preparation-editor";

/** The editor's title, its release state, and save and publish. */
export function PreparationHeader({
  editor: {
    t,
    onClose,
    name,
    record,
    unpublishedChanges,
    busy,
    inputMetadata,
    adding,
    editing,
    removing,
    graph,
    dirty,
    persist,
    previewState,
    graphSignature,
    error,
    shownStepError,
  },
}: {
  editor: PreparationEditorController;
}) {
  return (
    <header className="data-editor-header">
      <div>
        <button type="button" className="link-button" onClick={onClose}>
          {t("back")}
        </button>
        <h2 id="preparation-title">{name || t("defaultPreparation")}</h2>
        <p className="page-meta">
          {record?.publishedVersion
            ? t("published", { version: record.publishedVersion })
            : t("unpublished")}
          {unpublishedChanges ? " · " + t("changed") : ""}
        </p>
      </div>
      <div className="data-form-actions">
        <button
          type="button"
          disabled={
            !!busy ||
            inputMetadata.loading ||
            !!inputMetadata.error ||
            adding ||
            !!editing ||
            removing ||
            !name.trim() ||
            !graph.nodes.length ||
            !dirty
          }
          onClick={() => void persist(false)}
        >
          {t(busy === "save" ? "saving" : "save")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            !!busy ||
            inputMetadata.loading ||
            !!inputMetadata.error ||
            adding ||
            !!editing ||
            removing ||
            !name.trim() ||
            !graph.nodes.length ||
            previewState !== graphSignature ||
            !!error ||
            !!shownStepError
          }
          onClick={() => void persist(true)}
        >
          {t(busy === "publish" ? "publishing" : "publish")}
        </button>
      </div>
    </header>
  );
}
