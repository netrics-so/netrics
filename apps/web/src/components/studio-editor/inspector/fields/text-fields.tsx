"use client";

import { Field } from "@netrics/ui/components/field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Textarea } from "@netrics/ui/components/textarea";

import { useState } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS, parseTextWidget } from "@netrics/domain";

import { Spans } from "@/components/studio/text-widget";
import { useT } from "@/lib/i18n/client";

import { useStudioModelContext } from "../../context/studio-model";
import { useHeldText } from "../use-held-text";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * A text widget's fields (spec "Per type"; web UI redesign, stage 5, Task
 * 17). Content: the Text (`Textarea`, at most 500 characters, the count
 * as its description) and under it the preview as markdown-lite renders
 * it. A text past the limit is not cut: it is held as unfinished (the
 * field says so, Save refuses and its issue leads here) until it is short
 * enough, and the draft keeps the last text that fitted. Style: Size and
 * Align (`SegmentedControl`s, the alignment as icons).
 */

type TextWidget = Extract<DashboardWidget, { type: "text" }>;

/** The Text field's id: a held text's issue leads to it. */
export function textFieldId(widgetId: string): string {
  return `widget-text-${widgetId}`;
}

export function TextDataFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: TextWidget }) {
  const t = useT("studio.fields.text");
  const { slide } = useStudioModelContext();
  const id = textFieldId(widget.id);
  const max = STUDIO_LIMITS.textLength;
  const text = useHeldText({
    key: `field:${widget.id}:text`,
    value: widget.text,
    at: {
      widgetId: widget.id,
      slideId: slide?.id ?? null,
      tab: "data",
      fieldId: id,
      label: t("text"),
      live: (shown) => (shown as { type?: string }).type === "text",
    },
  });
  const count = text.text.length;
  const over = count > max;
  // One polite line when the limit is crossed back (crossing it, the
  // field's error line appears, itself polite); never on every key.
  const [announced, setAnnounced] = useState("");
  const [wasOver, setWasOver] = useState(over);
  if (over !== wasOver) {
    setWasOver(over);
    setAnnounced(over ? "" : t("withinLimit", { max }));
  }
  return (
    <>
      <Field
        label={t("text")}
        // A stable text: the live error line is not re-read as one types.
        {...(over ? { error: t("tooLong", { max }) } : {})}
      >
        <Textarea
          id={id}
          rows={6}
          value={text.text}
          // The count and the syntax help, read with the field, not live.
          aria-describedby={`${id}-count ${id}-help`}
          onChange={(event) => {
            const next = event.target.value;
            if (next.length > max) {
              text.hold(next);
              return;
            }
            text.release();
            if (next !== widget.text)
              dispatch({
                type: "updateWidget",
                widgetId: widget.id,
                patch: { text: next },
              });
          }}
        />
      </Field>
      <p
        id={`${id}-count`}
        className="-mt-2 text-[13px] text-ink-muted tabular-nums"
      >
        {t("characters", { count, max })}
      </p>
      <p role="status" className="sr-only">
        {announced}
      </p>
      <TextPreview text={widget.text} helpId={`${id}-help`} />
    </>
  );
}

/**
 * The text as markdown-lite renders it, without the TV's sizes: headings,
 * paragraphs, bold and italic; links and HTML show as typed. Then what the
 * marks do.
 */
export function TextPreview({
  text,
  helpId,
}: {
  text: string;
  /** The help line's id, for the field it describes. */
  helpId?: string;
}) {
  const t = useT("studio.fields.text");
  const blocks = parseTextWidget(text);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div
        role="group"
        aria-label={t("preview")}
        className="flex min-w-0 flex-col gap-2 rounded-control bg-subtle p-3 text-sm break-words text-ink"
      >
        {blocks.map((block, index) =>
          block.kind === "heading" ? (
            <p
              key={index}
              className={
                block.level === 1
                  ? "text-lg leading-6 font-[650]"
                  : "text-base leading-5 font-[650]"
              }
            >
              <Spans spans={block.spans} />
            </p>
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
      <p id={helpId} className="text-[13px] text-ink-muted">
        {t("textHelp")}
      </p>
    </div>
  );
}

export const ALIGNMENTS = ["start", "center", "end"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** Align (left, centre, right) as icons: the text's and an image's. */
export function AlignControl({
  value,
  onChange,
}: {
  value: Alignment;
  onChange: (value: Alignment) => void;
}) {
  const t = useT("studio.fields.text");
  return (
    <SegmentedControl
      label={t("align")}
      options={ALIGNMENTS.map((key) => ({
        value: key,
        label: t(`alignments.${key}`),
        icon: `align-${key}` as const,
        labelHidden: true,
      }))}
      value={value}
      onValueChange={(next) => {
        const found = ALIGNMENTS.find((key) => key === next);
        if (found) onChange(found);
      }}
    />
  );
}

const SIZES = ["body", "heading", "display"] as const;

/** A text's Style: Size and Align. */
export function TextStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: TextWidget }) {
  const t = useT("studio.fields.text");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  return (
    <>
      <SegmentedControl
        label={t("size")}
        description={t("sizeHelp")}
        options={SIZES.map((size) => ({
          value: size,
          label: t(`sizes.${size}`),
        }))}
        value={widget.options.size}
        onValueChange={(next) => {
          const size = SIZES.find((entry) => entry === next);
          if (size) options({ size });
        }}
      />
      <AlignControl
        value={widget.options.align}
        onChange={(align) => options({ align })}
      />
    </>
  );
}
