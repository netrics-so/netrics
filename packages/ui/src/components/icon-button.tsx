"use client";

import { useId, type ComponentProps } from "react";

import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";
import {
  phoneTargetAttribute,
  TAP_AREA,
  type PhoneTarget,
} from "#lib/phone-target";

import { Icon, type IconName } from "./icon";
import { Kbd } from "./kbd";

export type IconButtonVariant = "surface" | "ghost";

const VARIANTS: Record<IconButtonVariant, string> = {
  surface:
    "bg-surface text-ink ring-1 ring-line ring-inset not-aria-disabled:hover:bg-background",
  ghost:
    "bg-transparent text-ink-muted not-aria-disabled:hover:bg-fill not-aria-disabled:hover:text-ink",
};

export type IconButtonProps = Omit<
  ComponentProps<"button">,
  "children" | "aria-label"
> & {
  icon: IconName;
  /** The accessible name, also shown as the tooltip. */
  label: string;
  variant?: IconButtonVariant;
  /**
   * Why it is disabled, with disabled: the button stays focusable
   * (aria-disabled, not the disabled attribute), a tap, click or key runs
   * nothing (nor submits, nor opens a menu it triggers) but shows the
   * label and the reason, which also describes it (lib/disabled-reason).
   */
  disabledReason?: string;
  /**
   * Its touch target below 720 px (lib/phone-target): "size" (default)
   * makes it 44 × 44; "area" keeps it 40 px and grows only its tap area
   * to 44 px (a dense row's button).
   */
  phoneTarget?: PhoneTarget;
  /**
   * Its keyboard shortcut as the system writes it ("⌘Z", "Ctrl+Z"), shown
   * after the label in its tooltip (a `Kbd`). The caller handles the key.
   */
  shortcut?: string | null;
};

/** The classes of an IconButton (for a stand-in with the same look). */
export function iconButtonClasses(
  variant: IconButtonVariant = "surface",
  className?: string,
  phoneTarget: PhoneTarget = "size",
): string {
  return cn(
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full",
    TAP_AREA,
    phoneTarget === "size" && "max-phone:size-11",
    "transition-[background-color,color,scale] duration-fast ease-standard",
    "outline-none focus-visible:focus-ring motion-safe:not-aria-disabled:active:scale-[0.94]",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
    VARIANTS[variant],
    className,
  );
}

/**
 * A round button with only an icon, named by its label: 40 px, 44 px
 * below 720 px (or its tap area only, with phoneTarget="area").
 */
export function IconButton({
  icon,
  label,
  variant = "surface",
  phoneTarget = "size",
  className,
  type = "button",
  disabled,
  disabledReason,
  shortcut,
  onClick,
  "aria-describedby": ownDescribedBy,
  ...props
}: IconButtonProps) {
  const reasonId = useId();
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const classes = iconButtonClasses(variant, className, phoneTarget);
  // One element whether or not it is disabled with a reason, so a button
  // that becomes disabled (Undo while a save runs) keeps the focus.
  return (
    <DisabledReason
      reason={reason}
      reasonId={reasonId}
      content={
        reason ? (
          <span className="flex flex-col">
            <span>{label}</span>
            <span className="font-normal">{reason}</span>
          </span>
        ) : shortcut ? (
          <>
            {label}
            <Kbd>{shortcut}</Kbd>
          </>
        ) : (
          label
        )
      }
    >
      {reason ? (
        <button
          type={type}
          aria-label={label}
          data-slot="icon-button"
          data-variant={variant}
          data-phone-target={phoneTargetAttribute(phoneTarget)}
          className={classes}
          {...withoutHandlers(props)}
          aria-disabled={true}
          aria-describedby={describedBy(ownDescribedBy, reasonId)}
        >
          <Icon name={icon} size={18} />
        </button>
      ) : (
        <button
          type={type}
          aria-label={label}
          data-slot="icon-button"
          data-variant={variant}
          data-phone-target={phoneTargetAttribute(phoneTarget)}
          className={classes}
          {...props}
          disabled={disabled}
          aria-describedby={ownDescribedBy}
          onClick={onClick}
        >
          <Icon name={icon} size={18} />
        </button>
      )}
    </DisabledReason>
  );
}
