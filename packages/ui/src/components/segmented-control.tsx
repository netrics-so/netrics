"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useId } from "react";

import { cn } from "#lib/cn";
import type { ChoiceValueProps } from "#lib/choice";
import type { NativeAttributes } from "#lib/native";

import { FIELD_LABEL, useFieldMessages } from "./field-message";
import { Icon, type IconName } from "./icon";
import { Tooltip } from "./tooltip";

/*
 * Hand-built on Base UI's RadioGroup (the registry has no segmented
 * control; its toggle-group is a set of toggle buttons, not one choice):
 * the mockup's .seg, a fill track with the chosen segment raised on the
 * surface. It is a radiogroup named by its visible label; Tab enters at
 * the chosen segment and the arrow keys move and choose (Base UI's roving
 * focus).
 *
 * Width: the segments share the width equally (a grid of equal columns,
 * each as wide as the widest label needs), and the track never grows past
 * its container. When the labels do not fit, every segment narrows by the
 * same amount and its label is cut with an ellipsis on one line, never
 * broken inside a word, like Button; the full label stays in the DOM (the
 * radio's accessible name) and in the title. Each segment is a 44 px
 * touch target on a phone (the track around it 50 px); from the phone
 * breakpoint up a segment is 34 px and the track 40 px.
 *
 * Read-only: the choice stays fully legible on a quieter track with a
 * hairline (as a read-only Input), focusable, but cannot be changed.
 *
 * In forced colours (Windows high contrast) the chosen segment is the
 * system's Highlight with HighlightText, as a pressed filter tile.
 *
 * `width="full"`: below the phone breakpoint the control takes its
 * container's whole width and the segments share it equally (a page's
 * view switch on a phone, #1303); from the breakpoint up it keeps its own
 * width, as "auto".
 *
 * A segment may carry an `icon` before its label. With `labelHidden` it
 * shows the icon alone (an alignment, a chart view): the label is still
 * its name (`aria-label`) and shows as a Tooltip on hover and keyboard
 * focus, never as a native title.
 */

export type SegmentedOption = {
  value: string;
  label: string;
  disabled?: boolean;
  /** A glyph before the label. */
  icon?: IconName;
  /**
   * With `icon`: the icon alone is shown; the label names the segment and
   * is its tooltip.
   */
  labelHidden?: boolean;
  /**
   * The segment's accessible name when the visible label is a short form
   * of it (a rating's "3" for "3 stars and up"); the label stays shown.
   */
  name?: string;
};

export type SegmentedControlProps = ChoiceValueProps &
  NativeAttributes & {
    options: SegmentedOption[];
    /** The visible label above the control; it names the radiogroup. */
    label: string;
    /**
     * The label names the radiogroup but is not shown: for a toggle that
     * sits on one row with the title it switches (an editor's "Edit as"
     * beside its section title), where a label above would float.
     */
    labelHidden?: boolean;
    /** One line under the control saying what the choice is for. */
    description?: string;
    /** What is wrong; replaces the description while set. */
    error?: string;
    /** The error's language when it is not the page's (`lang` on its text). */
    errorLang?: string;
    disabled?: boolean;
    readOnly?: boolean;
    /** For form submission (one hidden radio input per option). */
    name?: string;
    /**
     * "auto" (default): as wide as its segments need. "full": the whole
     * width below the phone breakpoint, segments sharing it (#1303).
     */
    width?: "auto" | "full";
    className?: string;
  };

export function SegmentedControl({
  options,
  value,
  defaultValue,
  onValueChange,
  label,
  labelHidden = false,
  description,
  error,
  errorLang,
  disabled,
  readOnly,
  name,
  width = "auto",
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: SegmentedControlProps) {
  const base = useId();
  const labelId = `${base}label`;
  const { describedBy, invalid, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(error ? { error } : {}),
      ...(errorLang ? { errorLang } : {}),
    },
    ownDescribedBy,
  );
  return (
    <div
      data-slot="segmented-field"
      className={cn(
        "flex min-w-0 flex-col items-start gap-1.5",
        width === "full" && "max-phone:items-stretch max-phone:self-stretch",
        className,
      )}
    >
      <div
        id={labelId}
        className={cn(
          FIELD_LABEL,
          disabled && "opacity-45",
          labelHidden && "sr-only",
        )}
      >
        {label}
      </div>
      <RadioGroupPrimitive
        {...native}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => onValueChange?.(next as string)}
        disabled={disabled}
        readOnly={readOnly}
        name={name}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        data-slot="segmented-control"
        className={cn(
          "inline-grid max-w-full auto-cols-[minmax(0,1fr)] grid-flow-col gap-0.5 rounded-control bg-fill p-[3px]",
          width === "full" && "max-phone:grid max-phone:w-full",
          "data-disabled:opacity-45",
          "data-readonly:bg-subtle data-readonly:shadow-[inset_0_0_0_1px_var(--line)]",
          invalid && "shadow-[inset_0_0_0_1.5px_var(--bad)]",
        )}
      >
        {options.map((option) => {
          // The icon alone, named by the label and its tooltip.
          const iconOnly = Boolean(option.icon && option.labelHidden);
          const segment = (
            <RadioPrimitive.Root
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              {...(iconOnly
                ? { "aria-label": option.label }
                : option.name
                  ? { "aria-label": option.name, title: option.name }
                  : { title: option.label })}
              data-slot="segment"
              className={cn(
                // A finger's 44 px on phones (as every Button and the menu
                // rows), also as wide for a short label or an icon; 34 px
                // high from the phone breakpoint up.
                "flex min-h-[34px] min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-small px-2.5 py-1 text-sm leading-[18px] font-[540] whitespace-nowrap text-ink-muted select-none max-phone:min-h-11 max-phone:min-w-11 phone:px-3.5",
                iconOnly && "min-w-[34px] px-2 phone:px-2.5",
                "transition-[background-color,color,box-shadow] duration-fast ease-standard hover:text-ink",
                "data-checked:bg-surface data-checked:text-ink data-checked:shadow-raised",
                // Forced colours drop the raised surface and its shadow: the
                // chosen segment is the system's selected item, its focus
                // ring the system's text colour.
                "forced-colors:data-checked:[forced-color-adjust:none] forced-colors:data-checked:bg-system-selected forced-colors:data-checked:text-system-on-selected forced-colors:data-checked:focus-visible:outline-system-outline",
                // A single disabled option fades itself; a disabled group fades as a whole.
                "data-disabled:cursor-not-allowed data-disabled:hover:text-ink-muted in-[[data-slot=segmented-control]:not([data-disabled])]:data-disabled:opacity-45",
                "data-readonly:cursor-default data-readonly:hover:text-ink-muted data-readonly:data-checked:hover:text-ink",
                "outline-none focus-visible:focus-ring focus-visible:outline-offset-0",
              )}
            >
              {option.icon ? (
                <Icon name={option.icon} size={16} className="shrink-0" />
              ) : null}
              {iconOnly ? null : (
                <span className="min-w-0 truncate">{option.label}</span>
              )}
            </RadioPrimitive.Root>
          );
          return iconOnly ? (
            <Tooltip key={option.value} content={option.label}>
              {segment}
            </Tooltip>
          ) : (
            segment
          );
        })}
      </RadioGroupPrimitive>
      {messages}
    </div>
  );
}
