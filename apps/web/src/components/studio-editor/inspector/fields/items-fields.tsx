"use client";

import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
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
import { dataHref } from "@/lib/build-links";
import {
  typedStep,
  type EditStep,
  type StudioAction,
} from "@/lib/studio-document";
import {
  imageDimensions,
  itemsBindingFor,
  itemsModels,
  timeDimensions,
} from "@/lib/studio-items";

import type { FamilyContext } from "../families/types";
import { heldNumber, useHeld } from "../../session/use-held";
import { useListLoadError, type ListState } from "../../shared/use-option-list";
import { FilterExclusions } from "./filter-exclusions";
import { dimensionOptions } from "./table/dimension-options";

type CatalogModel = PublishedModelCatalog["models"][number];
export type ItemsWidget = Extract<DashboardWidget, { type: "items" }>;

/*
 * A latest-items widget's fields (#810; spec "Per type", the items row).
 * Data: its model (only those with an
 * image and a time), which dimensions give each item's image, title,
 * subtitle and time, and which shared filters apply. Style: how the items
 * show.
 */

/** "None" as a Select value (never ""). */
const NONE = ":none";

/**
 * A published model as a `Combobox` field; a list that failed is said by
 * the picker (`loadError`, with "Try again: published models").
 */
export function ModelField({
  label,
  value,
  candidates,
  modelList,
  searchLabel,
  emptyLabel,
  workspaceId,
  onChange,
}: {
  label: string;
  value: string;
  candidates: readonly CatalogModel[];
  /** How the published models' read stands, and its retry. */
  modelList?: ListState | undefined;
  searchLabel: string;
  emptyLabel: string;
  workspaceId: string;
  onChange: (model: CatalogModel) => void;
}) {
  const data = useT("data.dashboard");
  const lists = useT("studio.lists");
  const loadError = useListLoadError(modelList ? { models: modelList } : {});
  return (
    <>
      <Field label={label}>
        <Combobox
          value={value}
          options={candidates.map((model) => ({
            value: model.modelId,
            label: model.modelName,
          }))}
          searchLabel={searchLabel}
          emptyLabel={emptyLabel}
          // Not read: the bound model is not called missing.
          unavailableLabel={
            loadError ? lists("notLoaded") : data("missingModel")
          }
          {...(loadError ? { loadError } : {})}
          onValueChange={(next) => {
            const model = candidates.find((entry) => entry.modelId === next);
            if (model && next !== value) onChange(model);
          }}
        />
      </Field>
      <InlineMessage tone="muted">
        {data("publishedOnly")}{" "}
        <TextLink href={dataHref(workspaceId)}>{data("editModels")}</TextLink>
      </InlineMessage>
    </>
  );
}

/** The items widget's Data tab after its Type. */
export function ItemsDataFields({
  widget,
  models,
  modelList,
  filters,
  dispatch,
  workspaceId,
}: {
  widget: ItemsWidget;
  models: readonly CatalogModel[];
  /** How the published models' read stands, and its retry. */
  modelList?: ListState | undefined;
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
  const setBinding = (binding: ItemsWidget["binding"], step?: EditStep) =>
    dispatch({
      type: "updateWidget",
      widgetId: widget.id,
      patch: { binding },
      ...(step ? { step } : {}),
    });
  const update = (patch: Partial<ItemsWidget["binding"]>, step?: EditStep) =>
    setBinding({ ...widget.binding, ...patch }, step);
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
      <InlineMessage tone="muted">{t("help")}</InlineMessage>
      <ModelField
        label={t("model")}
        value={widget.binding.modelId}
        candidates={candidates}
        modelList={modelList}
        searchLabel={own("modelSearch")}
        emptyLabel={own("modelEmpty")}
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
        onChange={(exclusions, step) => update({ exclusions }, step)}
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
  updateOptions: options,
}: Pick<FamilyContext<"items">, "widget" | "updateOptions"> & {
  slideId: string | null;
}) {
  const t = useT("studio.items"),
    own = useT("studio.fields.items");
  const countId = `items-count-${widget.id}`;
  const secondsId = `items-seconds-${widget.id}`;
  const count = useHeld({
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
    parse: heldNumber(),
  });
  const seconds = useHeld({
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
    parse: heldNumber(),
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
          onValueChange={(next, how) => {
            if (next !== null && next !== widget.options.count)
              options({ count: next }, typedStep(how));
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
            onValueChange={(next, how) => {
              if (next !== null && next !== widget.options.rotateSeconds)
                options({ rotateSeconds: next }, typedStep(how));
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
