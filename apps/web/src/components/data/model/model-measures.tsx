"use client";
import { useMemo, useRef, useState } from "react";
import type { DataImpact } from "@netrics/contracts";
import type { ModelMeasure } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Modal } from "@netrics/ui/components/modal";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { readDataImpact } from "@/lib/data-api";
import { useLocale } from "@/lib/i18n/client";
import { formatChoice } from "@/lib/field-format";
import { ImpactList } from "@/components/page/publish-impact";
import { measureComputes, problemText } from "./item-text";
import { MeasureFlyout } from "./measure-flyout";
import { itemActions } from "./model-item-actions";
import { measureProblems, measureUses, type ItemProblem } from "./model-items";
import { RowButton, useItemFlyout } from "./use-item-flyout";
import type { ModelEditorController } from "./use-model-editor";

type Row = { measure: ModelMeasure; label: string; problem?: ItemProblem };

/**
 * The model's measures as a list in the order the model defines: the
 * name with what it computes under it (it opens the measure's flyout),
 * its format and, only when something is wrong, its status with the
 * reason under the row. The row menu edits, duplicates or removes one
 * (refused, naming what reads it, while other measures do; asking,
 * naming them, when dashboards read it). "New measure" is above the
 * list and in its empty state.
 */
export function ModelMeasures({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    definition,
    sources,
    selectedSources,
    fieldsFor,
    labels,
    record,
    workspaceId,
    locked,
    parts: { item, setItem },
  } = editor;
  const locale = useLocale();
  const known = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);
  const flyout = useItemFlyout(item, "measure");
  const actions = itemActions(editor);
  // The removal after an impact read runs on the definition as it is then.
  const latest = useRef(actions);
  latest.current = actions;
  const [asking, setAsking] = useState<{
    measure: ModelMeasure;
    label: string;
    impact: DataImpact | "failed";
  } | null>(null);
  const tableName = (id: string) =>
    sources.find((s) => s.id === id)?.name ?? id;
  const measureName = (id: string) => labels.get(id) ?? id;
  const rows: Row[] = definition.measures.map((measure) => {
    const problem = measureProblems(definition, fieldsFor, known, measure)[0];
    return {
      measure,
      label: labels.get(measure.id) ?? measure.name,
      ...(problem ? { problem } : {}),
    };
  });
  // The focus goes back to the control that opened the flyout (a menu's
  // item hands it to the menu's button by itself).
  const open = (
    next: Parameters<typeof setItem>[0],
    from: HTMLElement | null = null,
  ) => {
    flyout.opener.current = from;
    setItem(next);
  };
  // The measure whose impact is being read for its removal: said under
  // its row; another Remove waits for it.
  const [removing, setRemoving] = useState<string | null>(null);
  const reading = useRef(false);
  async function remove(row: Row) {
    // Only a published model is read by dashboards.
    if (!record?.publishedVersion) {
      latest.current.removeMeasure(row.measure.id);
      return;
    }
    if (reading.current) return;
    reading.current = true;
    setRemoving(row.measure.id);
    let impact: DataImpact | "failed";
    try {
      impact = await readDataImpact(workspaceId, {
        kind: "model",
        id: record.id,
        measureIds: [row.measure.id],
      });
    } catch {
      impact = "failed";
    } finally {
      reading.current = false;
      setRemoving(null);
    }
    if (
      impact !== "failed" &&
      impact.dashboards.length + impact.screens.length === 0 &&
      impact.hidden.dashboards + impact.hidden.screens === 0
    ) {
      latest.current.removeMeasure(row.measure.id);
      return;
    }
    setAsking({ measure: row.measure, label: row.label, impact });
  }
  const newMeasure = (
    <Button
      variant="secondary"
      icon="plus"
      disabled={locked || !selectedSources.length}
      disabledReason={
        selectedSources.length ? undefined : t("modelEditor.needsTableMeasure")
      }
      onClick={(event) =>
        open({ kind: "measure", id: null }, event.currentTarget)
      }
    >
      {t("modelEditor.newMeasure")}
    </Button>
  );
  const columns: DataTableColumn<Row>[] = [
    {
      id: "name",
      label: t("modelEditor.columnName"),
      role: "primary",
      cell: (row) => (
        <DataTableName
          title={row.label}
          description={measureComputes(t, row.measure, {
            tableName,
            fieldsFor,
            measureName,
          })}
        />
      ),
    },
    {
      id: "format",
      label: t("modelEditor.columnFormat"),
      priority: "low",
      cell: (row) => {
        const choice = formatChoice(row.measure.format);
        return choice
          ? t(`fieldFormat.kinds.${choice}`)
          : t("modelEditor.formatAuto");
      },
    },
  ];
  if (rows.some((row) => row.problem))
    columns.push({
      id: "status",
      label: t("modelEditor.columnStatus"),
      role: "status",
      cell: (row) =>
        row.problem ? (
          <StatusChip tone={row.problem.kind === "error" ? "error" : "warning"}>
            {t(
              row.problem.kind === "error"
                ? "modelEditor.error"
                : "modelEditor.incomplete",
            )}
          </StatusChip>
        ) : null,
    });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {rows.length ? (
        <div className="flex justify-end">{newMeasure}</div>
      ) : null}
      <DataTable<Row>
        ref={flyout.table}
        label={t("modelEditor.measuresTable")}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.measure.id}
        locale={locale}
        rowLink={(row, content) => (
          <RowButton
            onOpen={() =>
              open(
                { kind: "measure", id: row.measure.id },
                flyout.rowLink(row.measure.id),
              )
            }
          >
            {content}
          </RowButton>
        )}
        rowDetail={(row) =>
          row.measure.id === removing ? (
            <span role="status">{t("modelEditor.removeChecking")}</span>
          ) : row.problem ? (
            problemText(t, row.problem, row.measure, fieldsFor)
          ) : null
        }
        rowMenuLabel={(row) =>
          t("modelEditor.itemActions", { name: row.label })
        }
        rowMenu={(row) => {
          const uses = measureUses(definition, row.measure.id);
          const measure = row.measure;
          const siblings =
            measure.kind === "period_offset"
              ? actions.changeSiblings(measure)
              : null;
          return (
            <>
              <DropdownMenuItem
                icon="pencil"
                onClick={() => open({ kind: "measure", id: measure.id })}
              >
                {t("modelEditor.editItem")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="copy"
                onClick={() =>
                  open({ kind: "measure", id: null, copyOf: measure.id })
                }
              >
                {t("modelEditor.duplicate")}
              </DropdownMenuItem>
              {measure.kind === "period_offset" && siblings ? (
                <DropdownMenuItem
                  icon="plus"
                  disabled={!siblings.length}
                  disabledReason={
                    siblings.length
                      ? undefined
                      : t("modelEditor.changeMeasuresExist")
                  }
                  onClick={() => actions.addChangeMeasures(measure)}
                >
                  {t("addChangeMeasures")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={uses.length > 0 || removing !== null}
                disabledReason={
                  uses.length
                    ? t("modelEditor.inUseBy", {
                        names: uses.map((m) => measureName(m.id)).join(", "),
                      })
                    : removing === measure.id
                      ? t("modelEditor.removeChecking")
                      : removing !== null
                        ? t("modelEditor.removeWaits", {
                            name: measureName(removing),
                          })
                        : undefined
                }
                onClick={() => void remove(row)}
              >
                {t("remove")}
              </DropdownMenuItem>
            </>
          );
        }}
        empty={
          <EmptyState
            icon="activity"
            title={t("modelEditor.noMeasures")}
            description={t("modelEditor.noMeasuresHint")}
            action={newMeasure}
          />
        }
      />
      {flyout.shown ? (
        <MeasureFlyout
          key={flyout.shown.key}
          editor={editor}
          item={flyout.shown.item}
          open={flyout.open}
          returnFocusTo={flyout.opener}
          onClose={() => setItem(null)}
        />
      ) : null}
      {asking ? (
        <Modal
          open
          tone="danger"
          onOpenChange={(next) => (next ? undefined : setAsking(null))}
          title={t("modelEditor.removeTitle", { name: asking.label })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAsking(null)}>
                {t("cancel")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  latest.current.removeMeasure(asking.measure.id);
                  setAsking(null);
                }}
              >
                {t("modelEditor.removeMeasure")}
              </Button>
            </>
          }
        >
          {asking.impact === "failed" ? (
            <Banner
              tone="warning"
              role="alert"
              title={t("modelEditor.removeFailed")}
            />
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <p className="m-0">{t("modelEditor.removeText")}</p>
              <ImpactList
                impact={{ ...asking.impact, preparations: [], models: [] }}
                changedWidgetIds={new Set()}
              />
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
