"use client";
import { useEffect, type ReactNode } from "react";
import type { DataField, PreparationGraph } from "@netrics/domain";
import { previewData, previewPreparation } from "@/lib/data-api";
import { dataErrorKey, preparationAt } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ColumnSelect } from "../../fields";
import type { StepFormState } from "./step-state";

/** Reads the other input's columns while the join step is chosen. */
export function useJoinFields({
  state: {
    other,
    operation,
    setOtherFields,
    setLoadingOther,
    setJoinKeys,
    setError,
  },
  workspaceId,
  graph,
  draft,
  t,
}: {
  state: StepFormState;
  workspaceId: string;
  graph?: PreparationGraph;
  draft?: { id: string; version: number };
  t: WebTranslator<"data">;
}) {
  useEffect(() => {
    let alive = true;
    setOtherFields([]);
    setLoadingOther(false);
    if (!other || operation !== "join") return;
    setLoadingOther(true);
    const result =
      other.startsWith("step:") && graph
        ? previewPreparation(
            workspaceId,
            preparationAt(graph, other.slice(5)),
            draft,
          ).then((preview) => preview.outputs[other.slice(5)]!)
        : previewData(workspaceId, other.slice(8), draft);
    result
      .then((value) => {
        if (alive) {
          setOtherFields(value.fields);
          setJoinKeys((current) =>
            current.map((pair) => ({
              ...pair,
              right: pair.right || value.fields[0]?.id || "",
            })),
          );
        }
      })
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingOther(false);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, other, operation, graph, t, draft?.id, draft?.version]);
}

/** A join step: the other input, the key pairs and how rows match. */
export function JoinStep({
  state: {
    other,
    setOther,
    otherFields,
    joinKeys,
    setJoinKeys,
    loadingOther,
    namePrefix,
    setNamePrefix,
    mode,
    setMode,
    cardinality,
    setCardinality,
  },
  fields,
  otherId,
  inputOptions,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  otherId: string;
  inputOptions: () => ReactNode;
  t: WebTranslator<"data">;
}) {
  return (
    <>
      <label className="field" htmlFor={otherId}>
        {t("otherDataset")}
        <select
          id={otherId}
          required
          value={other}
          onChange={(event) => {
            setOther(event.target.value);
            setJoinKeys((current) =>
              current.map((pair) => ({ ...pair, right: "" })),
            );
          }}
        >
          {inputOptions()}
        </select>
      </label>
      <div className="data-aggregations">
        {joinKeys.map((pair, index) => (
          <div className="data-aggregation" key={index}>
            <ColumnSelect
              label={t("leftKey")}
              fields={fields.filter((field) => field.type !== "json")}
              value={pair.left}
              onChange={(left) =>
                setJoinKeys((list) =>
                  list.map((item, at) =>
                    at === index ? { ...item, left } : item,
                  ),
                )
              }
            />
            <ColumnSelect
              label={t("rightKey")}
              fields={otherFields.filter((field) => {
                const left = fields.find((field) => field.id === pair.left);
                return (
                  field.type !== "json" && (!left || field.type === left.type)
                );
              })}
              value={pair.right}
              onChange={(right) =>
                setJoinKeys((list) =>
                  list.map((item, at) =>
                    at === index ? { ...item, right } : item,
                  ),
                )
              }
              disabled={loadingOther}
            />
            {joinKeys.length > 1 ? (
              <button
                type="button"
                onClick={() =>
                  setJoinKeys((list) => list.filter((_, at) => at !== index))
                }
              >
                {t("remove")}
              </button>
            ) : null}
          </div>
        ))}
        <button
          type="button"
          disabled={joinKeys.length >= 10}
          onClick={() =>
            setJoinKeys((list) => [...list, { left: "", right: "" }])
          }
        >
          {t("addJoinKey")}
        </button>
      </div>
      <label className="field">
        {t("mergedNamePrefix")}
        <input
          maxLength={100}
          value={namePrefix}
          onChange={(event) => setNamePrefix(event.target.value)}
        />
      </label>
      <div className="data-form-grid">
        <label className="field">
          {t("joinMode")}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
          >
            <option value="left">{t("leftJoin")}</option>
            <option value="inner">{t("innerJoin")}</option>
          </select>
        </label>
        <label className="field">
          {t("cardinality")}
          <select
            value={cardinality}
            onChange={(e) =>
              setCardinality(e.target.value as typeof cardinality)
            }
          >
            <option value="many_to_one">{t("manyToOne")}</option>
            <option value="one_to_one">{t("oneToOne")}</option>
          </select>
        </label>
      </div>
      <p className="page-meta">{t("joinHint")}</p>
    </>
  );
}
