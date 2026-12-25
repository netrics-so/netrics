"use client";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Fragment } from "react";

import type {
  DashboardDataFilter,
  DashboardFilterExclusion,
} from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";

import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * Which dashboard filters apply to a widget (spec "Per type": "Dashboard
 * filters"; web UI redesign, stage 5, Task 14): one component for every
 * family that keeps exclusions, so they cannot drift. The metric family,
 * compare, gauge and review keep them as `filterExclusions`; measures,
 * rows, items and state in their binding's `exclusions`. Task 15 built it
 * for measures (as `MeasureExclusions`); Task 14 moved it here and
 * deleted the old markup.
 */

/**
 * Which shared filters apply to the widget: a `Checkbox` per filter (a
 * fixed scope always applies, and says so), and for one turned off the
 * reason, which starts as "Independent total; this filter does not
 * apply.". Nothing without dashboard filters.
 */
export function FilterExclusions({
  filters,
  exclusions,
  onChange,
}: {
  filters: readonly DashboardDataFilter[];
  exclusions: readonly DashboardFilterExclusion[];
  onChange: (value: DashboardFilterExclusion[]) => void;
}) {
  const t = useT("data.dashboard");
  // The reason's words were written for measures (Task 15) and read the
  // same for every family.
  const fields = useT("studio.fields.measure");
  if (!filters.length) return null;
  return (
    <FieldGroup label={t("applicability")} description={t("applicabilityHint")}>
      {filters.map((filter) => {
        const excluded = exclusions.find(
          (exclusion) => exclusion.filterId === filter.id,
        );
        return (
          <Fragment key={filter.id}>
            <Checkbox
              label={filter.name}
              checked={!excluded}
              disabled={
                filter.fixedValue !== undefined && filter.fixedValue !== null
              }
              disabledReason={fields("fixedScope")}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? exclusions.filter(
                        (exclusion) => exclusion.filterId !== filter.id,
                      )
                    : [
                        ...exclusions,
                        {
                          filterId: filter.id,
                          reason: t("independentTotal"),
                        },
                      ],
                )
              }
            />
            {excluded ? (
              <Field label={t("exclusionReason", { name: filter.name })}>
                <Input
                  value={excluded.reason}
                  maxLength={200}
                  onChange={(event) =>
                    onChange(
                      exclusions.map((exclusion) =>
                        exclusion.filterId === filter.id
                          ? { ...exclusion, reason: event.target.value }
                          : exclusion,
                      ),
                    )
                  }
                />
              </Field>
            ) : null}
          </Fragment>
        );
      })}
    </FieldGroup>
  );
}

/**
 * A widget's exclusions, wherever it keeps them: the metric family,
 * compare, gauge and review as `filterExclusions`; measures, rows, items
 * and state in their binding (the inspector's group "exclusions").
 */
export function WidgetExclusions({ props }: { props: WidgetPanelProps }) {
  const { widget, dispatch } = props;
  const filters = props.dataFilters ?? [];
  if ("binding" in widget && "exclusions" in widget.binding) {
    const binding = widget.binding;
    return (
      <FilterExclusions
        filters={filters}
        exclusions={binding.exclusions}
        onChange={(exclusions) =>
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: { binding: { ...binding, exclusions } } as WidgetPatch,
          })
        }
      />
    );
  }
  return (
    <FilterExclusions
      filters={filters}
      exclusions={widget.filterExclusions ?? []}
      onChange={(filterExclusions) =>
        dispatch({
          type: "updateWidget",
          widgetId: widget.id,
          patch: { filterExclusions },
        })
      }
    />
  );
}
