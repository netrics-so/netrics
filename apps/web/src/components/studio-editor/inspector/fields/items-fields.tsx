"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { TextLink } from "@netrics/ui/components/text-link";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import { CUSTOM_API_IMAGE_NEWEST_MAX } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import {
  imageDimensions,
  itemsBindingFor,
  itemsModels,
  timeDimensions,
} from "@/lib/studio-items";

import { useNumberText } from "../use-number-text";
import { FilterExclusions } from "./filter-exclusions";

type CatalogModel = PublishedModelCatalog["models"][number];
export type ItemsWidget = Extract<DashboardWidget, { type: "items" }>;

/*
 * A latest-items widget's fields (#810; spec "Per type", the items row;
 * web UI redesign, stage 5, Task 16). Data: its model (only those with an
 * image and a time), which dimensions give each item's image, title,
 * subtitle and time, and which shared filters apply. Style: how the items
 * show.
 */

/** "None" as a Select value (never ""). */
const NONE = ":none";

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

/** A published model as a `Combobox` field, with the list's load error. */
export function ModelField({
  label,
  value,
  candidates,
  failed,
  onRetry,
  searchLabel,
  emptyLabel,
  failedLabel,
  notLoadedLabel,
  workspaceId,
  onChange,
}: {
  label: string;
  value: string;
  candidates: readonly CatalogModel[];
  failed: boolean;
  onRetry?: () => void;
  searchLabel: string;
  emptyLabel: string;
  failedLabel: string;
  /** The trigger's words while the list failed: the error is said once. */
  notLoadedLabel: string;
  workspaceId: string;
  onChange: (model: CatalogModel) => void;
}) {
  const data = useT("data.dashboard");
  return (
    <>
      <Field
        label={label}
        {...(failed ? { description: failedLabel } : {})}
        {...(failed && onRetry
          ? {
              actions: (
                <Button size="small" variant="ghost" onClick={onRetry}>
                  {data("retry")}
                </Button>
              ),
            }
          : {})}
      >
        <Combobox
          value={value}
          options={candidates.map((model) => ({
            value: model.modelId,
            label: model.modelName,
          }))}
          searchLabel={searchLabel}
          emptyLabel={emptyLabel}
          // Not read: nothing to choose from until Try again reads them; the
          // bound model is not called missing.
          readOnly={failed && candidates.length === 0}
          unavailableLabel={failed ? notLoadedLabel : data("missingModel")}
          onValueChange={(next) => {
            const model = candidates.find((entry) => entry.modelId === next);
            if (model && next !== value) onChange(model);
          }}
        />
      </Field>
      <p className="m-0 text-[13px] leading-5 text-ink-muted">
        {data("publishedOnly")}{" "}
        <TextLink href={`/workspaces/${workspaceId}/data`}>
          {data("editModels")}
        </TextLink>
      </p>
    </>
  );
}

/** The items widget's Data tab after its Type. */
export function ItemsDataFields({
  widget,
  models,
  modelsFailed = false,
  onRetryModels,
  filters,
  dispatch,
  workspaceId,
}: {
  widget: ItemsWidget;
  models: readonly CatalogModel[];
  modelsFailed?: boolean;
  onRetryModels?: () => void;
  filters: DashboardDataFilter[];
  dispatch: (action: StudioAction) => void;
  workspaceId: string;
}) {
  const t = useT("studio.items"),
    own = useT("studio.fields.items");
  const candidates = itemsModels(models);
  const model = models.find(
    (entry) => entry.modelId === widget.binding.modelId,
  );
  const setBinding = (binding: ItemsWidget["binding"]) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch: { binding } });
  const update = (patch: Partial<ItemsWidget["binding"]>) =>
    setBinding({ ...widget.binding, ...patch });
  const strings =
    model?.dimensions.filter((dimension) => dimension.type !== "json") ?? [];
  const required = (
    key: "image" | "title" | "time",
    value: string,
    choices: ReadonlyArray<{ id: string; name: string }>,
    onChange: (value: string) => void,
  ) => (
    <Field label={t(key)}>
      <Select
        value={value}
        options={dimensionOptions(value, choices)}
        onValueChange={(next) => {
          if (next !== value) onChange(next);
        }}
      />
    </Field>
  );
  const subtitle = widget.binding.subtitleDimensionId;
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
          const binding = itemsBindingFor(next, filters);
          if (binding) setBinding(binding);
        }}
      />
      {required(
        "image",
        widget.binding.imageDimensionId,
        model ? imageDimensions(model) : [],
        (imageDimensionId) => update({ imageDimensionId }),
      )}
      {required("title", widget.binding.titleDimensionId, strings, (id) =>
        update({ titleDimensionId: id }),
      )}
      <Field label={t("subtitle")}>
        <Select
          value={subtitle ?? NONE}
          options={[
            { value: NONE, label: t("none") },
            ...dimensionOptions(subtitle, strings),
          ]}
          onValueChange={(next) => {
            const { subtitleDimensionId: _subtitle, ...rest } = widget.binding;
            setBinding(
              next === NONE ? rest : { ...rest, subtitleDimensionId: next },
            );
          }}
        />
      </Field>
      {required(
        "time",
        widget.binding.timeDimensionId,
        model ? timeDimensions(model) : [],
        (timeDimensionId) => update({ timeDimensionId }),
      )}
      <FilterExclusions
        filters={filters}
        exclusions={widget.binding.exclusions}
        onChange={(exclusions) => update({ exclusions })}
      />
    </>
  );
}

/** Whether a widget is a latest-items widget (its numbers' held texts). */
function isItems(widget: unknown): boolean {
  return (widget as { type?: string }).type === "items";
}

/** The items widget's Style tab: how the items show. */
export function ItemsStyleFields({
  widget,
  slideId,
  dispatch,
}: {
  widget: ItemsWidget;
  slideId: string | null;
  dispatch: (action: StudioAction) => void;
}) {
  const t = useT("studio.items"),
    own = useT("studio.fields.items");
  const options = (patch: Partial<ItemsWidget["options"]>) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  const countId = `items-count-${widget.id}`;
  const secondsId = `items-seconds-${widget.id}`;
  const count = useNumberText({
    key: `field:${widget.id}:itemsCount`,
    value: widget.options.count,
    at: {
      widgetId: widget.id,
      slideId,
      tab: "style",
      fieldId: countId,
      label: t("count"),
      live: isItems,
    },
  });
  const seconds = useNumberText({
    key: `field:${widget.id}:itemsSeconds`,
    value: widget.options.rotateSeconds,
    at: {
      widgetId: widget.id,
      slideId,
      tab: "style",
      fieldId: secondsId,
      label: t("rotateSeconds"),
      // Only one at a time has seconds per item.
      live: (shown) =>
        isItems(shown) && (shown as ItemsWidget).options.layout === "rotate",
    },
  });
  const labels = { increment: own("increase"), decrement: own("decrease") };
  return (
    <>
      <SegmentedControl
        label={t("layout")}
        value={widget.options.layout}
        options={[
          { value: "grid", label: t("grid") },
          { value: "rotate", label: t("rotate") },
        ]}
        onValueChange={(layout) =>
          options({ layout: layout as ItemsWidget["options"]["layout"] })
        }
      />
      <Field
        label={t("count")}
        description={own("countRange", { max: CUSTOM_API_IMAGE_NEWEST_MAX })}
      >
        <NumberField
          id={countId}
          value={widget.options.count}
          min={1}
          max={CUSTOM_API_IMAGE_NEWEST_MAX}
          step={1}
          text={count.text}
          onTextChange={count.onTextChange}
          onValueChange={(next) => {
            if (next !== null && next !== widget.options.count)
              options({ count: next });
          }}
          labels={labels}
        />
      </Field>
      {widget.options.layout === "rotate" ? (
        <Field label={t("rotateSeconds")} description={own("secondsRange")}>
          <NumberField
            id={secondsId}
            value={widget.options.rotateSeconds}
            min={3}
            max={60}
            step={1}
            unit={own("seconds")}
            text={seconds.text}
            onTextChange={seconds.onTextChange}
            onValueChange={(next) => {
              if (next !== null && next !== widget.options.rotateSeconds)
                options({ rotateSeconds: next });
            }}
            labels={labels}
          />
        </Field>
      ) : null}
      <SegmentedControl
        label={t("imageFit")}
        value={widget.options.imageFit}
        options={[
          { value: "contain", label: t("contain") },
          { value: "cover", label: t("cover") },
        ]}
        onValueChange={(imageFit) =>
          options({ imageFit: imageFit as ItemsWidget["options"]["imageFit"] })
        }
      />
      <Switch
        label={t("showTime")}
        checked={widget.options.showTime}
        onCheckedChange={(showTime) => options({ showTime })}
      />
    </>
  );
}
