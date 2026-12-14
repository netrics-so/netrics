"use client";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  canonicalJson,
  DataProcessingError,
  emptyVisualModel,
  formulaMeasureFields,
  probeModelMeasures,
  type ModelMeasure,
  type SemanticModelDefinition,
} from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { newDataId } from "@/lib/data-editing";
import {
  resolveExpressionDraft,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import {
  isWindowedMeasure,
  measureIsNumeric,
  rollingBaseOf,
  timeDimensionCandidates,
  toWindowedMeasure,
  windowBaseCandidates,
} from "@/lib/model-measures";
import {
  AggregateFields,
  WindowedMeasureFields,
} from "../fields/aggregate-fields";
import { DatasetSelect } from "../fields/dataset-select";
import { ExpressionField } from "../fields/expression-field";
import { FormatField } from "../fields/format-field";
import { ItemFlyout } from "../editor/item-flyout";
import { itemActions } from "./model-item-actions";
import { measureProblems } from "./model-items";
import { newAggregateMeasure, renameMeasure } from "./model-logic";
import { fieldErrors } from "./item-text";
import type { OpenItem } from "./use-model-parts";
import type { ModelEditorController } from "./use-model-editor";

export type MeasureEditor = Pick<
  ModelEditorController,
  | "t"
  | "title"
  | "definition"
  | "sources"
  | "selectedSources"
  | "fieldsFor"
  | "labels"
  | "dimensionName"
  | "change"
  | "measureIds"
  | "setMeasureIds"
  | "setGroupBy"
  | "parts"
>;

const KINDS = [
  ["aggregate", "aggregateMeasure"],
  ["formula", "formulaMeasure"],
  ["rolling", "rollingMeasure"],
  ["period_offset", "offsetMeasure"],
] as const;

/** The measure a flyout starts with: the stored one, a copy, or a new count. */
function seed(
  editor: MeasureEditor,
  item: OpenItem,
): { measure: ModelMeasure; stored: boolean } {
  const { t, definition, selectedSources } = editor;
  const stored = item.id
    ? definition.measures.find((m) => m.id === item.id)
    : undefined;
  if (stored) return { measure: stored, stored: true };
  const id = newDataId();
  const source = definition.measures.find((m) => m.id === item.copyOf);
  if (source) {
    const name = t("modelEditor.copyName", { name: source.name }).slice(0, 100);
    const copy = structuredClone(source);
    return {
      measure: renameMeasure(
        copy.kind === "aggregate"
          ? { ...copy, id, aggregate: { ...copy.aggregate, id } }
          : { ...copy, id },
        name,
      ),
      stored: false,
    };
  }
  // On the first chosen table the catalog knows: one that is gone could
  // not be read (Task 29, found bug 5).
  return {
    measure: newAggregateMeasure(id, selectedSources[0]?.id ?? "", t("count")),
    stored: false,
  };
}

/**
 * Creates or edits one measure in a flyout: its name, what it computes
 * (an aggregate of a table's column with an optional filter, a formula of
 * other measures, a rolling window or a comparison), the dimensions it
 * keeps separate and its format. The input stays in the flyout until it
 * is applied, as one undo step; what keeps it from working is said at
 * its field, which takes the focus. Opened by Save, Preview or Publish
 * (`item.checked`), its problems show from the start.
 */
export function MeasureFlyout({
  editor,
  item,
  open,
  returnFocusTo,
  onClose,
}: {
  editor: MeasureEditor;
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
  } = editor;
  const formId = useId();
  const [start] = useState(() => seed(editor, item));
  const [draft, setDraft] = useState<ModelMeasure>(start.measure);
  const [formulaDraft, setFormulaDraft] = useState<ExpressionDraft>();
  const [filterDraft, setFilterDraft] = useState<ExpressionDraft>();
  const [expressionProblem, setExpressionProblem] = useState<{
    key: "formula" | "filter";
    code: string;
    fieldId?: string;
  }>();
  const [submitted, setSubmitted] = useState(false);
  const [focusInvalid, setFocusInvalid] = useState(item.checked ? 1 : 0);
  const applied = useRef(false);
  const known = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);
  // The model as it would be with this measure applied: its probe types
  // the result (only numbers take a format) and a formula's measures.
  const model = useMemo<SemanticModelDefinition>(
    () => ({
      ...definition,
      measures: start.stored
        ? definition.measures.map((m) => (m.id === draft.id ? draft : m))
        : [...definition.measures, draft],
    }),
    [definition, draft, start.stored],
  );
  const { probed, formulaFields } = useMemo(() => {
    const map = new Map(sources.map((s) => [s.id, s]));
    const probed = probeModelMeasures(model, map);
    return {
      probed,
      formulaFields:
        draft.kind === "formula"
          ? formulaMeasureFields(model, map, draft.id, probed)
          : [],
    };
  }, [model, sources, draft.kind, draft.id]);
  const problems = measureProblems(model, fieldsFor, known, draft);
  // Apply refuses what is missing or gone; a stored column that does not
  // fit its aggregation stays, explained (#631), until a preview needs it.
  const blocking = problems.filter((p) => p.code !== "columnUnfit");
  const errors = fieldErrors(
    t,
    item.checked ? problems : submitted ? blocking : [],
    draft,
    fieldsFor,
  );
  const dirty =
    canonicalJson(draft) !== canonicalJson(start.measure) ||
    !!formulaDraft?.edited ||
    !!filterDraft?.edited;
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusInvalid) return;
    // After the flyout's own first focus, as it opens.
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')
          ?.focus(),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [focusInvalid]);
  // A rolling measure re-aggregates its base's rows: the base stays an
  // aggregate (the old editor's rule).
  const rollers = start.stored ? rollingBaseOf(definition, draft.id) : [];
  function switchKind(kind: ModelMeasure["kind"]) {
    setFormulaDraft(undefined);
    setFilterDraft(undefined);
    setExpressionProblem(undefined);
    const common = {
      id: draft.id,
      name: draft.name,
      requiredDimensions: draft.requiredDimensions,
    };
    setDraft(
      kind === "rolling" || kind === "period_offset"
        ? toWindowedMeasure(draft, kind, model, fieldsFor)
        : kind === "aggregate"
          ? {
              ...common,
              kind,
              datasetId: selectedSources[0]?.id ?? "",
              aggregate: { id: draft.id, name: draft.name, op: "count" },
            }
          : {
              ...common,
              kind,
              expression: { kind: "literal", type: "integer", value: 0 },
            },
    );
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (applied.current) return;
    setSubmitted(true);
    setExpressionProblem(undefined);
    if (blocking.length) {
      setFocusInvalid((n) => n + 1);
      return;
    }
    let next: ModelMeasure = renameMeasure(draft, draft.name.trim());
    try {
      if (next.kind === "formula") {
        const expression = resolveExpressionDraft(
          formulaDraft,
          next.expression,
          "calculation",
          formulaFields,
        );
        next = { ...next, expression };
      } else if (next.kind === "aggregate" && filterDraft) {
        const filter = resolveExpressionDraft(
          filterDraft,
          next.aggregate.filter,
          "condition",
          fieldsFor(next.datasetId),
        );
        next = { ...next, aggregate: { ...next.aggregate, filter } };
      }
    } catch (failure) {
      if (!(failure instanceof DataProcessingError)) throw failure;
      setExpressionProblem({
        key: draft.kind === "formula" ? "formula" : "filter",
        code: failure.code,
        ...(failure.fieldId ? { fieldId: failure.fieldId } : {}),
      });
      setFocusInvalid((n) => n + 1);
      return;
    }
    // A second submit before the flyout closes adds nothing twice.
    applied.current = true;
    if (dirty || !start.stored)
      itemActions(editor).applyMeasure(next, {
        added: !start.stored,
        ...(item.copyOf ? { after: item.copyOf } : {}),
      });
    onClose();
  }
  const update = (next: ModelMeasure) => setDraft(next);
  const name = start.stored
    ? labels.get(start.measure.id) || start.measure.name
    : t("modelEditor.newMeasure");
  const filterShown =
    draft.kind === "aggregate" &&
    (draft.aggregate.filter !== undefined || filterDraft !== undefined);
  return (
    <ItemFlyout
      open={open}
      title={name}
      description={t("modelEditor.measureOf", { model: modelTitle })}
      formId={formId}
      dirty={dirty}
      submitLabel={t(start.stored ? "modelEditor.applyChanges" : "addMeasure")}
      onClose={onClose}
      onSubmit={submit}
      onDirtyChange={editor.parts.setItemDirty}
      returnFocusTo={returnFocusTo}
    >
      <div ref={form} className="flex min-w-0 flex-col gap-5">
        <Field label={t("measureName")} error={errors.name}>
          <Input
            maxLength={100}
            autoComplete="off"
            placeholder={t("measureNamePlaceholder")}
            value={draft.name}
            onChange={(e) => update({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field
          label={t("measureKind")}
          description={
            rollers.length
              ? t("measureInUse", {
                  names: rollers.map((m) => labels.get(m.id)).join(", "),
                })
              : undefined
          }
        >
          <Select
            value={draft.kind}
            options={KINDS.map(([kind, label]) => ({
              value: kind,
              label: t(label),
              disabled: kind !== "aggregate" && rollers.length > 0,
            }))}
            onValueChange={(kind) => switchKind(kind as ModelMeasure["kind"])}
          />
        </Field>
        {draft.kind === "aggregate" ? (
          <>
            <DatasetSelect
              label={t("modelEditor.table")}
              placeholder={t("modelEditor.chooseTable")}
              emptyLabel={t("modelEditor.noTableMatch")}
              sources={selectedSources}
              value={draft.datasetId || null}
              error={errors.table}
              onChange={(datasetId) =>
                update({
                  ...draft,
                  datasetId,
                  aggregate: {
                    ...draft.aggregate,
                    fieldId: undefined,
                    orderBy: undefined,
                  },
                })
              }
            />
            <AggregateFields
              showName={false}
              searchable
              fields={fieldsFor(draft.datasetId)}
              value={{ ...draft.aggregate, name: draft.name }}
              errors={{ field: errors.field, orderBy: errors.orderBy }}
              onChange={(aggregate) => update({ ...draft, aggregate })}
            />
            {filterShown ? (
              <div className="flex min-w-0 flex-col gap-2">
                <ExpressionField
                  label={t("measureFilter")}
                  target="condition"
                  fields={fieldsFor(draft.datasetId)}
                  initial={draft.aggregate.filter}
                  draft={filterDraft}
                  onDraftChange={(next) => {
                    setFilterDraft(next);
                    setExpressionProblem(undefined);
                  }}
                  problem={
                    expressionProblem?.key === "filter"
                      ? expressionProblem
                      : undefined
                  }
                />
                <div>
                  <Button
                    variant="ghost"
                    size="small"
                    icon="trash"
                    onClick={() => {
                      const { filter: _filter, ...aggregate } = draft.aggregate;
                      setFilterDraft(undefined);
                      setExpressionProblem(undefined);
                      update({ ...draft, aggregate });
                    }}
                  >
                    {t("removeMeasureFilter")}
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <Button
                  variant="secondary"
                  size="small"
                  icon="plus"
                  onClick={() =>
                    setFilterDraft({
                      view: "visual",
                      model: emptyVisualModel("condition"),
                      edited: true,
                    })
                  }
                >
                  {t("addMeasureFilter")}
                </Button>
              </div>
            )}
          </>
        ) : isWindowedMeasure(draft) ? (
          <WindowedMeasureFields
            measure={draft}
            baseMeasures={windowBaseCandidates(model, draft).map((m) => ({
              ...m,
              name: labels.get(m.id) ?? m.name,
            }))}
            timeDimensions={timeDimensionCandidates(model, fieldsFor).map(
              (d) => ({ ...d, name: dimensionName(d.id) }),
            )}
            errors={{ base: errors.base, timeDimension: errors.timeDimension }}
            onChange={update}
          />
        ) : (
          <div className="flex min-w-0 flex-col gap-2">
            <ExpressionField
              label={t("formula")}
              target="calculation"
              noun="measure"
              fields={formulaFields}
              initial={draft.expression}
              draft={formulaDraft}
              onDraftChange={(next) => {
                setFormulaDraft(next);
                setExpressionProblem(undefined);
              }}
              problem={
                expressionProblem?.key === "formula"
                  ? expressionProblem
                  : undefined
              }
              description={t("measureFormulaHelp")}
            />
          </div>
        )}
        {definition.dimensions.length ? (
          <FieldGroup
            label={t("requiredScope")}
            description={t("requiredScopeHelp")}
          >
            <div className="grid min-w-0 gap-x-4 phone:grid-cols-2">
              {definition.dimensions.map((dimension) => (
                <Checkbox
                  key={dimension.id}
                  label={dimensionName(dimension.id)}
                  checked={
                    draft.requiredDimensions?.includes(dimension.id) ?? false
                  }
                  onCheckedChange={(checked) => {
                    const current = draft.requiredDimensions ?? [];
                    const requiredDimensions = checked
                      ? [...current, dimension.id]
                      : current.filter((id) => id !== dimension.id);
                    const { requiredDimensions: _old, ...rest } = draft;
                    update(
                      requiredDimensions.length
                        ? ({ ...rest, requiredDimensions } as ModelMeasure)
                        : (rest as ModelMeasure),
                    );
                  }}
                />
              ))}
            </div>
          </FieldGroup>
        ) : null}
        {/* A format is for numbers: the measure's probed result type
            (review of #1019); one stored stays removable. */}
        {measureIsNumeric(probed, draft.id) || draft.format ? (
          <FormatField
            value={draft.format}
            noneLabel={t("fieldFormat.fromField")}
            description={t("fieldFormat.formatHint")}
            onChange={(format) => {
              const { format: _format, ...rest } = draft;
              update(format ? { ...rest, format } : (rest as ModelMeasure));
            }}
          />
        ) : null}
      </div>
    </ItemFlyout>
  );
}
