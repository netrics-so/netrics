"use client";

import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";

import type { ConnectorDatasetRetention } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";

/** Dataset key → days, or null to keep until deleted (#492). */
export type RetentionValues = Record<string, number | null>;

/** The values a new connection starts with: the presets. */
export function presetRetentionValues(
  datasets: readonly ConnectorDatasetRetention[],
): RetentionValues {
  return Object.fromEntries(datasets.map((d) => [d.key, d.presetDays]));
}

/** Whether any dataset would be kept for less time than before. */
export function shortensRetention(
  before: RetentionValues,
  after: RetentionValues,
): boolean {
  return Object.entries(after).some(([key, days]) => {
    const previous = before[key];
    return (
      previous !== undefined &&
      days !== null &&
      (previous === null || days < previous)
    );
  });
}

interface RetentionFieldsProps {
  datasets: readonly ConnectorDatasetRetention[];
  values: RetentionValues;
  onChange: (values: RetentionValues) => void;
  /** The workspace maximum, if any: it caps every value. */
  workspaceMaxDays?: number | null;
  disabled?: boolean;
  idPrefix: string;
}

/**
 * One "Keep data / Days" choice per dataset of a connection, as in the
 * reference-table editor. The workspace maximum still applies on top.
 */
export function RetentionFields({
  datasets,
  values,
  onChange,
  workspaceMaxDays = null,
  disabled = false,
  idPrefix,
}: RetentionFieldsProps) {
  const t = useT("connections.retention");
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {datasets.map((dataset) => {
        const value = values[dataset.key] ?? null;
        const forever = value === null;
        const id = `${idPrefix}-${dataset.key}`;
        const capped =
          workspaceMaxDays !== null &&
          (value === null || value > workspaceMaxDays);
        const noteId = `${id}-note`;
        return (
          <fieldset
            key={dataset.key}
            className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
            aria-describedby={noteId}
          >
            <legend className="m-0 p-0 pb-1.5 text-sm leading-5 font-semibold break-words hyphens-auto text-ink">
              {dataset.name}
              {dataset.personal ? (
                <>
                  {" "}
                  <span className="font-normal text-ink-muted">
                    · {t("personal")}
                  </span>
                </>
              ) : null}
            </legend>
            <div className="grid min-w-0 gap-3 phone:grid-cols-2">
              <Field label={t("keepData")}>
                <Select
                  id={`${id}-mode`}
                  options={[
                    { value: "days", label: t("days") },
                    { value: "forever", label: t("forever") },
                  ]}
                  value={forever ? "forever" : "days"}
                  disabled={disabled}
                  onValueChange={(mode) =>
                    onChange({
                      ...values,
                      [dataset.key]:
                        mode === "forever"
                          ? null
                          : (dataset.presetDays ??
                            dataset.connectorDefaultDays ??
                            90),
                    })
                  }
                />
              </Field>
              {forever ? null : (
                <Field label={t("daysLabel")}>
                  <Input
                    id={`${id}-days`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    required
                    value={value}
                    disabled={disabled}
                    onChange={(event) => {
                      const days = Math.floor(Number(event.target.value));
                      onChange({
                        ...values,
                        [dataset.key]:
                          Number.isFinite(days) && days > 0 ? days : 1,
                      });
                    }}
                  />
                </Field>
              )}
            </div>
            <p
              id={noteId}
              className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted"
            >
              {dataset.personal && dataset.presetDays !== null
                ? t("personalPreset", { days: dataset.presetDays })
                : dataset.connectorDefaultDays === null
                  ? t("connectorDefaultForever")
                  : t("connectorDefault", {
                      days: dataset.connectorDefaultDays,
                    })}
              {capped ? (
                <> {t("cappedByWorkspace", { days: workspaceMaxDays })}</>
              ) : null}
            </p>
          </fieldset>
        );
      })}
    </div>
  );
}
