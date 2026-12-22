"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { useId, useState, type MouseEvent, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { FIELD_ERROR, FieldErrorText } from "./field-message";
import { Icon } from "./icon";
import type { CheckedProps } from "./switch";

/*
 * Registry item (shadcn base-nova "checkbox", Base UI), restyled: a 20 px
 * box with the small radius, its border in --ink-faint (3:1), filled with
 * the accent and an on-accent tick when checked. The row is a <label>
 * at least 44 px tall, so clicking the label's text or its description
 * toggles (not the error line, which only says what is wrong); the box is named by
 * the label and described by the optional description. Disabled fades
 * the row; read-only keeps it fully legible and its border at 3:1 (an
 * unticked box on a muted fill, a ticked one in the muted ink instead of
 * the accent), focusable but not changeable (aria-readonly).
 *
 * In a form, a hidden checkbox input named `name` submits "on" while
 * ticked and nothing while unticked (native checkbox behaviour).
 *
 * `disabled` with `disabledReason` (README "Prop contracts"): a row that
 * cannot be ticked says why. The reason is the row's last line, after a
 * lock glyph so it does not read as one more fact, and describes the
 * box. The box stays in the tab order with `aria-disabled` (Base UI's
 * own disabled would take it out, its read-only would be announced as
 * "read only") and a change is dropped here: it keeps its state, by
 * click, Space or a tap on its text, and nothing is submitted for it.
 * Only the box dims and the label turns muted: the box is not natively
 * disabled, so its text must stay at 4.5:1. Without a reason a disabled
 * box leaves the tab order; a reason without `disabled` is ignored.
 *
 * `error` says what is wrong and how to fix it (a box that must be
 * ticked to go on: "Tick the box to create your account."): the row's
 * last line in Field's error look, inside the label like the reason, and
 * it describes the box, which is marked `aria-invalid`. `required` marks
 * the box as one that must be ticked (`aria-required`, and the hidden
 * input's own `required`); a form with `noValidate` checks it itself.
 * `label` may hold links (the names of the terms that a box accepts): a
 * click on a link follows it and does not tick the box, and the box's
 * name is the label's whole text.
 *
 * `badges` are status chips at the row's end (a screen's "Online"): part
 * of the label, so a tap on them ticks the row as its text does, read
 * after the description (`aria-describedby`), never focusable. Not for
 * controls: a row's own actions do not belong in a label.
 */

/**
 * A click on the error line reads it, it does not tick the box (no
 * consent by accident): the label's activation is cancelled there. It
 * stays linked to the box through aria-describedby. The description is
 * part of the row's target, as its text and badges are.
 */
function notTheBox(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

export type CheckboxProps = CheckedProps & {
  /** The row's text; it names the box. Inline links are allowed. */
  label: ReactNode;
  description?: string;
  /** What is wrong and how to fix it, the row's last line (aria-invalid). */
  error?: string;
  /** Must be ticked (aria-required); a form with noValidate checks it. */
  required?: boolean;
  /** StatusChips at the row's end, read with the description; not interactive. */
  badges?: ReactNode;
  disabled?: boolean;
  /** Why it cannot be ticked, shown under it; only with `disabled`. */
  disabledReason?: string;
  readOnly?: boolean;
  name?: string;
  id?: string;
  className?: string;
} & NativeAttributes;

export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  label,
  description,
  error,
  required,
  badges,
  disabled,
  disabledReason,
  readOnly,
  name,
  id,
  className,
  "aria-describedby": ownDescribedBy,
  ...rest
}: CheckboxProps) {
  const base = useId();
  const labelId = `${base}label`;
  const descriptionId = description ? `${base}description` : undefined;
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const reasonId = reason ? `${base}reason` : undefined;
  const badgesId = badges ? `${base}badges` : undefined;
  const errorId = error ? `${base}error` : undefined;
  // With a reason the box is held at its state: the caller's, or the
  // first one of an uncontrolled box.
  const [held] = useState(() => Boolean(checked ?? defaultChecked));
  return (
    <label
      data-slot="checkbox-field"
      data-disabled={reason ? "" : undefined}
      className={cn(
        "flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-3",
        reason
          ? "cursor-not-allowed"
          : "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45 has-data-readonly:cursor-default",
        className,
      )}
    >
      <CheckboxPrimitive.Root
        {...rest}
        id={id}
        // With a reason: focusable, unchangeable and never submitted;
        // disabled for assistive technology only.
        {...(reason
          ? {
              "aria-disabled": true,
              checked: checked ?? held,
              onCheckedChange: () => {},
            }
          : {
              name,
              disabled,
              readOnly,
              required,
              checked,
              defaultChecked,
              onCheckedChange: (next: boolean) => onCheckedChange?.(next),
            })}
        aria-labelledby={labelId}
        aria-invalid={errorId ? true : rest["aria-invalid"]}
        aria-describedby={
          [ownDescribedBy, descriptionId, reasonId, errorId, badgesId]
            .filter(Boolean)
            .join(" ") || undefined
        }
        data-slot="checkbox"
        className={cn(
          reason && "opacity-45",
          "flex size-5 shrink-0 items-center justify-center rounded-small bg-surface text-on-accent shadow-[inset_0_0_0_1.5px_var(--ink-faint)]",
          "transition-[background-color,box-shadow] duration-fast ease-standard",
          // Read-only: a muted fill, so it does not read as one to tick; the
          // border keeps --ink-faint (3:1 on the surfaces, tokens.test.ts).
          // Ticked, the muted ink instead of the accent.
          "data-readonly:not-data-checked:bg-fill",
          "data-checked:bg-accent data-checked:shadow-none",
          "data-readonly:data-checked:bg-ink-muted",
          "outline-none focus-visible:focus-ring",
        )}
      >
        <CheckboxPrimitive.Indicator className="flex">
          <Icon name="check" size={14} strokeWidth={2.5} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={labelId}
          className={cn(
            // A link's words are never split (a term's name).
            "text-sm leading-5 break-words hyphens-auto [&_a]:hyphens-manual",
            reason ? "text-ink-muted" : "text-ink",
          )}
        >
          {label}
        </span>
        {description ? (
          <span
            id={descriptionId}
            className="text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
          >
            {description}
          </span>
        ) : null}
        {reason ? (
          <span
            id={reasonId}
            data-slot="checkbox-reason"
            className="mt-0.5 flex items-start gap-1.5 text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
          >
            <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0">{reason}</span>
          </span>
        ) : null}
        {error ? (
          <span
            id={errorId}
            data-slot="checkbox-error"
            onClick={notTheBox}
            className={cn(FIELD_ERROR, "mt-1 cursor-default")}
          >
            <FieldErrorText error={error} />
          </span>
        ) : null}
      </span>
      {badges ? (
        <span
          id={badgesId}
          data-slot="checkbox-badges"
          className="flex max-w-[45%] shrink-0 flex-wrap justify-end gap-1 [--truncate-wrap:normal]"
        >
          {badges}
        </span>
      ) : null}
    </label>
  );
}
