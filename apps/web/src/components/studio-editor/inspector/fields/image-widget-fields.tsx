"use client";

import { SegmentedControl } from "@netrics/ui/components/segmented-control";

import type { DashboardWidget } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";

import { ImageField } from "../image-field";
import { AlignControl } from "./text-fields";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * An image widget's fields (spec "Per type"; web UI redesign, stage 5,
 * Task 17). Content: the Image (`ImageField`: Change opens Choose image,
 * with the upload, the app icons and the library and its deletes). An
 * image widget always has one, so there is no Remove: an image gone from
 * the library is replaced through Change. Style: Fit and Align.
 */

type ImageWidget = Extract<DashboardWidget, { type: "image" }>;

export function ImageWidgetDataFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: ImageWidget }) {
  const t = useT("studio.fields.image");
  return (
    <ImageField
      label={t("image")}
      value={widget.imageId}
      required
      onChange={(imageId) => {
        if (imageId && imageId !== widget.imageId)
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: { imageId },
          });
      }}
    />
  );
}

/** An image's Style: Fit and Align. */
export function ImageWidgetStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: ImageWidget }) {
  const t = useT("studio.fields.image");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  return (
    <>
      <SegmentedControl
        label={t("fit")}
        description={t("fitHelp")}
        options={[
          { value: "contain", label: t("fitContain") },
          { value: "cover", label: t("fitCover") },
        ]}
        value={widget.options.fit}
        onValueChange={(next) => {
          const fit = next === "cover" ? "cover" : "contain";
          if (fit !== widget.options.fit) options({ fit });
        }}
      />
      <AlignControl
        value={widget.options.align}
        onChange={(align) => options({ align })}
      />
    </>
  );
}
