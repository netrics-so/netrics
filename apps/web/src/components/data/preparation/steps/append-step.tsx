"use client";
import { useEffect } from "react";
import type {
  DataField,
  PreparationGraph,
  PreparationNode,
} from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import { previewData, previewPreparation } from "@/lib/data-api";
import { dataErrorKey, preparationAt } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { suggestAppendColumnMapping } from "@/lib/preparation-editing";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Select } from "@netrics/ui/components/select";
import { InputSelect } from "../../fields/dataset-select";
import { AddRowButton } from "./repeat-row";
import type { StepFormState } from "./step-state";

/** Reads each input's columns while an append matches columns by name. */
export function useAppendSchemas({
  state: {
    operation,
    matchColumns,
    appendInputs,
    setLoadingAppend,
    setAppendSchemas,
    setAppendTargets,
    setError,
  },
  workspaceId,
  graph,
  initial,
  draft,
  t,
}: {
  state: StepFormState;
  workspaceId: string;
  graph?: PreparationGraph;
  initial?: PreparationNode;
  draft?: { id: string; version: number };
  t: WebTranslator<"data">;
}) {
  const appendKey = JSON.stringify(appendInputs);
  useEffect(() => {
    let alive = true;
    setLoadingAppend(false);
    if (operation !== "append" || !matchColumns) return;
    const choices = JSON.parse(appendKey) as string[];
    setLoadingAppend(true);
    const load = async () => {
      const loaded: Record<string, DataField[]> = {};
      for (let offset = 0; offset < choices.length && alive; offset += 4) {
        await Promise.all(
          choices
            .slice(offset, offset + 4)
            .filter(Boolean)
            .map(async (choice) => {
              const value =
                choice.startsWith("step:") && graph
                  ? (
                      await previewPreparation(
                        workspaceId,
                        preparationAt(graph, choice.slice(5)),
                        draft,
                      )
                    ).outputs[choice.slice(5)]!
                  : await previewData(workspaceId, choice.slice(8), draft);
              loaded[choice] = value.fields;
            }),
        );
      }
      if (!alive) return;
      setAppendSchemas(loaded);
      setAppendTargets((current) => {
        if (current.length) return current;
        const first = choices[0],
          source = first ? (loaded[first] ?? []) : [];
        const mapping =
          initial?.type === "append" && first?.startsWith("step:")
            ? initial.columnMappings?.[first.slice(5)]
            : undefined;
        return mapping
          ? source.flatMap((field) =>
              mapping[field.id] ? [{ ...field, id: mapping[field.id]! }] : [],
            )
          : source;
      });
    };
    void load()
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingAppend(false);
      });
    return () => {
      alive = false;
    };
  }, [
    operation,
    matchColumns,
    appendKey,
    workspaceId,
    graph,
    initial,
    t,
    draft?.id,
    draft?.version,
  ]);
}

/** How an append input's columns map onto the target columns. */
export function appendMapping(
  { appendMappings, appendSchemas, appendTargets }: StepFormState,
  initial: PreparationNode | undefined,
  choice: string,
): Record<string, string> {
  if (Object.hasOwn(appendMappings, choice)) return appendMappings[choice]!;
  const source = appendSchemas[choice] ?? [];
  // Existing inputs without a mapping keep append-by-ID semantics. Reopening
  // a partly mapped append must not infer new name joins for those inputs.
  if (
    initial?.type === "append" &&
    choice.startsWith("step:") &&
    initial.inputs.includes(choice.slice(5))
  )
    return Object.fromEntries(source.map((field) => [field.id, field.id]));
  return suggestAppendColumnMapping(appendTargets, source);
}

/** The Select value of "no matching column" (no column id holds a NUL). */
const NO_MATCH = "\u0000none";

/** An append step: its inputs and, optionally, how their columns match. */
export function AppendStep({
  state: {
    appendInputs,
    setAppendInputs,
    matchColumns,
    setMatchColumns,
    loadingAppend,
    appendSchemas,
    appendTargets,
    setAppendMappings,
    fieldErrors,
  },
  mappingFor,
  inputNodes,
  nodeName,
  sources,
  t,
}: {
  state: StepFormState;
  mappingFor: (choice: string) => Record<string, string>;
  inputNodes: PreparationNode[];
  nodeName: (node: PreparationNode) => string;
  sources: DataSource[];
  t: WebTranslator<"data">;
}) {
  return (
    <>
      {appendInputs.map((choice, index) => (
        <div key={index} className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <InputSelect
              label={t("appendInput", { number: index + 1 })}
              inputNodes={inputNodes}
              nodeName={nodeName}
              sources={sources}
              value={choice}
              error={fieldErrors[`input:${index}`]}
              onChange={(next) =>
                setAppendInputs((list) =>
                  list.map((item, at) => (at === index ? next : item)),
                )
              }
            />
          </div>
          {appendInputs.length > 2 ? (
            // Level with the control (under its 13 px label), not with
            // its error line.
            <div className="flex h-11 shrink-0 items-center mt-6.5">
              <Button
                type="button"
                variant="ghost"
                size="small"
                icon="trash"
                aria-label={t("stepForm.removeItem", {
                  name: t("appendInput", { number: index + 1 }),
                })}
                onClick={() =>
                  setAppendInputs((list) =>
                    list.filter((_, at) => at !== index),
                  )
                }
              >
                {t("remove")}
              </Button>
            </div>
          ) : null}
        </div>
      ))}
      <AddRowButton
        disabled={appendInputs.length >= 20}
        disabledReason={t("stepForm.inputsMax")}
        onClick={() => setAppendInputs((list) => [...list, ""])}
      >
        {t("addInput")}
      </AddRowButton>
      <Checkbox
        label={t("matchAppendColumns")}
        description={t("appendMatchHint")}
        checked={matchColumns}
        onCheckedChange={setMatchColumns}
      />
      {matchColumns && loadingAppend ? (
        <p role="status" className="m-0 text-[13px] text-ink-muted">
          {t("loading")}
        </p>
      ) : null}
      {matchColumns
        ? appendInputs.map((choice, index) => {
            if (!choice) return null;
            const source = appendSchemas[choice] ?? [],
              mapping = mappingFor(choice);
            return (
              <FieldGroup
                key={index}
                label={t("stepForm.columnMapping", { number: index + 1 })}
                disabled={loadingAppend}
              >
                <div className="grid min-w-0 gap-4 phone:grid-cols-2">
                  {appendTargets.map((target) => {
                    const selected =
                      Object.entries(mapping).find(
                        ([, targetId]) => targetId === target.id,
                      )?.[0] ?? NO_MATCH;
                    return (
                      <Field key={target.id} label={target.name}>
                        <Select
                          value={selected}
                          disabled={loadingAppend}
                          onValueChange={(next) => {
                            const kept = Object.fromEntries(
                              Object.entries(mapping).filter(
                                ([, targetId]) => targetId !== target.id,
                              ),
                            );
                            if (next !== NO_MATCH) kept[next] = target.id;
                            setAppendMappings((current) => ({
                              ...current,
                              [choice]: kept,
                            }));
                          }}
                          options={[
                            { value: NO_MATCH, label: t("noMatchingColumn") },
                            ...source
                              .filter(
                                (field) =>
                                  field.type === target.type ||
                                  field.id === selected,
                              )
                              .map((field) => ({
                                value: field.id,
                                label: field.name,
                                disabled:
                                  !!mapping[field.id] &&
                                  mapping[field.id] !== target.id,
                              })),
                          ]}
                        />
                      </Field>
                    );
                  })}
                </div>
              </FieldGroup>
            );
          })
        : null}
    </>
  );
}
