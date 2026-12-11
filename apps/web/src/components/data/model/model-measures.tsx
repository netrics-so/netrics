"use client";
import {
  emptyVisualModel,
  modelMeasureScope,
  type ModelMeasure,
} from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import {
  changeMeasureSiblings,
  isWindowedMeasure,
  measureDependents,
  measureIsNumeric,
  rollingBaseOf,
  timeDimensionCandidates,
  toWindowedMeasure,
  windowBaseCandidates,
  withMeasureScope,
} from "@/lib/model-measures";
import { AggregateFields, WindowedMeasureFields } from "../fields";
import { FormatEditor } from "../format-editor";
import { ExpressionEditor } from "../expression-editor";
import { newAggregateMeasure, renameMeasure } from "./model-logic";
import { sourceSelectFor } from "./source-select";
import type { ModelEditorController } from "./use-model-editor";

/** The model's measures, one card each. */
export function ModelMeasures({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    definition,
    expressionDrafts,
    measureIds,
    setMeasureIds,
    setGroupBy,
    addedMeasureId,
    expressionProblem,
    dimensionName,
    selectedSources,
    fieldsFor,
    formulaFields,
    probed,
    change,
    changeDraft,
    changeMeasureFilter,
    setAddedMeasureId,
    labels,
  } = editor;
  const sourceSelect = sourceSelectFor(editor);
  function changeMeasure(id: string, next: ModelMeasure, editKey?: string) {
    change(
      {
        measures: definition.measures.map((m) => (m.id === id ? next : m)),
      },
      editKey,
    );
  }
  function addMeasure() {
    const id = newDataId();
    change({
      measures: [
        ...definition.measures,
        newAggregateMeasure(id, definition.datasets[0]!, t("count")),
      ],
    });
    setMeasureIds((ids) => [...ids, id]);
    setGroupBy((current) => withMeasureScope(definition, [id], current));
    setAddedMeasureId(id);
  }
  const timeDimensions = timeDimensionCandidates(definition, fieldsFor).map(
    (d) => ({ ...d, name: dimensionName(d.id) }),
  );
  const dependents = (id: string) => measureDependents(definition, id);
  function addChangeMeasures(
    measure: Extract<ModelMeasure, { kind: "period_offset" }>,
  ) {
    const added = changeMeasureSiblings(
      definition,
      measure,
      {
        change: t("changeMeasureName", { name: measure.name }),
        percent_change: t("percentChangeMeasureName", { name: measure.name }),
      },
      newDataId,
    );
    const at = definition.measures.findIndex((m) => m.id === measure.id) + 1;
    const measures = [
      ...definition.measures.slice(0, at),
      ...added,
      ...definition.measures.slice(at),
    ];
    change({ measures });
    setMeasureIds((ids) => [...ids, ...added.map((m) => m.id)]);
    setGroupBy((current) =>
      withMeasureScope(
        { ...definition, measures },
        added.map((m) => m.id),
        current,
      ),
    );
  }
  return (
    <section className="data-model-section">
      <div className="data-section-heading">
        <h3>{t("measures")}</h3>
        <button
          type="button"
          disabled={!selectedSources.length}
          onClick={addMeasure}
        >
          {t("addMeasure")}
        </button>
      </div>
      {definition.measures.map((measure) => (
        <div
          className="data-measure"
          key={measure.id}
          role="group"
          aria-label={labels.get(measure.id) ?? measure.name}
        >
          <div className="data-section-heading">
            <label className="field">
              {t("measureName")}
              <input
                required
                maxLength={100}
                placeholder={t("measureNamePlaceholder")}
                autoFocus={measure.id === addedMeasureId}
                value={measure.name}
                onChange={(e) =>
                  changeMeasure(
                    measure.id,
                    renameMeasure(measure, e.target.value),
                    `measure:${measure.id}:name`,
                  )
                }
              />
            </label>
            <button
              type="button"
              disabled={dependents(measure.id).length > 0}
              aria-describedby={
                dependents(measure.id).length
                  ? measure.id + "-in-use"
                  : undefined
              }
              onClick={() => {
                change({
                  measures: definition.measures.filter(
                    (m) => m.id !== measure.id,
                  ),
                });
                setMeasureIds((ids) => ids.filter((id) => id !== measure.id));
              }}
            >
              {t("remove")}
            </button>
          </div>
          {dependents(measure.id).length ? (
            <p className="help" id={measure.id + "-in-use"}>
              {t("measureInUse", {
                names: dependents(measure.id)
                  .map((m) => m.name)
                  .join(", "),
              })}
            </p>
          ) : null}
          <div className="data-form-grid">
            <label className="field">
              {t("measureKind")}
              <select
                aria-describedby={
                  dependents(measure.id).length
                    ? measure.id + "-in-use"
                    : undefined
                }
                value={measure.kind}
                onChange={(e) => {
                  const kind = e.target.value;
                  changeMeasure(
                    measure.id,
                    kind === "rolling" || kind === "period_offset"
                      ? toWindowedMeasure(measure, kind, definition, fieldsFor)
                      : kind === "aggregate"
                        ? {
                            id: measure.id,
                            name: measure.name,
                            requiredDimensions: measure.requiredDimensions,
                            kind: "aggregate",
                            datasetId: definition.datasets[0]!,
                            aggregate: {
                              id: measure.id,
                              name: measure.name,
                              op: "count",
                            },
                          }
                        : {
                            id: measure.id,
                            name: measure.name,
                            requiredDimensions: measure.requiredDimensions,
                            kind: "formula",
                            expression: {
                              kind: "literal",
                              type: "integer",
                              value: 0,
                            },
                          },
                  );
                }}
              >
                <option value="aggregate">{t("aggregateMeasure")}</option>
                {/* Rolling re-aggregates its base's rows. */}
                {(
                  [
                    ["formula", "formulaMeasure"],
                    ["rolling", "rollingMeasure"],
                    ["period_offset", "offsetMeasure"],
                  ] as const
                ).map(([kind, label]) => (
                  <option
                    key={kind}
                    value={kind}
                    disabled={
                      measure.kind === "aggregate" &&
                      rollingBaseOf(definition, measure.id).length > 0
                    }
                  >
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            {measure.kind === "aggregate"
              ? sourceSelect(t("sourceName"), measure.datasetId, (datasetId) =>
                  changeMeasure(measure.id, {
                    ...measure,
                    datasetId,
                    aggregate: {
                      ...measure.aggregate,
                      fieldId: undefined,
                      orderBy: undefined,
                    },
                  }),
                )
              : null}
          </div>
          {definition.dimensions.length ? (
            <fieldset className="stack">
              <legend>{t("requiredScope")}</legend>
              <p className="help">{t("requiredScopeHelp")}</p>
              {definition.dimensions.map((dimension) => (
                <label className="checkbox-row" key={dimension.id}>
                  <input
                    type="checkbox"
                    checked={
                      measure.requiredDimensions?.includes(dimension.id) ??
                      false
                    }
                    onChange={(event) => {
                      const next: ModelMeasure = {
                        ...measure,
                        requiredDimensions: event.target.checked
                          ? [
                              ...(measure.requiredDimensions ?? []),
                              dimension.id,
                            ]
                          : (measure.requiredDimensions ?? []).filter(
                              (id) => id !== dimension.id,
                            ),
                      };
                      changeMeasure(measure.id, next);
                      // Required now: the preview groups by it too.
                      if (
                        event.target.checked &&
                        modelMeasureScope(
                          {
                            ...definition,
                            measures: definition.measures.map((m) =>
                              m.id === measure.id ? next : m,
                            ),
                          },
                          measureIds,
                        ).includes(dimension.id)
                      )
                        setGroupBy((ids) =>
                          ids.includes(dimension.id)
                            ? ids
                            : [...ids, dimension.id],
                        );
                    }}
                  />
                  {dimensionName(dimension.id)}
                </label>
              ))}
            </fieldset>
          ) : null}
          {/* A format is for numbers: the measure's probed result
              type (review of #1019); one stored stays removable. */}
          {measureIsNumeric(probed, measure.id) || measure.format ? (
            <FormatEditor
              key={measure.id}
              value={measure.format}
              noneLabel={t("fieldFormat.fromField")}
              hint={t("fieldFormat.formatHint")}
              onChange={(format) => {
                const { format: _format, ...rest } = measure;
                changeMeasure(
                  measure.id,
                  format ? { ...rest, format } : (rest as ModelMeasure),
                );
              }}
            />
          ) : null}
          {measure.kind === "aggregate" ? (
            <>
              <AggregateFields
                showName={false}
                fields={fieldsFor(measure.datasetId)}
                value={{ ...measure.aggregate, name: measure.name }}
                onChange={(aggregate) =>
                  changeMeasure(measure.id, {
                    ...measure,
                    name: aggregate.name,
                    aggregate,
                  })
                }
              />
              {measure.aggregate.filter !== undefined ||
              expressionDrafts[`${measure.id}:filter`] ? (
                <>
                  <ExpressionEditor
                    label={t("measureFilter")}
                    target="condition"
                    fields={fieldsFor(measure.datasetId)}
                    initial={measure.aggregate.filter}
                    draft={expressionDrafts[`${measure.id}:filter`]}
                    onDraftChange={(draft) =>
                      changeDraft(`${measure.id}:filter`, draft)
                    }
                    problem={
                      expressionProblem?.key === `${measure.id}:filter`
                        ? expressionProblem
                        : undefined
                    }
                  />
                  <div className="data-form-actions">
                    <button
                      type="button"
                      onClick={() => changeMeasureFilter(measure, null)}
                    >
                      {t("removeMeasureFilter")}
                    </button>
                  </div>
                </>
              ) : (
                <div className="data-form-actions">
                  <button
                    type="button"
                    onClick={() =>
                      changeMeasureFilter(measure, {
                        view: "visual",
                        model: emptyVisualModel("condition"),
                        edited: true,
                      })
                    }
                  >
                    {t("addMeasureFilter")}
                  </button>
                </div>
              )}
            </>
          ) : isWindowedMeasure(measure) ? (
            <>
              <WindowedMeasureFields
                measure={measure}
                baseMeasures={windowBaseCandidates(definition, measure).map(
                  (m) => ({ ...m, name: labels.get(m.id) ?? m.name }),
                )}
                timeDimensions={timeDimensions}
                onChange={(next) => changeMeasure(measure.id, next)}
              />
              {measure.kind === "period_offset" ? (
                <div className="data-form-actions">
                  <button
                    type="button"
                    disabled={
                      !changeMeasureSiblings(
                        definition,
                        measure,
                        { change: "", percent_change: "" },
                        () => "",
                      ).length
                    }
                    onClick={() => addChangeMeasures(measure)}
                  >
                    {t("addChangeMeasures")}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="field">
              <ExpressionEditor
                label={t("formula")}
                target="calculation"
                noun="measure"
                fields={formulaFields.get(measure.id) ?? []}
                initial={measure.expression}
                draft={expressionDrafts[`${measure.id}:formula`]}
                onDraftChange={(draft) =>
                  changeDraft(`${measure.id}:formula`, draft)
                }
                problem={
                  expressionProblem?.key === `${measure.id}:formula`
                    ? expressionProblem
                    : undefined
                }
              />
              <p className="help">{t("measureFormulaHelp")}</p>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
