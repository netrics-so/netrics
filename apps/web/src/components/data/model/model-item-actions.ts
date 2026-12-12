import type { ModelDimension, ModelMeasure } from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import {
  changeMeasureSiblings,
  withMeasureScope,
  type PeriodOffsetMeasure,
} from "@/lib/model-measures";
import type { ModelEditorController } from "./use-model-editor";

export type ItemEditor = Pick<
  ModelEditorController,
  "t" | "definition" | "change" | "measureIds" | "setMeasureIds" | "setGroupBy"
>;

/**
 * What the Measures and Dimensions tabs do to the definition, each one
 * undo step: a flyout's measure or dimension applied (a new one after
 * `after`, or last), one removed, a comparison's change measures added.
 * The preview's choice follows: a new measure is previewed (with the
 * scope it requires), a removed one or a removed dimension leaves it.
 */
export function itemActions({
  t,
  definition,
  change,
  measureIds,
  setMeasureIds,
  setGroupBy,
}: ItemEditor) {
  function applyMeasure(
    measure: ModelMeasure,
    { added, after }: { added: boolean; after?: string },
  ) {
    let measures: ModelMeasure[];
    if (added) {
      const at = after
        ? definition.measures.findIndex((m) => m.id === after) + 1
        : 0;
      measures = at
        ? [
            ...definition.measures.slice(0, at),
            measure,
            ...definition.measures.slice(at),
          ]
        : [...definition.measures, measure];
    } else
      measures = definition.measures.map((m) =>
        m.id === measure.id ? measure : m,
      );
    change({ measures });
    const next = { ...definition, measures };
    if (added) {
      setMeasureIds((ids) => [...ids, measure.id]);
      setGroupBy((current) => withMeasureScope(next, [measure.id], current));
    } else if (measureIds.includes(measure.id))
      // A dimension now required: the preview groups by it too.
      setGroupBy((current) => withMeasureScope(next, [measure.id], current));
  }
  function removeMeasure(id: string) {
    change({ measures: definition.measures.filter((m) => m.id !== id) });
    setMeasureIds((ids) => ids.filter((other) => other !== id));
  }
  function applyDimension(dimension: ModelDimension, added: boolean) {
    change({
      dimensions: added
        ? [...definition.dimensions, dimension]
        : definition.dimensions.map((d) =>
            d.id === dimension.id ? dimension : d,
          ),
    });
  }
  /** Also from every measure's required scope, and from the grouping. */
  function removeDimension(id: string) {
    change({
      dimensions: definition.dimensions.filter((d) => d.id !== id),
      measures: definition.measures.map((measure) =>
        measure.requiredDimensions?.includes(id)
          ? {
              ...measure,
              requiredDimensions: measure.requiredDimensions.filter(
                (other) => other !== id,
              ),
            }
          : measure,
      ),
    });
    setGroupBy((ids) => ids.filter((other) => other !== id));
  }
  /** The change and percent-change siblings a comparison lacks, after it. */
  function changeSiblings(measure: PeriodOffsetMeasure) {
    return changeMeasureSiblings(
      definition,
      measure,
      {
        change: t("changeMeasureName", { name: measure.name }),
        percent_change: t("percentChangeMeasureName", { name: measure.name }),
      },
      newDataId,
    );
  }
  function addChangeMeasures(measure: PeriodOffsetMeasure) {
    const added = changeSiblings(measure);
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
  return {
    applyMeasure,
    removeMeasure,
    applyDimension,
    removeDimension,
    changeSiblings,
    addChangeMeasures,
  };
}
