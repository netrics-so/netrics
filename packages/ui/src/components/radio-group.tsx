"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useId } from "react";

import { cn } from "#lib/cn";
import type { ChoiceValueProps } from "#lib/choice";
import type { NativeAttributes } from "#lib/native";
import { HELD_RADIO, ReasonLine } from "#lib/reason-line";

import { FIELD_LABEL, useFieldMessages } from "./field-message";

/*
 * Registry item (shadcn base-nova "radio-group", Base UI), folded into
 * one component and restyled: a visible group label (named group), then
 * one row per option, each a <label> at least 44 px tall so clicking the
 * text chooses it, then the description or error line (shared with Field). The
 * 20 px circle has an --ink-faint border (3:1) and fills with the accent
 * around an on-accent dot when chosen. Base UI gives the radiogroup
 * keyboard: Tab enters at the chosen option, the arrow keys move and
 * choose.
 *
 * Disabled (group or option) fades the rows; read-only keeps them fully
 * legible, the circles on the quieter read-only ground, focusable but not
 * changeable.
 *
 * An option `disabled` with `disabledReason` (README "Prop contracts"),
 * as Checkbox: the reason is its last line, after a lock glyph, and
 * describes the radio, which is `aria-disabled` and never chosen, by a
 * press, a click on it or on its label, or the focus a press gives it. The arrow keys and Tab skip it,
 * as every disabled option of a radiogroup; its reason is heard as its
 * description and read in the reading order. Only its circle dims and
 * its label turns muted.
 */

export type RadioOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Why it cannot be chosen, shown under it; only with `disabled`. */
  disabledReason?: string;
};

export type RadioGroupProps = ChoiceValueProps &
  NativeAttributes & {
    options: RadioOption[];
    /** The visible group label; it names the radiogroup. */
    label: string;
    /** One line under the options saying what the choice is for. */
    description?: string;
    /**
     * Where the description and error stand: under the options (end,
     * default), or under the label, before the options (start), for a
     * question whose reason must be read before answering it.
     */
    descriptionPlacement?: "start" | "end";
    /** What is wrong; replaces the description while set. */
    error?: string;
    /** The error's language when it is not the page's (`lang` on its text). */
    errorLang?: string;
    disabled?: boolean;
    readOnly?: boolean;
    /** For form submission (one hidden radio input per option). */
    name?: string;
    className?: string;
  };

export function RadioGroup({
  options,
  value,
  defaultValue,
  onValueChange,
  label,
  description,
  descriptionPlacement = "end",
  error,
  errorLang,
  disabled,
  readOnly,
  name,
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: RadioGroupProps) {
  const base = useId();
  const groupLabelId = `${base}group`;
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
      data-slot="radio-group-field"
      className={cn("flex min-w-0 flex-col gap-0.5", className)}
    >
      <div
        id={groupLabelId}
        className={cn(FIELD_LABEL, disabled && "opacity-45")}
      >
        {label}
      </div>
      {descriptionPlacement === "start" ? messages : null}
      <RadioGroupPrimitive
        {...native}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next, details) => {
          // An option held with a reason is never chosen, also not by a
          // click on its label (which reaches its hidden input).
          if (
            options.some(
              (option) =>
                option.value === next &&
                option.disabled &&
                option.disabledReason,
            )
          ) {
            details.cancel();
            return;
          }
          onValueChange?.(next as string);
        }}
        disabled={disabled}
        readOnly={readOnly}
        name={name}
        aria-labelledby={groupLabelId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        data-slot="radio-group"
        className="flex flex-col"
      >
        {options.map((option, index) => {
          const labelId = `${base}${index}label`;
          const descriptionId = option.description
            ? `${base}${index}description`
            : undefined;
          const reason =
            option.disabled && option.disabledReason
              ? option.disabledReason
              : undefined;
          const reasonId = reason ? `${base}${index}reason` : undefined;
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-3 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45 has-data-readonly:cursor-default",
                reason && "cursor-not-allowed",
              )}
            >
              <RadioPrimitive.Root
                value={option.value}
                {...(reason ? HELD_RADIO : { disabled: option.disabled })}
                aria-labelledby={labelId}
                aria-describedby={
                  [descriptionId, reasonId].filter(Boolean).join(" ") ||
                  undefined
                }
                data-slot="radio"
                className={cn(
                  reason && "opacity-45",
                  "flex size-5 shrink-0 items-center justify-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--ink-faint)]",
                  "transition-[background-color,box-shadow] duration-fast ease-standard",
                  "data-readonly:not-data-checked:bg-subtle",
                  "data-checked:bg-accent data-checked:shadow-none",
                  invalid &&
                    "not-data-checked:shadow-[inset_0_0_0_1.5px_var(--bad)]",
                  "outline-none focus-visible:focus-ring",
                )}
              >
                <RadioPrimitive.Indicator className="size-2 rounded-full bg-on-accent" />
              </RadioPrimitive.Root>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  id={labelId}
                  className={cn(
                    "text-sm leading-5 break-words hyphens-auto",
                    reason ? "text-ink-muted" : "text-ink",
                  )}
                >
                  {option.label}
                </span>
                {option.description ? (
                  <span
                    id={descriptionId}
                    className="text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
                  >
                    {option.description}
                  </span>
                ) : null}
                {reason ? (
                  <ReasonLine id={reasonId!} slot="radio-reason">
                    {reason}
                  </ReasonLine>
                ) : null}
              </span>
            </label>
          );
        })}
      </RadioGroupPrimitive>
      {descriptionPlacement === "end" ? messages : null}
    </div>
  );
}
