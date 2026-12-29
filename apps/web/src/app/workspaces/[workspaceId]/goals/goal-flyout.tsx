"use client";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";
import {
  CURRENCY_DIMENSION,
  DEFAULT_RESOURCE_NOUN,
  GOAL_LIMITS,
  GOAL_PERIODS,
  RESOURCE_DIMENSION,
  aggregationName,
  allResourcesName,
  isGoalAggregation,
  periodLabel,
} from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { Section } from "@netrics/ui/components/section";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import { useId, useState, type FormEvent, type RefObject } from "react";

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
  useUnchangedReason,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import {
  useFilterRows,
  type FilterRow,
} from "@/components/studio-editor/inspector/fields/use-filter-rows";
import {
  useCurrencies,
  useDimensionValues,
  useResources,
} from "@/components/studio-editor/inspector/fields/use-metric-choices";
import type { StudioCurrency } from "@/components/studio-editor/shared/studio-types";
import {
  useListLoadError,
  useListWords,
} from "@/components/studio-editor/shared/use-option-list";
import { metricPickerLabel } from "@/lib/format-metric";
import { goalMetrics, type GoalBinding } from "@/lib/goals";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  bindMetricPatch,
  connectionsForType,
  currencyChoiceOf,
  currencyPatch,
  dimensionLabel,
  dimensionPatch,
  filterDimensions,
  findMetric,
  metricIdOf,
  metricsForType,
  resourcePatch,
} from "@/lib/studio-inspector";
import {
  choiceValue,
  currencyOptionLabel,
  needsCurrency,
} from "@/lib/tile-currency";
import {
  allResourcesOption,
  offersResourceChoice,
  resourceFieldLabel,
  resourceOptionLabel,
} from "@/lib/tile-resource";

import { MAX_GOAL_FILTERS, useGoalForm, type GoalForm } from "./use-goal-form";

/** The Resource select's value for "all of them" (a Select value is text). */
const ALL_RESOURCES = "__all__";

/*
 * The goal flyout of the Goals page (spec "Goals"): create or edit one
 * goal, as URL state of the list (`?goal=new|<id>`, the table's
 * useFlyoutParam). It stays mounted while the page shows, so it can slide
 * in and out and its GuardedFlyout keeps the work it holds: each opening
 * is a new form (components/form-flyout), the last goal stays in sight
 * while it closes. A save, and a delete from its footer, close it once
 * it is clean (Back, so no entry is left behind); Save on an unchanged
 * goal is disabled with the reason; a failed save is told at the top.
 *
 * Fields in the spec's order: Name; the metric binding (Source, Metric,
 * the app or site where the metric has resources, Aggregation where it
 * has more than one a goal can use); Currency for an amount; Filters on
 * the metric's other dimensions (at most ten in all); Period; Target, in
 * its unit. They are driven by the Studio inspector's pure patches and
 * its loading hooks, imported where they are. A role that may not edit
 * sees every field read-only and no Save.
 */
type GoalFlyoutProps = {
  workspaceId: string;
  /** The goal shown; "new" for a new one; null while closed. */
  goal: Goal | "new" | null;
  metrics: readonly WorkspaceMetric[];
  /** The workspace's display currency and what amounts convert into. */
  currency: StudioCurrency;
  can: { edit: boolean; remove: boolean };
  /** Why Delete is disabled, when it is (a role without dashboards:delete). */
  removeReason?: string | undefined;
  onOpenChange: (open: boolean) => void;
  /** Saved: the page says so and reads the list again; the flyout closes. */
  onSaved: (goal: Goal, created: boolean) => void;
  /**
   * The page's Delete (its question and request): true once deleted.
   * Without it (the Studio) a goal's flyout offers no Delete.
   */
  onDelete?: (goal: Goal) => Promise<boolean>;
  /**
   * Tracks the save from its start until it settles (the Studio passes
   * its pending edits' tracker, so its Save and leave guard wait for a
   * goal being created); unset, the save runs as it is.
   */
  trackSave?: <T>(work: Promise<T>) => Promise<T>;
  /**
   * Where the focus goes back on close: the button that opened it (the
   * Studio's New goal and Edit goal; Safari and Firefox on macOS do not
   * focus a clicked button). Unset: the package's default.
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
};

export function GoalFlyout(props: GoalFlyoutProps) {
  const open = props.goal !== null;
  // The last goal stays while it closes; each opening is a new form.
  const [shown, setShown] = useState<Goal | "new">(props.goal ?? "new");
  if (props.goal !== null && props.goal !== shown) setShown(props.goal);
  const opening = useOpenings(open);
  if (opening === 0) return null;
  return (
    <GoalPanel
      key={opening}
      {...props}
      opening={opening}
      open={open}
      current={props.goal ?? shown}
    />
  );
}

function GoalPanel({
  workspaceId,
  metrics,
  currency,
  can,
  removeReason,
  onOpenChange,
  onSaved,
  onDelete,
  trackSave,
  returnFocusTo,
  opening,
  open,
  current,
}: GoalFlyoutProps & {
  opening: number;
  open: boolean;
  current: Goal | "new";
}) {
  const t = useT("goals.flyout");
  const common = useT("common");
  const locale = useLocale();
  const formId = `${useId()}goal`;
  const existing = current === "new" ? null : current;
  const [deleted, setDeleted] = useState(false);

  const form = useGoalForm({
    workspaceId,
    goal: existing,
    metrics,
    session: opening,
    // A save conflict's "Save mine anyway" saved: as after Save.
    onSaved: (saved) => {
      onSaved(saved, false);
      flyout.closeWhenClean();
    },
    // The goal deleted meanwhile: the flyout's own Close (it asks about
    // the unsaved input).
    leave: { label: common("close"), onLeave: () => flyout.requestClose() },
  });
  const readOnly = !can.edit;
  const flyout = useFormFlyout({
    open,
    dirty: !readOnly && !deleted && form.dirty,
    busy: form.saving,
    onClose: () => onOpenChange(false),
    discard: { title: t("discardTitle"), text: t("discardText") },
    // The draft is discarded: its save conflict's choice too (#1207).
    onDiscard: () => form.conflict.dismiss(),
  });
  // Saving an unchanged goal does nothing: Save says so.
  const unchanged = useUnchangedReason(existing === null || form.dirty);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || unchanged !== null) return;
    const saved = await (trackSave ? trackSave(form.save()) : form.save());
    if (!saved) return;
    onSaved(saved, existing === null);
    flyout.closeWhenClean();
  }

  async function remove(goal: Goal) {
    if (!onDelete || !(await onDelete(goal))) return;
    // Gone: nothing is unsaved any more, and it closes.
    form.conflict.dismiss();
    setDeleted(true);
    flyout.closeWhenClean();
  }

  const metric = form.binding ? findMetric(metrics, form.binding) : undefined;
  const description = existing
    ? metric
      ? t("editDescription", {
          metric: metric.name,
          source: metric.connectionName,
        })
      : undefined
    : t("newDescription");

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        {...(returnFocusTo ? { returnFocusTo } : {})}
        title={existing ? existing.name : t("newTitle")}
        {...(description ? { description } : {})}
        icon={<Icon name="goal" size={18} />}
        closeLabel={common("close")}
        data-testid="goal-flyout"
        footerStart={
          existing && can.edit && onDelete ? (
            <Button
              variant="ghost"
              icon="trash"
              disabled={form.saving || !can.remove}
              {...(!can.remove && removeReason
                ? { disabledReason: removeReason }
                : {})}
              onClick={() => void remove(existing)}
            >
              {t("delete")}
            </Button>
          ) : undefined
        }
        footer={
          readOnly ? (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {common("close")}
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={form.saving}
                onClick={flyout.requestClose}
              >
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={form.saving}
                disabled={unchanged !== null}
                {...(unchanged !== null ? { disabledReason: unchanged } : {})}
              >
                {existing ? t("save") : t("create")}
              </Button>
            </>
          )
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          <FormFailure title={form.error} />
          {form.conflict.banner}
          <GoalFields
            workspaceId={workspaceId}
            form={form}
            metrics={metrics}
            currency={currency}
            readOnly={readOnly}
            locale={locale}
          />
        </form>
      </GuardedFlyout>
      {flyout.dialog}
    </>
  );
}

/** The binding's filters without one dimension's (dimensionPatch). */
function withoutDimension(
  binding: GoalBinding,
  dimension: string,
): Record<string, string> {
  return (
    dimensionPatch(binding, dimension, null) as {
      dimensions: Record<string, string>;
    }
  ).dimensions;
}

/** The flyout's fields; each opening mounts them anew (filter rows too). */
function GoalFields({
  workspaceId,
  form,
  metrics,
  currency,
  readOnly,
  locale,
}: {
  workspaceId: string;
  form: GoalForm;
  metrics: readonly WorkspaceMetric[];
  currency: StudioCurrency;
  readOnly: boolean;
  locale: ReturnType<typeof useLocale>;
}) {
  const t = useT("goals.flyout");
  const { binding } = form;
  const metric = binding ? findMetric(metrics, binding) : undefined;
  const resources = useResources(workspaceId, metric);
  const noun = resources.noun ?? DEFAULT_RESOURCE_NOUN;
  const resourceId = binding?.dimensions[RESOURCE_DIMENSION] ?? null;
  const perCurrency = needsCurrency(metric);
  const currencies = useCurrencies(
    workspaceId,
    perCurrency ? metric : undefined,
    binding?.period ?? "this_month",
    resourceId,
  );
  // A list that failed to load: said at its control, with its retry (the
  // Studio's words for the same lists).
  const resourcesLoadError = useListLoadError(
    { resources: resources.list },
    { plural: noun.plural },
  );
  // The currencies in the goal's own words (the Studio's say "the
  // widget's"), the API's reason after them; the retry as the Studio's.
  const listWords = useListWords();
  const currenciesLoadError =
    currencies.list.status === "failed"
      ? {
          label: [t("currencyFailed"), currencies.error]
            .filter(Boolean)
            .join(" "),
          retryLabel: listWords("currencies").retry,
          onRetry: currencies.list.retry,
        }
      : undefined;
  // Filters: every dimension filtered but the resource and the currency
  // (fields of their own), in the binding's order, then those the metric
  // offers. The rows are one ordered list (`useFilterRows`, shared with
  // the Studio's metric filters): the values live in the binding.
  const choosable = metric && binding ? filterDimensions(metric, binding) : [];
  const filtered = Object.keys(binding?.dimensions ?? {}).filter(
    (dimension) =>
      dimension !== RESOURCE_DIMENSION && dimension !== CURRENCY_DIMENSION,
  );
  const filterRows = useFilterRows({
    dimensions: [...new Set([...filtered, ...choosable])],
    offered: choosable,
    valueOf: (dimension) => binding?.dimensions[dimension] ?? null,
  });

  if (!binding) return null;
  const patch = (next: object | null) => {
    if (next) form.patch(next as Partial<GoalBinding>);
  };

  // Source and metric: the metrics a goal can follow, by connection.
  const candidates = goalMetrics(metricsForType(metrics, "metric"));
  const connections = connectionsForType(candidates, "metric");
  const ofConnection = candidates.filter(
    (candidate) => candidate.connectionId === binding.connectionId,
  );
  const sourceOptions: ComboboxOption[] = connections.map((connection) => ({
    value: connection.id,
    label: connection.name,
  }));
  const metricOptions: ComboboxOption[] = ofConnection.map((candidate) => ({
    value: metricIdOf(candidate),
    label: metricPickerLabel(candidate, locale),
  }));
  const bind = (next: WorkspaceMetric | undefined) => {
    if (!next) return;
    // A row still waiting for a value goes with the metric it was for.
    filterRows.dropPending();
    patch(bindMetricPatch(binding, next));
  };

  const aggregations = (metric?.aggregations ?? [binding.aggregation]).filter(
    isGoalAggregation,
  );

  const nameOf = (dimension: string) =>
    metric?.dimensionNames?.[dimension] ?? dimensionLabel(dimension);
  const { rows, free } = filterRows;
  // The filters set, and the rows that wait for a value.
  const total =
    Object.keys(binding.dimensions).length +
    rows.filter((row) => row.value === null).length;
  const addReason =
    total >= MAX_GOAL_FILTERS
      ? t("tooManyFilters")
      : free.length === 0
        ? t("everyDimension")
        : null;

  function setRow(
    row: FilterRow,
    next: { dimension: string; value: string | null },
  ) {
    let dimensions = binding!.dimensions;
    if (row.dimension !== next.dimension || next.value === null)
      dimensions = withoutDimension(binding!, row.dimension);
    if (next.value !== null)
      dimensions = { ...dimensions, [next.dimension]: next.value };
    if (row.value !== null || next.value !== null) form.patch({ dimensions });
    filterRows.changed(row, next);
  }
  function removeRow(row: FilterRow) {
    filterRows.removed(row);
    if (row.value !== null)
      form.patch({
        dimensions: withoutDimension(binding!, row.dimension),
      });
  }

  // Currency: one currency exactly (its total this period) or every
  // amount converted into one; a goal never follows the workspace's.
  const choice = currencyChoiceOf(binding);
  const currencyOptions: SelectOption[] = [
    ...currency.convertible.map((code) => ({
      value: `convert:${code}`,
      label: t("convertedTo", { currency: code }),
    })),
    ...(choice.kind === "only" &&
    !currencies.totals?.some((option) => option.currency === choice.currency)
      ? [{ value: choiceValue(choice), label: choice.currency }]
      : []),
    ...(currencies.totals ?? []).map((option) => ({
      value: `only:${option.currency}`,
      label: currencyOptionLabel(option, locale),
    })),
  ];

  const resourceOptions: SelectOption[] = [
    { value: ALL_RESOURCES, label: allResourcesOption(noun, locale) },
    ...(resourceId &&
    !resources.resources?.some((resource) => resource.id === resourceId)
      ? [{ value: resourceId, label: binding.resourceName ?? resourceId }]
      : []),
    ...(resources.resources ?? []).map((resource) => ({
      value: resource.id,
      label: resourceOptionLabel(resource),
    })),
  ];

  const unitText =
    form.unit.kind === "currency"
      ? form.unit.currency
      : form.unit.kind === "percent"
        ? "%"
        : null;

  return (
    <>
      <Field
        label={t("name")}
        {...(form.errors.name ? { error: form.errors.name } : {})}
      >
        <Input
          name="name"
          autoComplete="off"
          required
          maxLength={GOAL_LIMITS.nameLength}
          placeholder={readOnly ? undefined : t("namePlaceholder")}
          value={form.name}
          readOnly={readOnly}
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <Section title={t("sections.counts")}>
        <Field label={t("source")}>
          <Combobox
            options={sourceOptions}
            value={binding.connectionId}
            onValueChange={(id) =>
              bind(
                candidates.find((candidate) => candidate.connectionId === id),
              )
            }
            labelOf={() => metric?.connectionName ?? null}
            unavailableLabel={t("unavailable")}
            searchLabel={t("searchSources")}
            emptyLabel={t("noSource")}
            readOnly={readOnly}
          />
        </Field>
        <Field
          label={t("metric")}
          {...(metric?.description
            ? { description: firstSentence(metric.description) }
            : {})}
        >
          <Combobox
            options={metricOptions}
            value={metricIdOf({
              connectionId: binding.connectionId,
              key: binding.metricKey,
            })}
            onValueChange={(id) =>
              bind(
                ofConnection.find((candidate) => metricIdOf(candidate) === id),
              )
            }
            labelOf={() => (metric ? metricPickerLabel(metric, locale) : null)}
            unavailableLabel={t("unavailable")}
            searchLabel={t("searchMetrics")}
            emptyLabel={t("noMetric")}
            readOnly={readOnly}
          />
        </Field>
        {offersResourceChoice(resources.resources) ||
        resourcesLoadError ||
        resourceId ? (
          <Field label={resourceFieldLabel(noun)}>
            <Select
              options={resourceOptions}
              value={resourceId ?? ALL_RESOURCES}
              // While they load; after a failure it opens on its retry.
              disabled={
                !resources.resources && !resourcesLoadError && !readOnly
              }
              readOnly={readOnly}
              {...(resourcesLoadError ? { loadError: resourcesLoadError } : {})}
              onValueChange={(value) => {
                const picked =
                  resources.resources?.find((option) => option.id === value) ??
                  null;
                patch(
                  resourcePatch(
                    binding,
                    picked,
                    allResourcesName(
                      noun,
                      resources.resources?.length ?? 0,
                      locale,
                    ),
                  ),
                );
              }}
            />
          </Field>
        ) : null}
        {aggregations.length > 1 ? (
          <Field label={t("aggregation")}>
            <Select
              options={aggregations.map((option) => ({
                value: option,
                label: metric
                  ? aggregationName(option, metric, locale)
                  : option,
              }))}
              value={binding.aggregation}
              readOnly={readOnly}
              onValueChange={(value) => {
                if (value && isGoalAggregation(value))
                  form.patch({ aggregation: value });
              }}
            />
          </Field>
        ) : null}
        {perCurrency ? (
          <Field
            label={t("currency")}
            {...(form.errors.currency
              ? { error: form.errors.currency }
              : currenciesLoadError
                ? // A failed read is said by the control itself.
                  {}
                : {
                    description:
                      currencies.totals === null && !readOnly
                        ? t("currencyLoading")
                        : choice.kind === "only"
                          ? t("currencyHelpOnly", { currency: choice.currency })
                          : choice.kind === "convert"
                            ? t("currencyHelpConverted", {
                                currency: choice.currency,
                              })
                            : t("currencyHelp"),
                  })}
          >
            <Select
              options={currencyOptions}
              value={choice.kind === "workspace" ? null : choiceValue(choice)}
              placeholder={t("currencyPlaceholder")}
              required
              readOnly={readOnly}
              {...(currenciesLoadError
                ? { loadError: currenciesLoadError }
                : {})}
              onValueChange={(value) => {
                const [kind, code] = (value ?? "").split(":");
                if ((kind === "only" || kind === "convert") && code)
                  patch(currencyPatch(binding, { kind, currency: code }));
              }}
            />
          </Field>
        ) : null}
      </Section>
      {rows.length > 0 || (!readOnly && choosable.length > 0) ? (
        // One name for the filters: the section's heading (each row's
        // controls are named "Filter 1: dimension", "Filter 1: value").
        <Section title={t("sections.where")} description={t("filtersHelp")}>
          {form.errors.filters ? (
            <Banner tone="error" role="alert" title={form.errors.filters} />
          ) : null}
          <div className="flex min-w-0 flex-col gap-3">
            {/* A list, so a screen reader says how many filters there are
                and which one it is in (`role` keeps that in Safari). */}
            {rows.length > 0 ? (
              <ul role="list" className="m-0 flex min-w-0 flex-col gap-3 p-0">
                {rows.map((row, index) => (
                  <li key={row.id} ref={filterRows.rowRef(row.id)}>
                    <FilterRowFields
                      workspaceId={workspaceId}
                      binding={binding}
                      row={row}
                      number={index + 1}
                      dimensions={[row.dimension, ...free]}
                      nameOf={nameOf}
                      readOnly={readOnly}
                      onChange={(next) => setRow(row, next)}
                      onRemove={() => removeRow(row)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {readOnly ? null : (
              <div ref={filterRows.addRef}>
                <Button
                  variant="secondary"
                  size="small"
                  icon="plus"
                  disabled={addReason !== null}
                  {...(addReason ? { disabledReason: addReason } : {})}
                  onClick={() => {
                    if (total < MAX_GOAL_FILTERS) filterRows.added();
                  }}
                >
                  {t("addFilter")}
                </Button>
              </div>
            )}
          </div>
        </Section>
      ) : null}
      <Section title={t("sections.target")}>
        <Field label={t("period")}>
          <Select
            options={GOAL_PERIODS.map((period) => ({
              value: period,
              label: periodLabel(period, locale),
            }))}
            value={binding.period}
            readOnly={readOnly}
            onValueChange={(value) => {
              if (value) form.patch({ period: value as GoalBinding["period"] });
            }}
          />
        </Field>
        <Field
          label={unitText ? t("targetIn", { unit: unitText }) : t("target")}
          {...(form.errors.target
            ? { error: form.errors.target }
            : {
                description:
                  binding.aggregation === "last"
                    ? t("targetHelpLast")
                    : t("targetHelp"),
              })}
        >
          <Input
            name="target"
            inputMode="decimal"
            autoComplete="off"
            required
            value={form.targetText}
            readOnly={readOnly}
            onChange={(event) => form.setTargetText(event.target.value)}
          />
        </Field>
      </Section>
    </>
  );
}

/** A metric's description up to its first full stop: the flyout's hint. */
function firstSentence(text: string): string {
  const end = text.search(/[.!?](\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
}

/** One filter: the dimension, its value (the ten largest, or typed). */
function FilterRowFields({
  workspaceId,
  binding,
  row,
  number,
  dimensions,
  nameOf,
  readOnly,
  onChange,
  onRemove,
}: {
  workspaceId: string;
  binding: GoalBinding;
  row: FilterRow;
  number: number;
  /** This row's dimension first, then those no other row filters. */
  dimensions: readonly string[];
  nameOf: (dimension: string) => string;
  readOnly: boolean;
  onChange: (row: { dimension: string; value: string | null }) => void;
  onRemove: () => void;
}) {
  const t = useT("goals.flyout");
  const [search, setSearch] = useState("");
  const { values, list } = useDimensionValues(
    workspaceId,
    binding,
    row.dimension,
  );
  const loadError = useListLoadError({ values: list });
  const needle = search.trim().toLocaleLowerCase();
  const options: ComboboxOption[] = (values ?? [])
    .filter(
      (value) =>
        needle === "" ||
        value.label.toLocaleLowerCase().includes(needle) ||
        value.key.toLocaleLowerCase().includes(needle),
    )
    .map((value) => ({ value: value.key, label: value.label }));
  return (
    // Phones: the dimension on a line of its own, then the value and
    // its remove button; from the phone width the three side by side.
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 phone:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
      <Field
        label={t("filterDimension", { number })}
        labelHidden
        className="col-span-2 phone:col-span-1"
      >
        <Select
          options={dimensions.map((dimension) => ({
            value: dimension,
            label: nameOf(dimension),
          }))}
          value={row.dimension}
          readOnly={readOnly}
          onValueChange={(dimension) => {
            if (dimension && dimension !== row.dimension)
              onChange({ dimension, value: null });
          }}
        />
      </Field>
      <Field label={t("filterValue", { number })} labelHidden>
        <Combobox
          options={options}
          value={row.value}
          onValueChange={(value) =>
            onChange({ dimension: row.dimension, value })
          }
          search={{ value: search, onValueChange: setSearch }}
          loading={list.status === "loading"}
          loadingLabel={t("valuesLoading")}
          statusLabel={t("valuesStatus", { count: values?.length ?? 0 })}
          {...(loadError ? { loadError } : {})}
          createOption={(text) =>
            text.trim() ? { value: text.trim(), label: text.trim() } : null
          }
          createLabel={(label) => t("useValue", { value: label })}
          // A saved value not among the ten reads as itself.
          labelOf={(key) =>
            values?.find((value) => value.key === key)?.label ?? key
          }
          placeholder={t("valuePlaceholder")}
          searchLabel={t("searchValues")}
          emptyLabel={t("noValue")}
          readOnly={readOnly}
        />
      </Field>
      {readOnly ? (
        <span />
      ) : (
        <IconButton
          icon="close"
          variant="ghost"
          label={t("removeFilter", { number })}
          onClick={onRemove}
        />
      )}
    </div>
  );
}
