"use client";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Fragment } from "react";

import {
  tableRefKey,
  type DashboardDataFilter,
  type DashboardFilterExclusion,
} from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { BindableTable } from "@/lib/studio-tables";

/*
 * How the dashboard's shared filters meet a measure widget (spec "Per
 * type", the measure rows; web UI redesign, stage 5, Task 15): the field
 * each filter narrows on a bound table (#947, ADR 0032 §4), and which
 * filters apply to the widget, with the reason one does not.
 */

/** "Not mapped" as a Select value (never ""). */
const NONE = ":none";

/**
 * The shared filters on the bound table: per filter a `Select` of the
 * table's fields of the filter's type. Proposals made when the table was
 * chosen show here as chosen; a filter without a field needs one, or is
 * turned off for the widget with a reason (`MeasureExclusions`). A mapped
 * field the table lost stays listed, so the mapping can be removed.
 */
export function TableFilterMappings({
  table,
  filters,
  exclusions,
  onChange,
}: {
  table: Pick<BindableTable, "id" | "fields">;
  filters: readonly DashboardDataFilter[];
  exclusions: readonly { filterId: string }[];
  onChange: (filters: DashboardDataFilter[]) => void;
}) {
  const t = useT("data.dashboard");
  const key = tableRefKey(table.id);
  if (!filters.length) return null;
  return (
    <FieldGroup
      label={t("table.mappings")}
      description={t("table.mappingsHelp")}
    >
      {filters.map((filter) => {
        const mapped = filter.mappings.find(
          (mapping) => "table" in mapping && tableRefKey(mapping.table) === key,
        );
        const fieldId = mapped && "fieldId" in mapped ? mapped.fieldId : null;
        const excluded = exclusions.some(
          (exclusion) => exclusion.filterId === filter.id,
        );
        const fields = table.fields.filter(
          (field) => field.type === filter.type,
        );
        return (
          <Field key={filter.id} label={filter.name}>
            <Select
              value={fieldId ?? NONE}
              aria-invalid={(!mapped && !excluded) || undefined}
              options={[
                { value: NONE, label: t("notMapped") },
                ...(fieldId !== null &&
                !fields.some((field) => field.id === fieldId)
                  ? [
                      {
                        value: fieldId,
                        label: t("table.missingField", { name: fieldId }),
                      },
                    ]
                  : []),
                ...fields.map((field) => ({
                  value: field.id,
                  label: field.name,
                })),
              ]}
              onValueChange={(next) =>
                onChange(
                  filters.map((entry) =>
                    entry.id !== filter.id
                      ? entry
                      : {
                          ...entry,
                          mappings: [
                            ...entry.mappings.filter(
                              (mapping) =>
                                !(
                                  "table" in mapping &&
                                  tableRefKey(mapping.table) === key
                                ),
                            ),
                            ...(next === NONE
                              ? []
                              : [{ table: table.id, fieldId: next }]),
                          ],
                        },
                  ),
                )
              }
            />
          </Field>
        );
      })}
    </FieldGroup>
  );
}

/**
 * Which shared filters apply to the widget: a `Checkbox` per filter (a
 * fixed scope always applies), and for one turned off the reason, which
 * starts as "Independent total; this filter does not apply.".
 */
export function MeasureExclusions({
  filters,
  exclusions,
  onChange,
}: {
  filters: readonly DashboardDataFilter[];
  exclusions: readonly DashboardFilterExclusion[];
  onChange: (value: DashboardFilterExclusion[]) => void;
}) {
  const t = useT("data.dashboard");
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
