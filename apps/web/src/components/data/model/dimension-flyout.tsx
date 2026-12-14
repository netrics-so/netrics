"use client";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { canonicalJson, type ModelDimension } from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { newDataId } from "@/lib/data-editing";
import { ColumnPicker, ColumnSelect } from "../fields/columns";
import { DatasetSelect } from "../fields/dataset-select";
import { ItemFlyout } from "../editor/item-flyout";
import { itemActions } from "./model-item-actions";
import { dimensionProblems, dimensionUses } from "./model-items";
import { newDimension } from "./model-logic";
import { fieldErrors } from "./item-text";
import type { MeasureEditor } from "./measure-flyout";
import type { OpenItem } from "./use-model-parts";

/** The Select value of "no display name column" (no field id holds a NUL). */
const NONE = "\u0000none";

export type DimensionEditor = MeasureEditor &
  Pick<import("./use-model-editor").ModelEditorController, "filterText">;

/** The dimension a flyout starts with: the stored one, a copy, or a new one. */
function seed(
  editor: DimensionEditor,
  item: OpenItem,
): { dimension: ModelDimension; stored: boolean } {
  const { t, definition, selectedSources } = editor;
  const stored = item.id
    ? definition.dimensions.find((d) => d.id === item.id)
    : undefined;
  if (stored) return { dimension: stored, stored: true };
  const source = definition.dimensions.find((d) => d.id === item.copyOf);
  if (source)
    return {
      dimension: {
        ...source,
        id: newDataId(),
        name: t("modelEditor.copyName", { name: source.name }).slice(0, 100),
      },
      stored: false,
    };
  return {
    dimension: newDimension(newDataId(), selectedSources[0]?.id ?? ""),
    stored: false,
  };
}

/** A date reads as the provider's reporting date, a timestamp as an instant. */
function alignmentOf(type: string | undefined) {
  return type === "date"
    ? ("reporting_date" as const)
    : type === "timestamp"
      ? ("instant" as const)
      : undefined;
}

/**
 * Creates or edits one dimension in a flyout: its name, the table and
 * column it reads (a date or a time says how it is read: its time
 * grain), and an optional column of display names. While windows are
 * dated by it, its table and column stay as they are, explained. As the
 * measure's flyout: applied as one undo step, problems said at their
 * field, which takes the focus.
 */
export function DimensionFlyout({
  editor,
  item,
  open,
  returnFocusTo,
  onClose,
}: {
  editor: DimensionEditor;
  item: OpenItem;
  open: boolean;
  /** The control that opened it, which takes the focus back. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const {
    t,
    title: modelTitle,
    definition,
    sources,
    selectedSources,
    fieldsFor,
    labels,
    dimensionName,
    filterText,
  } = editor;
  const formId = useId(),
    inUseId = useId();
  const [start] = useState(() => seed(editor, item));
  const [draft, setDraft] = useState<ModelDimension>(start.dimension);
  const [submitted, setSubmitted] = useState(false);
  const [focusInvalid, setFocusInvalid] = useState(item.checked ? 1 : 0);
  const applied = useRef(false);
  const form = useRef<HTMLDivElement>(null);
  const known = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);
  const problems = dimensionProblems(definition, fieldsFor, known, draft);
  const errors = fieldErrors(t, item.checked || submitted ? problems : []);
  const dirty = canonicalJson(draft) !== canonicalJson(start.dimension);
  // Windows dated by it keep its date column: another table or column
  // could change its type or alignment.
  const anchoring = start.stored
    ? dimensionUses(definition, draft.id, filterText).measures
    : [];
  useEffect(() => {
    if (!focusInvalid) return;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')
          ?.focus(),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [focusInvalid]);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (applied.current) return;
    setSubmitted(true);
    if (problems.length) {
      setFocusInvalid((n) => n + 1);
      return;
    }
    applied.current = true;
    if (dirty || !start.stored)
      itemActions(editor).applyDimension(
        { ...draft, name: draft.name.trim() },
        !start.stored,
      );
    onClose();
  }
  const fields = fieldsFor(draft.datasetId);
  const type = fields.find((f) => f.id === draft.fieldId)?.type;
  const grain = alignmentOf(type);
  const labelFields = fields.filter((f) => f.type === "string");
  const describedBy = anchoring.length ? inUseId : undefined;
  // Its column gone from the data, an anchor date can take another date
  // column (it stays a reporting date); its table stays as it is.
  const columnGone = dimensionProblems(
    definition,
    fieldsFor,
    known,
    start.dimension,
  ).some((p) => p.code === "columnGone");
  const columnLocked = anchoring.length > 0 && !columnGone;
  return (
    <ItemFlyout
      open={open}
      title={
        start.stored
          ? dimensionName(start.dimension.id)
          : t("modelEditor.newDimension")
      }
      description={t("modelEditor.dimensionOf", { model: modelTitle })}
      formId={formId}
      dirty={dirty}
      submitLabel={t(
        start.stored ? "modelEditor.applyChanges" : "addDimension",
      )}
      onClose={onClose}
      onSubmit={submit}
      onDirtyChange={editor.parts.setItemDirty}
      returnFocusTo={returnFocusTo}
    >
      <div ref={form} className="flex min-w-0 flex-col gap-5">
        <Field label={t("dimensionName")} error={errors.name}>
          <Input
            maxLength={100}
            autoComplete="off"
            placeholder={t("dimensionNamePlaceholder")}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        {anchoring.length ? (
          <p id={inUseId} className="m-0 text-sm text-ink-muted">
            {t("dimensionInUse", {
              names: anchoring.map((m) => labels.get(m.id)).join(", "),
            })}
          </p>
        ) : null}
        <DatasetSelect
          label={t("modelEditor.table")}
          placeholder={t("modelEditor.chooseTable")}
          emptyLabel={t("modelEditor.noTableMatch")}
          sources={selectedSources}
          value={draft.datasetId || null}
          error={errors.table}
          disabled={anchoring.length > 0}
          describedBy={describedBy}
          onChange={(datasetId) =>
            setDraft({
              ...draft,
              datasetId,
              fieldId: "",
              labelFieldId: undefined,
              timeAlignment: undefined,
            })
          }
        />
        <ColumnSelect
          label={t("field")}
          searchable
          disabled={columnLocked}
          describedBy={describedBy}
          fields={fields.filter((f) =>
            anchoring.length ? f.type === "date" : f.type !== "json",
          )}
          value={draft.fieldId}
          error={errors.field}
          description={
            grain
              ? t("modelEditor.timeGrain", {
                  grain: t(
                    grain === "reporting_date" ? "reportingDate" : "instant",
                  ),
                })
              : undefined
          }
          onChange={(fieldId) => {
            const { timeAlignment: _old, ...rest } = draft;
            const next = alignmentOf(
              fields.find((f) => f.id === fieldId)?.type,
            );
            setDraft(
              next
                ? { ...rest, fieldId, timeAlignment: next }
                : { ...rest, fieldId },
            );
          }}
        />
        <Field label={t("dimensionLabel")} error={errors.label}>
          <ColumnPicker
            columns={labelFields.length}
            value={draft.labelFieldId ?? NONE}
            options={[
              { value: NONE, label: t("dimensionLabelNone") },
              ...labelFields.map((f) => ({ value: f.id, label: f.name })),
            ]}
            onValueChange={(value) => {
              const { labelFieldId: _old, ...rest } = draft;
              setDraft(
                value === NONE ? rest : { ...rest, labelFieldId: value },
              );
            }}
          />
        </Field>
      </div>
    </ItemFlyout>
  );
}
