"use client";
import { dataErrorKey } from "@/lib/data-editing";
import { DefinitionHistory } from "../definition-history";
import { PreparationHeader } from "./preparation-header";
import { PreparationPreview } from "./preparation-preview";
import { PreparationStepPanel, PreparationSteps } from "./preparation-steps";
import {
  usePreparationEditor,
  type PreparationEditorProps,
} from "./use-preparation-editor";

export function PreparationEditor(props: PreparationEditorProps) {
  const editor = usePreparationEditor(props);
  const {
    t,
    workspaceId,
    confirmation,
    error,
    notice,
    inputMetadata,
    record,
    busy,
    formOpen,
    dirty,
    restore,
    stepFormTitle,
  } = editor;
  return (
    <section className="data-editor" aria-labelledby="preparation-title">
      {confirmation.dialog}
      <PreparationHeader editor={editor} />
      {error ? (
        <div className="error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <p className="notice" role="status">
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
          kind="preparations"
          id={record.id}
          publishedVersion={record.publishedVersion}
          restoredFromVersion={record.restoredFromVersion}
          disabled={!!busy || formOpen}
          unsaved={dirty}
          onRestore={restore}
          onAdoptLatest={() => restore()}
        />
      ) : null}
      <div className="data-preparation-layout">
        <PreparationSteps editor={editor} />
        <div className="data-preparation-main">
          {stepFormTitle ? (
            <PreparationStepPanel editor={editor} title={stepFormTitle} />
          ) : null}
          <PreparationPreview editor={editor} />
        </div>
      </div>
    </section>
  );
}
