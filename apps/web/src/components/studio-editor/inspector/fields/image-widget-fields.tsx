"use client";

import type { DashboardWidget } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";

import { ImageLibrary, ImagePicker } from "../../image-picker";
import { AlignField } from "./field-parts";
import type { WidgetPanelProps } from "./widget-fields-props";

// An image widget's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

export function ImageWidgetStyleFields({
  widget,
  images,
  imagesInUse,
  onUploadImage,
  onDeleteImage,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "image" }>;
}) {
  const t = useT("studio.widgetPanel");
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "image":
      return (
        <fieldset>
          <legend>{t("image")}</legend>
          <ImagePicker
            id="widget-image"
            target={widget.id}
            label={t("image")}
            images={images}
            value={widget.imageId}
            onChange={(imageId) => {
              if (imageId) update({ imageId });
            }}
            onUpload={onUploadImage}
          />
          <div className="field">
            <label htmlFor="widget-fit">{t("fit")}</label>
            <select
              id="widget-fit"
              value={widget.options.fit}
              onChange={(event) =>
                options({
                  fit: event.target.value as typeof widget.options.fit,
                })
              }
            >
              <option value="contain">{t("fitContain")}</option>
              <option value="cover">{t("fitCover")}</option>
            </select>
          </div>
          <AlignField
            id="widget-align"
            value={widget.options.align}
            onChange={(align) => options({ align })}
          />
          {onDeleteImage ? (
            <ImageLibrary
              images={images}
              inUse={imagesInUse ?? new Set([widget.imageId])}
              onDelete={onDeleteImage}
            />
          ) : null}
        </fieldset>
      );
  }
}
