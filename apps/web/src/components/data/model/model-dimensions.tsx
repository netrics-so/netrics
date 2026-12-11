"use client";
import type { ModelDimension } from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import { isWindowedMeasure } from "@/lib/model-measures";
import { ColumnSelect } from "../fields";
import { newDimension } from "./model-logic";
import { sourceSelectFor } from "./source-select";
import type { ModelEditorController } from "./use-model-editor";

/** The model's dimensions, each on a column of one of its tables. */
export function ModelDimensions({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    definition,
    setGroupBy,
    addedDimensionId,
    setAddedDimensionId,
    selectedSources,
    fieldsFor,
    change,
  } = editor;
  const sourceSelect = sourceSelectFor(editor);
  return (
    <section className="data-model-section">
      <div className="data-section-heading">
        <h3>{t("dimensions")}</h3>
        <button
          type="button"
          disabled={!selectedSources.length}
          onClick={() => {
            const id = newDataId();
            change({
              dimensions: [
                ...definition.dimensions,
                newDimension(id, selectedSources[0]!.id),
              ],
            });
            setAddedDimensionId(id);
          }}
        >
          {t("addDimension")}
        </button>
      </div>
      {!definition.dimensions.length ? (
        <p className="page-meta">{t("noDimensions")}</p>
      ) : null}
      {definition.dimensions.map((dimension) => {
        const update = (patch: Partial<ModelDimension>, editKey?: string) =>
          change(
            {
              dimensions: definition.dimensions.map((d) =>
                d.id === dimension.id ? { ...d, ...patch } : d,
              ),
            },
            editKey,
          );
        const anchoring = definition.measures.filter(
          (m) => isWindowedMeasure(m) && m.timeDimensionId === dimension.id,
        );
        return (
          <div
            className="data-model-row data-model-row--dimension"
            key={dimension.id}
          >
            <label className="field">
              {t("dimensionName")}
              <input
                maxLength={100}
                required
                placeholder={t("dimensionNamePlaceholder")}
                autoFocus={dimension.id === addedDimensionId}
                value={dimension.name}
                onChange={(e) =>
                  update(
                    { name: e.target.value },
                    `dimension:${dimension.id}:name`,
                  )
                }
              />
            </label>
            {/* A window's anchor keeps its date column: another source
                or column could change its type or alignment. */}
            {sourceSelect(
              t("sourceName"),
              dimension.datasetId,
              (datasetId) =>
                update({
                  datasetId,
                  fieldId: "",
                  labelFieldId: undefined,
                  timeAlignment: undefined,
                }),
              anchoring.length ? dimension.id + "-in-use" : undefined,
            )}
            <ColumnSelect
              label={t("field")}
              disabled={anchoring.length > 0}
              describedBy={
                anchoring.length ? dimension.id + "-in-use" : undefined
              }
              fields={fieldsFor(dimension.datasetId).filter(
                (f) => f.type !== "json",
              )}
              value={dimension.fieldId}
              onChange={(fieldId) => {
                const type = fieldsFor(dimension.datasetId).find(
                  (f) => f.id === fieldId,
                )?.type;
                update({
                  fieldId,
                  timeAlignment:
                    type === "date"
                      ? "reporting_date"
                      : type === "timestamp"
                        ? "instant"
                        : undefined,
                });
              }}
            />
            <label className="field">
              {t("dimensionLabel")}
              <select
                value={dimension.labelFieldId ?? ""}
                onChange={(event) =>
                  update({ labelFieldId: event.target.value || undefined })
                }
              >
                <option value="">{t("dimensionLabelNone")}</option>
                {fieldsFor(dimension.datasetId)
                  .filter((field) => field.type === "string")
                  .map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              disabled={anchoring.length > 0}
              aria-describedby={
                anchoring.length ? dimension.id + "-in-use" : undefined
              }
              onClick={() => {
                change({
                  dimensions: definition.dimensions.filter(
                    (d) => d.id !== dimension.id,
                  ),
                  measures: definition.measures.map((measure) => ({
                    ...measure,
                    requiredDimensions: measure.requiredDimensions?.filter(
                      (id) => id !== dimension.id,
                    ),
                  })),
                });
                setGroupBy((ids) => ids.filter((id) => id !== dimension.id));
              }}
            >
              {t("remove")}
            </button>
            {anchoring.length ? (
              <p className="help" id={dimension.id + "-in-use"}>
                {t("dimensionInUse", {
                  names: anchoring.map((m) => m.name).join(", "),
                })}
              </p>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
