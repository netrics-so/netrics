"use client";

import { useId, type ComponentProps } from "react";

import { cn } from "#lib/cn";

import { describedBy } from "./button";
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
   * (aria-disabled, not the disabled attribute), a click or a key does
   * nothing (nor submits a form), and the tooltip shows the label and the
   * reason, which also describes it.
   */
  disabledReason?: string;
};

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
  return (
    <>
      <Tooltip
        content={
          reason ? (
            <span className="flex flex-col">
              <span>{label}</span>
              <span className="font-normal">{reason}</span>
            </span>
          ) : (
            label
          )
        }
      >
        <button
          type={type}
          aria-label={label}
          data-slot="icon-button"
          data-variant={variant}
          className={cn(
            "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full",
            "transition-[background-color,color,scale] duration-fast ease-standard",
            "outline-none focus-visible:focus-ring motion-safe:not-aria-disabled:active:scale-[0.94]",
            "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
            VARIANTS[variant],
            className,
          )}
          {...props}
          disabled={reason ? undefined : disabled}
          aria-disabled={reason ? true : props["aria-disabled"]}
          aria-describedby={describedBy(
            ownDescribedBy,
            reason ? reasonId : undefined,
          )}
          onClick={
            reason
              ? // Enter and Space click a button: neither runs nor submits.
                (event) => event.preventDefault()
              : onClick
          }
        >
          <Icon name={icon} size={18} />
        </button>
      </Tooltip>
      {reason ? (
        <span id={reasonId} hidden>
          {reason}
        </span>
      ) : null}
    </>
  );
}
