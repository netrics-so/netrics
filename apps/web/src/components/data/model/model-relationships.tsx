"use client";
import { newDataId } from "@/lib/data-editing";
import { ColumnSelect } from "../fields";
import { sourceSelectFor } from "./model-tables";
import type { ModelEditorController } from "./use-model-editor";

/** The relationships between the model's tables. */
export function ModelRelationships({
  editor,
}: {
  editor: ModelEditorController;
}) {
  const { t, definition, selectedSources, fieldsFor, change } = editor;
  const sourceSelect = sourceSelectFor(editor);
  return (
    <section className="data-model-section">
      <div className="data-section-heading">
        <h3>{t("relationships")}</h3>
        <button
          type="button"
          disabled={selectedSources.length < 2}
          onClick={() =>
            change({
              relationships: [
                ...definition.relationships,
                {
                  id: newDataId(),
                  from: { datasetId: selectedSources[0]!.id, fieldId: "" },
                  to: { datasetId: selectedSources[1]!.id, fieldId: "" },
                  cardinality: "many_to_one",
                },
              ],
            })
          }
        >
          {t("addRelationship")}
        </button>
      </div>
      {definition.relationships.map((relationship) => (
        <div className="data-model-row" key={relationship.id}>
          {sourceSelect(
            t("factDataset"),
            relationship.from.datasetId,
            (datasetId) =>
              change({
                relationships: definition.relationships.map((r) =>
                  r.id === relationship.id
                    ? { ...r, from: { datasetId, fieldId: "" } }
                    : r,
                ),
              }),
          )}
          <ColumnSelect
            label={t("leftKey")}
            fields={fieldsFor(relationship.from.datasetId).filter(
              (f) => f.type !== "json",
            )}
            value={relationship.from.fieldId}
            onChange={(fieldId) =>
              change({
                relationships: definition.relationships.map((r) =>
                  r.id === relationship.id
                    ? { ...r, from: { ...r.from, fieldId } }
                    : r,
                ),
              })
            }
          />
          {sourceSelect(
            t("dimensionDataset"),
            relationship.to.datasetId,
            (datasetId) =>
              change({
                relationships: definition.relationships.map((r) =>
                  r.id === relationship.id
                    ? { ...r, to: { datasetId, fieldId: "" } }
                    : r,
                ),
              }),
          )}
          <ColumnSelect
            label={t("rightKey")}
            fields={fieldsFor(relationship.to.datasetId).filter((f) => {
              const left = fieldsFor(relationship.from.datasetId).find(
                (v) => v.id === relationship.from.fieldId,
              );
              return f.type !== "json" && (!left || f.type === left.type);
            })}
            value={relationship.to.fieldId}
            onChange={(fieldId) =>
              change({
                relationships: definition.relationships.map((r) =>
                  r.id === relationship.id
                    ? { ...r, to: { ...r.to, fieldId } }
                    : r,
                ),
              })
            }
          />
          <label className="field">
            {t("cardinality")}
            <select
              value={relationship.cardinality}
              onChange={(e) =>
                change({
                  relationships: definition.relationships.map((r) =>
                    r.id === relationship.id
                      ? {
                          ...r,
                          cardinality: e.target.value as typeof r.cardinality,
                        }
                      : r,
                  ),
                })
              }
            >
              <option value="many_to_one">{t("manyToOne")}</option>
              <option value="one_to_one">{t("oneToOne")}</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() =>
              change({
                relationships: definition.relationships.filter(
                  (r) => r.id !== relationship.id,
                ),
              })
            }
          >
            {t("remove")}
          </button>
        </div>
      ))}
    </section>
  );
}
