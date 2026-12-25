"use client";

import type { DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS, parseTextWidget } from "@netrics/domain";

import { Spans } from "@/components/studio/text-widget";
import { useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";

import { AlignField } from "./field-parts";
import type { WidgetPanelProps } from "./widget-fields-props";

// A text widget's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

export function TextStyleFields({
  widget,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "text" }>;
}) {
  const t = useT("studio.widgetPanel");
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "text":
      return (
        <fieldset>
          <legend>{t("text")}</legend>
          <div className="field">
            <label htmlFor="widget-text">{t("text")}</label>
            <textarea
              id="widget-text"
              rows={6}
              value={widget.text}
              maxLength={STUDIO_LIMITS.textLength}
              aria-describedby="widget-text-help widget-text-count"
              onChange={(event) => update({ text: event.target.value })}
            />
            <p id="widget-text-help" className="help">
              {t("textHelp")}
            </p>
            <p
              id="widget-text-count"
              className={
                widget.text.length >= STUDIO_LIMITS.textLength
                  ? "help contrast-warn"
                  : "help"
              }
            >
              {t("characters", {
                count: widget.text.length,
                max: STUDIO_LIMITS.textLength,
              })}
            </p>
          </div>
          <TextPreview text={widget.text} />
          <div className="field">
            <label htmlFor="widget-size">{t("size")}</label>
            <select
              id="widget-size"
              value={widget.options.size}
              onChange={(event) =>
                options({
                  size: event.target.value as typeof widget.options.size,
                })
              }
            >
              <option value="body">{t("sizes.body")}</option>
              <option value="heading">{t("sizes.heading")}</option>
              <option value="display">{t("sizes.display")}</option>
            </select>
            <p className="help">{t("sizeHelp")}</p>
          </div>
          <AlignField
            id="widget-align"
            value={widget.options.align}
            onChange={(align) => options({ align })}
          />
        </fieldset>
      );
  }
}

/** The text as markdown-lite renders it, without the TV's sizes. */
export function TextPreview({ text }: { text: string }) {
  const t = useT("studio.widgetPanel");
  const blocks = parseTextWidget(text);
  return (
    <div className="text-preview" aria-label={t("preview")}>
      {blocks.map((block, index) =>
        block.kind === "heading" ? (
          block.level === 1 ? (
            <h3 key={index}>
              <Spans spans={block.spans} />
            </h3>
          ) : (
            <h4 key={index}>
              <Spans spans={block.spans} />
            </h4>
          )
        ) : (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                <Spans spans={line} />
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  );
}
