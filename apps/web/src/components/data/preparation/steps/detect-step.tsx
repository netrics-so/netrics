"use client";
import { useEffect, useId } from "react";
import {
  DATA_TYPES,
  type InferredType,
  type Locale,
  type PreparationGraph,
} from "@netrics/domain";
import { previewPreparation } from "@/lib/data-api";
import { dataErrorKey, preparationAt } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  detectColumnTypes,
  detectedReading,
  type DetectedColumn,
} from "@/lib/type-detection";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";
import { InferenceHint } from "../../inference-hint";
import { OnErrorField } from "./on-error-field";
import type { StepFormState } from "./step-state";

/** Types a text column can be read as (#958), in the type picker's order. */
const READ_TYPES = DATA_TYPES.filter(
  (type): type is InferredType => type !== "json",
);

/**
 * "Detect column types" (#958): reads the input's first sample page while
 * the detect step is chosen.
 */
export function useDetectedColumns({
  state: {
    operation,
    setLoadingDetect,
    setDetected,
    setDetectChoices,
    setError,
  },
  workspaceId,
  graph,
  input,
  draft,
  locale,
  t,
}: {
  state: StepFormState;
  workspaceId: string;
  graph?: PreparationGraph;
  input: string;
  draft?: { id: string; version: number };
  locale: Locale;
  t: WebTranslator<"data">;
}) {
  useEffect(() => {
    let alive = true;
    setLoadingDetect(false);
    if (operation !== "detect" || !graph) return;
    setLoadingDetect(true);
    previewPreparation(workspaceId, preparationAt(graph, input), draft)
      .then((preview) => {
        const table = preview.outputs[input];
        if (!alive || !table) return;
        const columns = detectColumnTypes(table.fields, table.rows, locale);
        setDetected(columns);
        setDetectChoices(
          Object.fromEntries(
            columns.map((column) => [column.field.id, column.inference.type]),
          ),
        );
      })
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingDetect(false);
      });
    return () => {
      alive = false;
    };
  }, [
    operation,
    workspaceId,
    graph,
    input,
    locale,
    t,
    draft?.id,
    draft?.version,
  ]);
}

/** A detect step: the type each text column is read as. */
export function DetectStep({
  state: {
    loadingDetect,
    detected,
    detectChoices,
    setDetectChoices,
    onError,
    setOnError,
  },
  detectCasts,
  locale,
  t,
}: {
  state: StepFormState;
  /** The casts the chosen types make. */
  detectCasts: readonly unknown[];
  locale: Locale;
  t: WebTranslator<"data">;
}) {
  const base = useId();
  const detectType = (column: DetectedColumn) =>
    detectChoices[column.field.id] ?? column.inference.type;
  const quiet = "m-0 text-[13px] leading-5 text-ink-muted";
  return (
    <>
      <p className={quiet}>{t("detectHint")}</p>
      {loadingDetect ? (
        <p role="status" className={quiet}>
          {t("detectLoading")}
        </p>
      ) : detected && !detected.length ? (
        <p className={quiet}>{t("detectNone")}</p>
      ) : detected ? (
        <ul
          aria-label={t("detect")}
          className="m-0 grid min-w-0 list-none gap-4 p-0 phone:grid-cols-2"
        >
          {detected.map((column, index) => {
            const type = detectType(column);
            const check =
              type === column.inference.type || type === "string"
                ? undefined
                : detectedReading(column, type, locale);
            const hintId = `${base}-${index}`;
            return (
              <li key={column.field.id} className="flex min-w-0 flex-col gap-1">
                <Field label={column.field.name}>
                  <Select
                    aria-label={column.field.name + " · " + t("type")}
                    aria-describedby={hintId}
                    value={type}
                    onValueChange={(next) =>
                      setDetectChoices((current) => ({
                        ...current,
                        [column.field.id]: next as InferredType,
                      }))
                    }
                    options={READ_TYPES.map((option) => ({
                      value: option,
                      label: t(`types.${option}`),
                    }))}
                  />
                </Field>
                <InferenceHint
                  id={hintId}
                  inference={column.inference}
                  type={type}
                  reading={check?.ok ? check.reading : undefined}
                  assumed={check?.ok ? check.assumed : undefined}
                  failure={
                    check && !check.ok
                      ? { index: check.index, value: check.value }
                      : undefined
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      {detected?.length && !detectCasts.length ? (
        <p className={quiet}>{t("detectNothing")}</p>
      ) : null}
      <OnErrorField value={onError} onChange={setOnError} t={t} />
    </>
  );
}
