"use client";

import { useId, type ComponentProps } from "react";

import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";

import { Icon, type IconName } from "./icon";
import { Tooltip } from "./tooltip";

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
};

/** The classes of an IconButton (for a stand-in with the same look). */
export function iconButtonClasses(
  variant: IconButtonVariant = "surface",
  className?: string,
): string {
  return cn(
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full",
    "transition-[background-color,color,scale] duration-fast ease-standard",
    "outline-none focus-visible:focus-ring motion-safe:not-aria-disabled:active:scale-[0.94]",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
    VARIANTS[variant],
    className,
  );
}

/** A round 40 px button with only an icon, named by its label. */
export function IconButton({
  icon,
  label,
  variant = "surface",
  className,
  type = "button",
  disabled,
  disabledReason,
  onClick,
  "aria-describedby": ownDescribedBy,
  ...props
}: IconButtonProps) {
  const reasonId = useId();
  const reason = disabled && disabledReason ? disabledReason : undefined;
  const classes = iconButtonClasses(variant, className);
  if (reason)
    return (
      <DisabledReason
        reason={reason}
        id={reasonId}
        content={
          <span className="flex flex-col">
            <span>{label}</span>
            <span className="font-normal">{reason}</span>
          </span>
        }
      >
        <button
          type={type}
          aria-label={label}
          data-slot="icon-button"
          data-variant={variant}
          className={classes}
          {...withoutHandlers(props)}
          aria-disabled={true}
          aria-describedby={describedBy(ownDescribedBy, reasonId)}
        >
          <Icon name={icon} size={18} />
        </button>
      </DisabledReason>
    );
  return (
    <Tooltip content={label}>
      <button
        type={type}
        aria-label={label}
        data-slot="icon-button"
        data-variant={variant}
        className={classes}
        {...props}
        disabled={disabled}
        aria-describedby={ownDescribedBy}
        onClick={onClick}
      >
        <Icon name={icon} size={18} />
      </button>
    </Tooltip>
  );
}
