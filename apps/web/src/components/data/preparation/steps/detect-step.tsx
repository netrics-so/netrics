"use client";
import { useEffect } from "react";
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
import { InferenceHint } from "../../inference-hint";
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
  const detectType = (column: DetectedColumn) =>
    detectChoices[column.field.id] ?? column.inference.type;
  return (
    <div className="data-detect-types">
      <p className="help">{t("detectHint")}</p>
      {loadingDetect ? (
        <p role="status">{t("detectLoading")}</p>
      ) : detected && !detected.length ? (
        <p className="help">{t("detectNone")}</p>
      ) : detected ? (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t("field")}</th>
              <th scope="col">{t("type")}</th>
            </tr>
          </thead>
          <tbody>
            {detected.map((column) => {
              const type = detectType(column);
              const check =
                type === column.inference.type || type === "string"
                  ? undefined
                  : detectedReading(column, type, locale);
              return (
                <tr key={column.field.id}>
                  <th scope="row">{column.field.name}</th>
                  <td>
                    <select
                      aria-label={column.field.name + " · " + t("type")}
                      value={type}
                      onChange={(e) =>
                        setDetectChoices((current) => ({
                          ...current,
                          [column.field.id]: e.target.value as InferredType,
                        }))
                      }
                    >
                      {READ_TYPES.map((option) => (
                        <option key={option} value={option}>
                          {t(`types.${option}`)}
                        </option>
                      ))}
                    </select>
                    <InferenceHint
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {detected?.length && !detectCasts.length ? (
        <p className="help">{t("detectNothing")}</p>
      ) : null}
      <label className="field">
        {t("onError")}
        <select
          value={onError}
          onChange={(e) => setOnError(e.target.value as typeof onError)}
        >
          <option value="reject">{t("reject")}</option>
          <option value="null">{t("useNull")}</option>
        </select>
      </label>
    </div>
  );
}
