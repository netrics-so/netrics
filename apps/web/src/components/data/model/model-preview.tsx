"use client";
import type { DataField } from "@netrics/domain";
import { useT } from "@/lib/i18n/client";
import { withMeasureScope } from "@/lib/model-measures";
import { ColumnChecks } from "../fields";
import { ModelPreviewTable } from "../model-preview-table";
import { PreviewNotes } from "../preview-notes";
import { FilterValueNotes } from "../filter-value-notes";
import type { ModelEditorController } from "./use-model-editor";

/** The preview: measures, grouping, shared filter, scope hint and rows. */
export function ModelPreview({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    filterId,
    scopeHintId,
    inputMetadata,
    sources,
    definition,
    measureIds,
    setMeasureIds,
    groupBy,
    setGroupBy,
    filterText,
    setFilterText,
    result,
    previewed,
    busy,
    previewError,
    fresh,
    missingScope,
    scopeHintShown,
    dateScope,
    dimensionName,
    fieldsFor,
    preview,
    labels,
  } = editor;
  const dimensionFields: DataField[] = definition.dimensions.map((d) => ({
    ...(fieldsFor(d.datasetId).find((f) => f.id === d.fieldId) ?? {
      type: "string",
      nullable: true,
    }),
    id: d.id,
    name: dimensionName(d.id),
  }));
  const measureFields: DataField[] = definition.measures.map((m) => ({
    id: m.id,
    name: labels.get(m.id)!,
    type: "decimal",
    nullable: true,
  }));
  return (
    <section
      className="data-model-preview"
      aria-labelledby="model-preview-title"
    >
      <div className="data-section-heading">
        <div>
          <h3 id="model-preview-title">{t("preview")}</h3>
          <p className="page-meta">
            {t(
              !result
                ? "previewInitial"
                : fresh
                  ? "freshPreview"
                  : "previewOutdated",
            )}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          disabled={
            !!busy ||
            inputMetadata.loading ||
            !!inputMetadata.error ||
            !measureIds.length
          }
          aria-describedby={scopeHintShown ? scopeHintId : undefined}
          onClick={() => void preview()}
        >
          {t(busy === "preview" ? "previewing" : "preview")}
        </button>
      </div>
      {!definition.measures.length ? (
        <p>{t("noMeasures")}</p>
      ) : (
        <div className="data-form-grid">
          <ColumnChecks
            label={t("queryMeasures")}
            fields={measureFields}
            value={measureIds}
            onChange={(ids) => {
              const added = ids.filter((id) => !measureIds.includes(id));
              setMeasureIds(ids);
              setGroupBy((current) =>
                withMeasureScope(definition, added, current),
              );
            }}
          />
          <ColumnChecks
            label={t("groupBy")}
            fields={dimensionFields}
            value={groupBy}
            onChange={setGroupBy}
          />
        </div>
      )}
      <div className="field">
        <label htmlFor={filterId}>{t("sharedFilter")}</label>
        <textarea
          id={filterId}
          rows={2}
          maxLength={10000}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          aria-describedby={filterId + "-help"}
        />
        <p className="help" id={filterId + "-help"}>
          {t("sharedFilterHelp")}
        </p>
      </div>
      {scopeHintShown ? (
        <PreviewScopeHint
          id={scopeHintId}
          dimensions={missingScope
            .filter((id) => !dateScope.includes(id))
            .map(dimensionName)}
          dates={missingScope
            .filter((id) => dateScope.includes(id))
            .map(dimensionName)}
          disabled={!!busy || inputMetadata.loading || !!inputMetadata.error}
          onFix={() => {
            const next = [...groupBy, ...missingScope];
            setGroupBy(next);
            void preview(next);
          }}
        />
      ) : null}
      {previewError ? (
        <p role="alert" className="error">
          {previewError}
        </p>
      ) : null}
      {result?.stale ? <p className="notice">{t("stale")}</p> : null}
      {result ? (
        <PreviewNotes
          warnings={result.warnings.filter(
            (warning) =>
              !(
                warning === "model_filter_value_unknown" &&
                result.filterValueNotes?.length
              ),
          )}
        />
      ) : null}
      {result ? (
        <FilterValueNotes
          notes={result.filterValueNotes}
          dimensionName={dimensionName}
        />
      ) : null}
      {result && previewed ? (
        <ModelPreviewTable
          query={previewed}
          result={result}
          sources={sources}
          loading={busy === "preview"}
        />
      ) : null}
    </section>
  );
}

/**
 * Beside the preview: the chosen grouping leaves out dimensions the measures
 * keep separate (`dimensions`) or the date a window is computed per
 * (`dates`), so it cannot preview or publish. One click groups by them all
 * and previews. `id` describes the Preview button.
 */
export function PreviewScopeHint({
  id,
  dimensions,
  dates,
  disabled = false,
  onFix,
}: {
  id: string;
  dimensions: string[];
  dates: string[];
  disabled?: boolean;
  onFix: () => void;
}) {
  const t = useT("data");
  return (
    <div className="notice data-preview-scope" role="status" id={id}>
      {dimensions.length ? (
        <p>{t("previewScope", { dimensions: dimensions.join(", ") })}</p>
      ) : null}
      {dates.length ? (
        <p>{t("previewScopeDate", { dimensions: dates.join(", ") })}</p>
      ) : null}
      <button type="button" disabled={disabled} onClick={onFix}>
        {t("previewScopeFix", {
          dimensions: [...dimensions, ...dates].join(", "),
        })}
      </button>
    </div>
  );
}
