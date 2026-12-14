"use client";
import type { DataField } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { Textarea } from "@netrics/ui/components/textarea";
import { useT } from "@/lib/i18n/client";
import { ColumnChecks } from "../fields/columns";
import { ModelPreviewTable } from "../model-preview-table";
import { PreviewNotes } from "../preview-notes";
import { FilterValueNotes } from "../filter-value-notes";
import type { ModelEditorController } from "./use-model-editor";

/**
 * The editor's right pane: what to preview (measures, grouping, shared
 * filter), the scope hint, the preview's own failure, its notes and its
 * rows in the pane's height. Before a table, a measure or a first
 * preview, an empty state under the controls says what makes rows
 * appear; the shared filter shows once there is a measure to preview.
 */
export function ModelPreview({
  editor: {
    t,
    filterId,
    scopeHintId,
    inputMetadata,
    sources,
    definition,
    measureIds,
    chooseMeasures,
    groupBy,
    setGroupBy,
    filterText,
    setFilterText,
    result,
    previewed,
    busy,
    locked,
    previewError,
    fresh,
    missingScope,
    scopeHintShown,
    dateScope,
    dimensionName,
    fieldsFor,
    preview,
    fixScope,
    labels,
  },
}: {
  editor: ModelEditorController;
}) {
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
  const empty = !definition.datasets.length
    ? t("modelEditor.previewNeedsTable")
    : !definition.measures.length
      ? t("modelEditor.previewNeedsMeasure")
      : !result || !previewed
        ? t("modelEditor.previewNotRun")
        : null;
  return (
    <section
      aria-labelledby="model-preview-title"
      className="flex h-full min-h-0 min-w-0 flex-col gap-4 p-1"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2
            id="model-preview-title"
            className="m-0 text-lg font-semibold text-ink"
          >
            {t("preview")}
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            {t(
              !result
                ? "previewInitial"
                : fresh
                  ? "freshPreview"
                  : "previewOutdated",
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          size="small"
          icon="refresh"
          loading={busy === "preview"}
          disabled={locked || !measureIds.length}
          aria-describedby={scopeHintShown ? scopeHintId : undefined}
          onClick={() => void preview()}
        >
          {t(busy === "preview" ? "previewing" : "preview")}
        </Button>
      </div>
      {definition.measures.length ? (
        <div className="grid min-w-0 gap-4 compact:grid-cols-2">
          <ColumnChecks
            label={t("queryMeasures")}
            fields={measureFields}
            value={measureIds}
            onChange={chooseMeasures}
          />
          {definition.dimensions.length ? (
            <ColumnChecks
              label={t("groupBy")}
              fields={dimensionFields}
              value={groupBy}
              onChange={setGroupBy}
            />
          ) : null}
        </div>
      ) : null}
      {/* What to preview, once there is a measure to preview: with no
          measure the pane says only what makes rows appear. A filter
          that holds text stays in view: it may keep a dimension from
          being removed, and can be cleared here. */}
      {definition.measures.length || filterText.trim() ? (
        <Field label={t("sharedFilter")} description={t("sharedFilterHelp")}>
          <Textarea
            id={filterId}
            rows={2}
            maxLength={10000}
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
        </Field>
      ) : null}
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
          onFix={fixScope}
        />
      ) : null}
      {previewError ? (
        <Banner tone="error" role="alert" title={previewError} />
      ) : null}
      {result?.stale ? <Banner tone="warning" title={t("stale")} /> : null}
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
      {empty !== null || !result || !previewed ? (
        // Nothing to show yet: says what makes rows appear, right under
        // what to preview (centred in the pane's height it left a gap).
        <EmptyState icon="table" title={empty ?? ""} />
      ) : (
        <div className="min-h-60 flex-1">
          <ModelPreviewTable
            inPane
            label={t("preview")}
            query={previewed}
            result={result}
            sources={sources}
            loading={busy === "preview"}
          />
        </div>
      )}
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
  const lines = [
    ...(dimensions.length
      ? [t("previewScope", { dimensions: dimensions.join(", ") })]
      : []),
    ...(dates.length
      ? [t("previewScopeDate", { dimensions: dates.join(", ") })]
      : []),
  ];
  return (
    <Banner
      tone="info"
      role="status"
      id={id}
      title={lines[0] ?? ""}
      action={
        <Button
          variant="secondary"
          size="small"
          disabled={disabled}
          onClick={onFix}
        >
          {t("previewScopeFix", {
            dimensions: [...dimensions, ...dates].join(", "),
          })}
        </Button>
      }
    >
      {lines[1]}
    </Banner>
  );
}
