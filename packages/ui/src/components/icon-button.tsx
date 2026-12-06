import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

import { Icon, type IconName } from "./icon";
import { Tooltip } from "./tooltip";

export type IconButtonVariant = "surface" | "ghost";

const VARIANTS: Record<IconButtonVariant, string> = {
  surface:
    "bg-surface text-ink ring-1 ring-line ring-inset hover:bg-background",
  ghost: "bg-transparent text-ink-muted hover:bg-fill hover:text-ink",
};

export type IconButtonProps = Omit<
  ComponentProps<"button">,
  "children" | "aria-label"
> & {
  icon: IconName;
  /** The accessible name, also shown as the tooltip. */
  label: string;
  variant?: IconButtonVariant;
};

/** A round 40 px button with only an icon, named by its label. */
export function IconButton({
  icon,
  label,
  variant = "surface",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <Tooltip content={label}>
      <button
        type={type}
        aria-label={label}
        data-slot="icon-button"
        data-variant={variant}
        className={cn(
          "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full",
          "transition-[background-color,color,scale] duration-fast ease-standard",
          "outline-none focus-visible:focus-ring motion-safe:active:scale-[0.94]",
          "disabled:pointer-events-none disabled:opacity-45",
          VARIANTS[variant],
          className,
        )}
        {...props}
      >
        <Icon name={icon} size={18} />
      </button>
    </Tooltip>
  );
}
