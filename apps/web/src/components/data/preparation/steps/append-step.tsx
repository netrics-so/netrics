"use client";
import { useEffect, type ReactNode } from "react";
import type {
  DataField,
  PreparationGraph,
  PreparationNode,
} from "@netrics/domain";
import { previewData, previewPreparation } from "@/lib/data-api";
import { dataErrorKey, preparationAt } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { suggestAppendColumnMapping } from "@/lib/preparation-editing";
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
  },
  mappingFor,
  inputOptions,
  t,
}: {
  state: StepFormState;
  mappingFor: (choice: string) => Record<string, string>;
  inputOptions: () => ReactNode;
  t: WebTranslator<"data">;
}) {
  return (
    <div className="data-aggregations">
      {appendInputs.map((choice, index) => (
        <div className="data-aggregation" key={index}>
          <label className="field">
            {t("appendInput", { number: index + 1 })}
            <select
              required
              value={choice}
              onChange={(event) =>
                setAppendInputs((list) =>
                  list.map((item, at) =>
                    at === index ? event.target.value : item,
                  ),
                )
              }
            >
              {inputOptions()}
            </select>
          </label>
          {appendInputs.length > 2 ? (
            <button
              type="button"
              onClick={() =>
                setAppendInputs((list) => list.filter((_, at) => at !== index))
              }
            >
              {t("remove")}
            </button>
          ) : null}
        </div>
      ))}
      <label className="check">
        <input
          type="checkbox"
          checked={matchColumns}
          onChange={(event) => setMatchColumns(event.target.checked)}
        />
        {t("matchAppendColumns")}
      </label>
      <p className="help">{t("appendMatchHint")}</p>
      {matchColumns ? (
        <div>
          {loadingAppend ? <p role="status">{t("loading")}</p> : null}
          {appendInputs.map((choice, index) => {
            const source = appendSchemas[choice] ?? [],
              mapping = mappingFor(choice);
            return choice ? (
              <fieldset
                className="data-editor-fields"
                key={index}
                disabled={loadingAppend}
              >
                <legend>{t("appendInput", { number: index + 1 })}</legend>
                {appendTargets.map((target) => {
                  const selected =
                    Object.entries(mapping).find(
                      ([, targetId]) => targetId === target.id,
                    )?.[0] ?? "";
                  return (
                    <label className="field" key={target.id}>
                      {target.name}
                      <select
                        value={selected}
                        onChange={(event) => {
                          const next = Object.fromEntries(
                            Object.entries(mapping).filter(
                              ([, targetId]) => targetId !== target.id,
                            ),
                          );
                          if (event.target.value)
                            next[event.target.value] = target.id;
                          setAppendMappings((current) => ({
                            ...current,
                            [choice]: next,
                          }));
                        }}
                      >
                        <option value="">{t("noMatchingColumn")}</option>
                        {source
                          .filter(
                            (field) =>
                              field.type === target.type ||
                              field.id === selected,
                          )
                          .map((field) => (
                            <option
                              key={field.id}
                              value={field.id}
                              disabled={
                                !!mapping[field.id] &&
                                mapping[field.id] !== target.id
                              }
                            >
                              {field.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  );
                })}
              </fieldset>
            ) : null;
          })}
        </div>
      ) : null}
      <button
        type="button"
        disabled={appendInputs.length >= 20}
        onClick={() => setAppendInputs((list) => [...list, ""])}
      >
        {t("addInput")}
      </button>
    </div>
  );
}
