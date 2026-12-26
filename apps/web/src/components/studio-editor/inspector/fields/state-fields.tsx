"use client";

import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useState } from "react";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import { STATE_LIST_MAX } from "@netrics/contracts";
import {
  SERVICE_STATES,
  SERVICE_STATE_OVERRIDES_MAX,
  isKnownServiceStateValue,
  serviceStateKey,
  type DashboardDataFilter,
  type ServiceState,
} from "@netrics/domain";

import { useDashboardData } from "@/components/studio/dashboard-data-provider";
import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import {
  stateBindingFor,
  stateFieldChoices,
  stateItemNames,
  stateModels,
  withStateField,
} from "@/lib/studio-state";

import { useNumberText } from "../use-number-text";
import { FilterExclusions } from "./filter-exclusions";
import { ModelField } from "./items-fields";

type CatalogModel = PublishedModelCatalog["models"][number];
export type StateWidget = Extract<DashboardWidget, { type: "state" }>;

/*
 * A state widget's fields (#875; spec "Per type", the state row; web UI
 * redesign, stage 5, Task 16). Data: its model, which dimensions give each
 * item's name, state, change time and rollback flag, the one item, how
 * source values map to states, and which shared filters apply. Style: the
 * list or one item, how many, and the change time.
 */

/**
 * The single form's item as typed, taken exactly as written (#900: an
 * item's name may begin or end with a space, and the server matches it
 * whole); empty or only spaces is none (the summary).
 */
export function commitStateItem(draft: string): string | null {
  return draft.trim() === "" ? null : draft.slice(0, 200);
}

/**
 * The source values a state widget's mapping lists (#875): those it already
 * maps, then each value of the live preview that no built-in word knows,
 * once per `serviceStateKey`, at most `SERVICE_STATE_OVERRIDES_MAX`.
 */
export function stateMappingValues(
  mapped: Readonly<Record<string, ServiceState>>,
  previewValues: readonly (string | null)[],
): string[] {
  const seen = new Set<string>();
  const values: string[] = [];
  for (const value of [...Object.keys(mapped), ...previewValues]) {
    if (value === null || value.trim() === "") continue;
    const key = serviceStateKey(value);
    if (seen.has(key)) continue;
    if (!Object.hasOwn(mapped, value) && isKnownServiceStateValue(value))
      continue;
    seen.add(key);
    values.push(value);
  }
  return values.slice(0, SERVICE_STATE_OVERRIDES_MAX);
}

/** "None" and "All (a summary)" as values (never ""). */
const NONE = ":none";
const SUMMARY = ":summary";
/** An item's value: its name after a prefix, so no name meets the above. */
const ITEM = "item:";

/** A dimension's Select options, with a saved one the model lost. */
function dimensionOptions(
  value: string | undefined,
  choices: ReadonlyArray<{ id: string; name: string }>,
) {
  return [
    ...(value !== undefined && !choices.some((choice) => choice.id === value)
      ? [{ value, label: value }]
      : []),
    ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
  ];
}

/** The state widget's Data tab after its Type. */
export function StateDataFields({
  widget,
  models,
  modelsFailed = false,
  onRetryModels,
  filters,
  dispatch,
  workspaceId,
}: {
  widget: StateWidget;
  models: readonly CatalogModel[];
  modelsFailed?: boolean;
  onRetryModels?: () => void;
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
}) {
  const t = useT("studio.state"),
    words = useT("screen.state"),
    own = useT("studio.fields.state");
  const preview = useDashboardData()?.states?.get(widget.id);
  const candidates = stateModels(models);
  const model = models.find(
    (entry) => entry.modelId === widget.binding.modelId,
  );
  const setBinding = (binding: StateWidget["binding"]) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch: { binding } });
  const options = (patch: Partial<StateWidget["options"]>) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  /** Sets or clears an optional dimension. */
  const optional = (
    key: "changedAtDimensionId" | "rolledBackDimensionId",
    value: string,
  ) => {
    const { [key]: _old, ...rest } = widget.binding;
    setBinding(value === NONE ? rest : { ...rest, [key]: value });
  };
  /** Sets name or state; the other role's field swaps them at once. */
  const setRole = (
    role: "nameDimensionId" | "stateDimensionId",
    value: string,
  ) => {
    if (value === widget.binding[role]) return;
    setBinding(withStateField(widget.binding, role, value, model));
  };
  const choices = model
    ? stateFieldChoices(model, widget.binding)
    : { names: [], states: [], changed: [], flags: [] };
  // The source values no built-in word knows, over every matching item,
  // not only the rows shown (review).
  const mapping = stateMappingValues(
    widget.options.states,
    preview?.sourceValues ?? [],
  );
  const names = stateItemNames(preview?.items ?? []);
  const [search, setSearch] = useState("");
  const needle = search.toLocaleLowerCase();
  const itemOptions: ComboboxOption[] = [
    { value: SUMMARY, label: t("itemWorst") },
    ...names.map((name) => ({ value: `${ITEM}${name}`, label: name })),
  ].filter(
    (option) => !needle || option.label.toLocaleLowerCase().includes(needle),
  );
  const item = widget.options.item ?? null;
  const optionalSelect = (
    key: "changed" | "rolledBack",
    value: string | undefined,
    offered: ReadonlyArray<{ id: string; name: string }>,
    onChange: (value: string) => void,
  ) => (
    <Field label={t(key)}>
      <Select
        value={value ?? NONE}
        options={[
          { value: NONE, label: t("none") },
          ...dimensionOptions(value, offered),
        ]}
        onValueChange={(next) => {
          if (next !== (value ?? NONE)) onChange(next);
        }}
      />
    </Field>
  );
  return (
    <>
      <p className="m-0 text-[13px] leading-5 text-ink-muted">{t("help")}</p>
      <ModelField
        label={t("model")}
        value={widget.binding.modelId}
        candidates={candidates}
        failed={modelsFailed}
        {...(onRetryModels ? { onRetry: onRetryModels } : {})}
        searchLabel={own("modelSearch")}
        emptyLabel={own("modelEmpty")}
        failedLabel={own("modelsFailed")}
        notLoadedLabel={own("notLoaded")}
        workspaceId={workspaceId}
        onChange={(next) => {
          const binding = stateBindingFor(next, filters);
          if (binding) setBinding(binding);
        }}
      />
      <Field label={t("name")}>
        <Select
          value={widget.binding.nameDimensionId}
          options={dimensionOptions(
            widget.binding.nameDimensionId,
            choices.names,
          )}
          onValueChange={(value) => setRole("nameDimensionId", value)}
        />
      </Field>
      <Field label={t("state")}>
        <Select
          value={widget.binding.stateDimensionId}
          options={dimensionOptions(
            widget.binding.stateDimensionId,
            choices.states,
          )}
          onValueChange={(value) => setRole("stateDimensionId", value)}
        />
      </Field>
      {optionalSelect(
        "changed",
        widget.binding.changedAtDimensionId,
        choices.changed,
        (value) => optional("changedAtDimensionId", value),
      )}
      {optionalSelect(
        "rolledBack",
        widget.binding.rolledBackDimensionId,
        choices.flags,
        (value) => optional("rolledBackDimensionId", value),
      )}
      {widget.options.layout === "single" ? (
        <Field label={t("item")}>
          <Combobox
            value={item === null ? SUMMARY : `${ITEM}${item}`}
            options={itemOptions}
            search={{ value: search, onValueChange: setSearch }}
            // A name the preview does not hold (yet): taken as typed.
            createOption={(text) => {
              const typed = commitStateItem(text);
              return typed === null
                ? null
                : { value: `${ITEM}${typed}`, label: typed };
            }}
            createLabel={(label) => own("useItem", { label })}
            labelOf={(value) =>
              value === SUMMARY
                ? t("itemWorst")
                : value.startsWith(ITEM)
                  ? value.slice(ITEM.length)
                  : null
            }
            searchLabel={own("itemSearch")}
            emptyLabel={own("itemEmpty")}
            onValueChange={(value) => {
              const next =
                value === SUMMARY
                  ? null
                  : commitStateItem(value.slice(ITEM.length));
              setSearch("");
              if (next !== item) options({ item: next });
            }}
          />
        </Field>
      ) : null}
      {mapping.length ? (
        <FieldGroup label={t("mapping")} description={t("mappingHelp")}>
          {mapping.map((value) => (
            <Field key={value} label={value}>
              <Select
                value={widget.options.states[value] ?? "unknown"}
                options={[
                  { value: "unknown", label: words("unknown") },
                  ...SERVICE_STATES.filter((state) => state !== "unknown").map(
                    (state) => ({ value: state, label: words(state) }),
                  ),
                ]}
                onValueChange={(next) => {
                  const { [value]: _old, ...rest } = widget.options.states;
                  options({
                    states:
                      next === "unknown"
                        ? rest
                        : { ...rest, [value]: next as ServiceState },
                  });
                }}
              />
            </Field>
          ))}
        </FieldGroup>
      ) : null}
      <FilterExclusions
        filters={filters}
        exclusions={widget.binding.exclusions}
        onChange={(exclusions) => setBinding({ ...widget.binding, exclusions })}
      />
    </>
  );
}

/** Whether a state widget shows "At most": a list does. */
function limitShown(widget: unknown): boolean {
  const state = widget as { type?: string; options?: { layout?: string } };
  return state.type === "state" && state.options?.layout === "list";
}

/** The state widget's Style tab: the list or one item, how many, when. */
export function StateStyleFields({
  widget,
  slideId,
  dispatch,
}: {
  widget: StateWidget;
  slideId: string | null;
  dispatch: (action: StudioAction) => void;
}) {
  const t = useT("studio.state"),
    own = useT("studio.fields.state");
  const options = (patch: Partial<StateWidget["options"]>) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  const limitId = `state-limit-${widget.id}`;
  const limit = useNumberText({
    key: `field:${widget.id}:stateLimit`,
    value: widget.options.limit,
    at: {
      widgetId: widget.id,
      slideId,
      tab: "style",
      fieldId: limitId,
      label: t("limit"),
      live: limitShown,
    },
  });
  return (
    <>
      <SegmentedControl
        label={t("layout")}
        value={widget.options.layout}
        options={[
          { value: "single", label: t("single") },
          { value: "list", label: t("list") },
        ]}
        onValueChange={(layout) =>
          options({ layout: layout as StateWidget["options"]["layout"] })
        }
      />
      {widget.options.layout === "single" ? (
        // The item is a data choice (spec "Per type"): say where it is.
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          {own("itemOnData")}
        </p>
      ) : null}
      {widget.options.layout === "list" ? (
        <Field
          label={t("limit")}
          description={own("limitRange", { max: STATE_LIST_MAX })}
        >
          <NumberField
            id={limitId}
            value={widget.options.limit}
            min={1}
            max={STATE_LIST_MAX}
            step={1}
            text={limit.text}
            onTextChange={limit.onTextChange}
            onValueChange={(next) => {
              if (next !== null && next !== widget.options.limit)
                options({ limit: next });
            }}
            labels={{ increment: own("increase"), decrement: own("decrease") }}
          />
        </Field>
      ) : null}
      {widget.binding.changedAtDimensionId ? (
        <Switch
          label={t("showChanged")}
          checked={widget.options.showChanged}
          onCheckedChange={(showChanged) => options({ showChanged })}
        />
      ) : (
        // Its field is a data choice: say where it is.
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          {own("changedOnData")}
        </p>
      )}
    </>
  );
}
