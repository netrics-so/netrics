"use client";
import { useEffect, useMemo } from "react";
import type {
  DataField,
  PreparationGraph,
  PreparationNode,
} from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import type { DataSource } from "@/lib/data-api";
import { previewData, previewPreparation } from "@/lib/data-api";
import { dataErrorKey, preparationAt } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { ColumnSelect } from "../../fields/columns";
import { InputSelect } from "../../fields/dataset-select";
import { AddRowButton, RepeatRow, useRepeatRows } from "./repeat-row";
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
    fieldErrors,
  },
  fields,
  inputNodes,
  nodeName,
  sources,
  t,
}: {
  state: StepFormState;
  fields: DataField[];
  inputNodes: PreparationNode[];
  nodeName: (node: PreparationNode) => string;
  sources: DataSource[];
  t: WebTranslator<"data">;
}) {
  const rows = useRepeatRows(joinKeys.length);
  // Looked up once per render, not per column of the other input (500 ×
  // 500 per key row before).
  const leftFields = useMemo(
    () => fields.filter((field) => field.type !== "json"),
    [fields],
  );
  const typeOf = useMemo(
    () => new Map(fields.map((field) => [field.id, field.type])),
    [fields],
  );
  const rightFieldsFor = (left: string) => {
    const type = typeOf.get(left);
    return otherFields.filter(
      (field) => field.type !== "json" && (!type || field.type === type),
    );
  };
  const changeKey = (index: number, next: Partial<(typeof joinKeys)[number]>) =>
    setJoinKeys((list) =>
      list.map((item, at) => (at === index ? { ...item, ...next } : item)),
    );
  return (
    <>
      <InputSelect
        label={t("otherDataset")}
        inputNodes={inputNodes}
        nodeName={nodeName}
        sources={sources}
        value={other}
        error={fieldErrors.other}
        onChange={(next) => {
          setOther(next);
          setJoinKeys((current) =>
            current.map((pair) => ({ ...pair, right: "" })),
          );
        }}
      />
      {joinKeys.map((pair, index) => (
        <RepeatRow
          key={rows.key(index)}
          label={t("stepForm.joinKeyRow", { number: index + 1 })}
          removeProps={rows.removeProps}
          onRemove={
            joinKeys.length > 1
              ? () =>
                  rows.remove(index, () =>
                    setJoinKeys((list) => list.filter((_, at) => at !== index)),
                  )
              : undefined
          }
          t={t}
        >
          <div className="grid min-w-0 gap-4 phone:grid-cols-2">
            <ColumnSelect
              label={t("leftKey")}
              fields={leftFields}
              value={pair.left}
              onChange={(left) => changeKey(index, { left })}
              error={fieldErrors[`left:${index}`]}
              searchable
            />
            <ColumnSelect
              label={t("rightKey")}
              fields={rightFieldsFor(pair.left)}
              value={pair.right}
              onChange={(right) => changeKey(index, { right })}
              disabled={loadingOther}
              error={fieldErrors[`right:${index}`]}
              searchable
            />
          </div>
        </RepeatRow>
      ))}
      <AddRowButton
        disabled={joinKeys.length >= 10}
        disabledReason={t("stepForm.joinKeysMax")}
        addProps={rows.addProps}
        onClick={() =>
          rows.add(() =>
            setJoinKeys((list) => [...list, { left: "", right: "" }]),
          )
        }
      >
        {t("addJoinKey")}
      </AddRowButton>
      <Field label={t("mergedNamePrefix")}>
        <Input
          maxLength={100}
          autoComplete="off"
          value={namePrefix}
          onChange={(event) => setNamePrefix(event.target.value)}
        />
      </Field>
      <div className="grid min-w-0 gap-4 phone:grid-cols-2">
        <Field label={t("joinMode")}>
          <Select
            value={mode}
            onValueChange={(next) => setMode(next as typeof mode)}
            options={[
              { value: "left", label: t("leftJoin") },
              { value: "inner", label: t("innerJoin") },
            ]}
          />
        </Field>
        <Field label={t("cardinality")} description={t("joinHint")}>
          <Select
            value={cardinality}
            onValueChange={(next) => setCardinality(next as typeof cardinality)}
            options={[
              { value: "many_to_one", label: t("manyToOne") },
              { value: "one_to_one", label: t("oneToOne") },
            ]}
          />
        </Field>
      </div>
    </>
  );
}
