"use client";
import { dataErrorKey } from "@/lib/data-editing";
import { DefinitionHistory } from "../definition-history";
import { ModelDimensions } from "./model-dimensions";
import { ModelHeader } from "./model-header";
import { ModelMeasures } from "./model-measures";
import { ModelPreview } from "./model-preview";
import { ModelRelationships } from "./model-relationships";
import { ModelTables } from "./model-tables";
import { useModelEditor, type ModelEditorProps } from "./use-model-editor";

export function ModelEditor(props: ModelEditorProps) {
  const editor = useModelEditor(props);
  const {
    t,
    nameId,
    publishHintId,
    fieldsRef,
    record,
    name,
    setName,
    confirmation,
    inputMetadata,
    measureIds,
    busy,
    error,
    notice,
    dirty,
    previewFirst,
    preview,
    restore,
    workspaceId,
  } = editor;
  return (
    <section className="data-editor" aria-labelledby="model-title">
      {confirmation.dialog}
      <ModelHeader editor={editor} />
      {previewFirst ? (
        <p id={publishHintId} className="page-meta">
          {t("previewBeforePublish")}{" "}
          <button
            type="button"
            className="link-button"
            disabled={!measureIds.length}
            onClick={() => void preview()}
          >
            {t("previewNow")}
          </button>
        </p>
      ) : null}
      <p className="data-intro">{t("modelHint")}</p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="notice">
          {notice}
        </p>
      ) : null}
      {inputMetadata.loading ? (
        <p role="status" className="page-meta">
          {t("loadingInputVersions")}
        </p>
      ) : null}
      {inputMetadata.error ? (
        <div role="alert">
          <p className="error">
            {t(`errors.${dataErrorKey(inputMetadata.error)}`)}
          </p>
          <button type="button" onClick={inputMetadata.retry}>
            {t("retry")}
          </button>
        </div>
      ) : null}
      {record ? (
        <DefinitionHistory
          workspaceId={workspaceId}
          kind="models"
          id={record.id}
          publishedVersion={record.publishedVersion}
          restoredFromVersion={record.restoredFromVersion}
          disabled={!!busy}
          unsaved={dirty}
          onRestore={restore}
          onAdoptLatest={() => restore()}
        />
      ) : null}
      <fieldset
        ref={fieldsRef}
        disabled={!!busy || inputMetadata.loading || !!inputMetadata.error}
        className="data-editor-fields"
      >
        <div className="field data-name-field">
          <label htmlFor={nameId}>{t("modelName")}</label>
          <input
            id={nameId}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <ModelTables editor={editor} />
        <ModelRelationships editor={editor} />
        <ModelDimensions editor={editor} />
        <ModelMeasures editor={editor} />
      </fieldset>
      <ModelPreview editor={editor} />
    </section>
  );
}
