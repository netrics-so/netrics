"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useId, useState } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { ReasonLine } from "#lib/reason-line";

/*
 * Registry item (shadcn base-nova "switch", Base UI), rebuilt as the
 * mockup's switch row: label and description on the left, the 40 × 24
 * switch on the right, on the app background. The row is a <label>, so a
 * click anywhere on it toggles, and it is at least 44 px tall (touch
 * target). The switch is named by the label text and described by the
 * description (aria-labelledby / aria-describedby, not only the enclosing
 * label, so every browser and reader gets both). A caller's `aria-label`
 * names it instead (keep the visible label inside it: "Sync" shown, "Sync
 * Orders" as the name of one switch among many); a caller's
 * `aria-labelledby` is read after the label.
 *
 * Off: the track in --ink-faint (3:1 against the row) with a surface
 * thumb; on: the accent with an on-accent thumb. The thumb slides with
 * the motion tokens. Disabled fades the row; read-only keeps it fully
 * legible on the read-only ground with a hairline (as a read-only
 * Input), focusable but not changeable.
 *
 * In a form, a hidden checkbox input named `name` submits "on" while on
 * and nothing while off (native checkbox behaviour).
 *
 * `disabled` with `disabledReason` (README "Prop contracts"), as on
 * Checkbox: the reason is the row's last line, after a lock glyph, and
 * describes the switch, which stays in the tab order with `aria-disabled`
 * and keeps its state (a click, Space or a tap on its text changes
 * nothing; nothing is submitted for it). Only the switch dims and the
 * label turns muted, so the text stays at 4.5:1. A reason without
 * `disabled` is ignored.
 */

/** Controlled (checked + handler) or uncontrolled (defaultChecked). */
export type CheckedProps =
  | {
      checked: boolean;
      onCheckedChange: (checked: boolean) => void;
      defaultChecked?: never;
    }
  | {
      /** Initially on (uncontrolled, e.g. in a server form). */
      defaultChecked?: boolean;
      checked?: never;
      onCheckedChange?: (checked: boolean) => void;
    };

export type SwitchProps = CheckedProps & {
  label: string;
  description?: string;
  disabled?: boolean;
  /** Why it cannot be changed, shown under it; only with `disabled`. */
  disabledReason?: string;
  readOnly?: boolean;
  /** For form submission. */
  name?: string;
  id?: string;
  className?: string;
} & NativeAttributes;

export function Switch({
  checked,
  defaultChecked,
  onCheckedChange,
  label,
  description,
  disabled,
  disabledReason,
  readOnly,
  name,
  id,
  className,
  "aria-describedby": ownDescribedBy,
  "aria-labelledby": ownLabelledBy,
  "aria-label": ownLabel,
  ...rest
}: SwitchProps) {
  const base = useId();
  const labelId = `${base}label`;
  const descriptionId = description ? `${base}description` : undefined;
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const reasonId = reason ? `${base}reason` : undefined;
  // With a reason the switch is held at its state: the caller's, or the
  // first one of an uncontrolled switch.
  const [held] = useState(() => Boolean(checked ?? defaultChecked));
  return (
    <label
      data-slot="switch-field"
      data-disabled={reason ? "" : undefined}
      className={cn(
        "flex min-h-11 min-w-0 cursor-pointer items-center gap-3.5 rounded-control bg-background px-3.5 py-3",
        reason
          ? "cursor-not-allowed"
          : "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45",
        "has-data-readonly:cursor-default has-data-readonly:bg-subtle has-data-readonly:shadow-[inset_0_0_0_1px_var(--line)]",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={labelId}
          className={cn(
            "text-sm leading-5 font-[560] break-words hyphens-auto",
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
          <ReasonLine id={reasonId!} slot="switch-reason">
            {reason}
          </ReasonLine>
        ) : null}
      </span>
      <SwitchPrimitive.Root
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
              checked,
              defaultChecked,
              onCheckedChange: (next: boolean) => onCheckedChange?.(next),
              disabled,
              readOnly,
            })}
        {...(ownLabel
          ? { "aria-label": ownLabel }
          : {
              "aria-labelledby": [labelId, ownLabelledBy]
                .filter(Boolean)
                .join(" "),
            })}
        aria-describedby={
          [ownDescribedBy, descriptionId, reasonId].filter(Boolean).join(" ") ||
          undefined
        }
        data-slot="switch"
        className={cn(
          reason && "opacity-45",
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-ink-faint p-[3px]",
          "transition-colors duration-fast ease-standard data-checked:bg-accent",
          "outline-none focus-visible:focus-ring",
        )}
      >
        <SwitchPrimitive.Thumb
          data-slot="switch-thumb"
          className={cn(
            "block size-[18px] rounded-full bg-surface shadow-raised",
            "transition-[translate,background-color] duration-base ease-standard data-checked:translate-x-4 data-checked:bg-on-accent",
          )}
        />
      </SwitchPrimitive.Root>
    </label>
  );
}
