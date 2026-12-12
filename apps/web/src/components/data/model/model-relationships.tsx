"use client";
import type { ModelRelationship } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { newDataId } from "@/lib/data-editing";
import { ColumnSelect } from "../fields";
import { DatasetSelect } from "../fields/dataset-select";
import { relationshipComplete, relationshipProblems } from "./model-checks";
import type { ModelEditorController } from "./use-model-editor";

type Editor = Pick<
  ModelEditorController,
  | "t"
  | "definition"
  | "sources"
  | "selectedSources"
  | "fieldsFor"
  | "change"
  | "locked"
  | "openRelationship"
  | "setOpenRelationship"
  | "checkedRelationship"
>;

/**
 * The relationships between the model's tables, one row each that reads
 * as a sentence ("Orders.Customer → Customers.ID"), its expected matches
 * under it. Edit opens its small form under the row (one at a time;
 * Save or Preview opens an incomplete one and marks its empty key);
 * Remove is in the row's menu. "Add relationship" adds one between the
 * first two tables and opens its form.
 */
export function ModelRelationships({ editor }: { editor: Editor }) {
  const {
    t,
    definition,
    sources,
    selectedSources,
    change,
    locked,
    openRelationship: open,
    setOpenRelationship: setOpen,
  } = editor;
  const tableName = (id: string) =>
    sources.find((s) => s.id === id)?.name ?? id;
  const end = (side: ModelRelationship["from"]) => {
    const column = editor
      .fieldsFor(side.datasetId)
      .find((f) => f.id === side.fieldId)?.name;
    return `${tableName(side.datasetId)}.${column ?? t("modelEditor.keyMissing")}`;
  };
  const sentence = (r: ModelRelationship) => `${end(r.from)} → ${end(r.to)}`;
  const tooFew = selectedSources.length < 2;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {definition.relationships.length ? (
        <ul
          aria-label={t("modelEditor.tabs.relationships")}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {definition.relationships.map((relationship) => {
            const name = sentence(relationship);
            const editing = open === relationship.id;
            const complete = relationshipComplete(
              definition,
              editor.fieldsFor,
              relationship,
            );
            return (
              <li key={relationship.id} className="min-w-0">
                <Card
                  as="div"
                  title={name}
                  description={t(
                    relationship.cardinality === "one_to_one"
                      ? "oneToOne"
                      : "manyToOne",
                  )}
                  actions={
                    <div className="flex items-center gap-2">
                      {complete ? null : (
                        <StatusChip tone="error">
                          {t("modelEditor.incomplete")}
                        </StatusChip>
                      )}
                      <Button
                        variant="secondary"
                        size="small"
                        icon="pencil"
                        // The visible word is in the name: Edit, or Done
                        // while its form is open.
                        aria-label={t(
                          editing
                            ? "modelEditor.doneRelationshipNamed"
                            : "modelEditor.editRelationshipNamed",
                          { name },
                        )}
                        aria-expanded={editing}
                        disabled={locked}
                        onClick={() =>
                          setOpen(editing ? null : relationship.id)
                        }
                      >
                        {t(
                          editing
                            ? "modelEditor.doneRelationship"
                            : "modelEditor.editRelationship",
                        )}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <IconButton
                              icon="more"
                              variant="ghost"
                              label={t("modelEditor.relationshipActions", {
                                name,
                              })}
                              disabled={locked}
                            />
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            tone="danger"
                            onClick={() =>
                              change({
                                relationships: definition.relationships.filter(
                                  (r) => r.id !== relationship.id,
                                ),
                              })
                            }
                          >
                            {t("modelEditor.removeRelationship")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  }
                >
                  {editing ? (
                    <RelationshipForm
                      editor={editor}
                      relationship={relationship}
                      name={name}
                    />
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon="table"
          title={t("modelEditor.noRelationships")}
          description={t("modelEditor.noRelationshipsHint")}
        />
      )}
      <div>
        <Button
          variant="secondary"
          icon="plus"
          disabled={locked || tooFew}
          disabledReason={
            tooFew ? t("modelEditor.relationshipNeedsTables") : undefined
          }
          onClick={() => {
            const id = newDataId();
            change({
              relationships: [
                ...definition.relationships,
                {
                  id,
                  from: { datasetId: selectedSources[0]!.id, fieldId: "" },
                  to: { datasetId: selectedSources[1]!.id, fieldId: "" },
                  cardinality: "many_to_one",
                },
              ],
            });
            setOpen(id);
          }}
        >
          {t("addRelationship")}
        </Button>
      </div>
    </div>
  );
}

/**
 * One relationship's tables, keys and expected matches: a group named
 * after it, two columns from 720 px.
 */
function RelationshipForm({
  editor: {
    t,
    definition,
    selectedSources,
    fieldsFor,
    change,
    checkedRelationship,
  },
  relationship,
  name,
}: {
  editor: Editor;
  relationship: ModelRelationship;
  name: string;
}) {
  const update = (next: Partial<ModelRelationship>) =>
    change({
      relationships: definition.relationships.map((r) =>
        r.id === relationship.id ? { ...r, ...next } : r,
      ),
    });
  const left = fieldsFor(relationship.from.datasetId).find(
    (f) => f.id === relationship.from.fieldId,
  );
  // Marked once Save or Preview found this relationship incomplete.
  const problems =
    checkedRelationship === relationship.id
      ? relationshipProblems(definition, fieldsFor, relationship)
      : {};
  return (
    <div
      role="group"
      aria-label={name}
      data-relationship={relationship.id}
      className="grid min-w-0 gap-4 phone:grid-cols-2"
    >
      <DatasetSelect
        label={t("factDataset")}
        sources={selectedSources}
        value={relationship.from.datasetId}
        onChange={(datasetId) => update({ from: { datasetId, fieldId: "" } })}
      />
      <ColumnSelect
        label={t("leftKey")}
        searchable
        fields={fieldsFor(relationship.from.datasetId).filter(
          (f) => f.type !== "json",
        )}
        value={relationship.from.fieldId}
        error={problems.from ? t("modelEditor.keyRequired") : undefined}
        onChange={(fieldId) =>
          update({ from: { ...relationship.from, fieldId } })
        }
      />
      <DatasetSelect
        label={t("dimensionDataset")}
        sources={selectedSources}
        value={relationship.to.datasetId}
        onChange={(datasetId) => update({ to: { datasetId, fieldId: "" } })}
      />
      <ColumnSelect
        label={t("rightKey")}
        searchable
        fields={fieldsFor(relationship.to.datasetId).filter(
          (f) => f.type !== "json" && (!left || f.type === left.type),
        )}
        value={relationship.to.fieldId}
        error={
          problems.to === "type" && left
            ? t("modelEditor.keyTypeMismatch", { column: left.name })
            : problems.to
              ? t("modelEditor.keyRequired")
              : undefined
        }
        onChange={(fieldId) => update({ to: { ...relationship.to, fieldId } })}
      />
      <Field label={t("cardinality")}>
        <Select
          value={relationship.cardinality}
          options={[
            { value: "many_to_one", label: t("manyToOne") },
            { value: "one_to_one", label: t("oneToOne") },
          ]}
          onValueChange={(cardinality) =>
            update({
              cardinality: cardinality as ModelRelationship["cardinality"],
            })
          }
        />
      </Field>
    </div>
  );
}
