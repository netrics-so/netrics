"use client";

import { useId, type ComponentProps } from "react";

import { cn } from "#lib/cn";
import { describedBy, withoutHandlers } from "#lib/disabled-reason";
import { DisabledReason } from "#lib/disabled-reason-tooltip";
import type { NativeAttributes } from "#lib/native";

import { Icon, type IconName } from "./icon";

/** default: a palette's tile, 56 px. compact: as high as its words, the smallest type (an 88 px rail). */
export type AddTileSize = "default" | "compact";

export type AddTileProps = NativeAttributes &
  Omit<
    ComponentProps<"button">,
    "children" | "type" | "onSelect" | "disabled" | "draggable" | "style"
  > & {
    /** The glyph over the words. */
    icon: IconName;
    /**
     * Its words under the icon (two lines at most in the default size),
     * and its name unless `aria-label` says more ("Add Number" for
     * "Number"; the name keeps the words, WCAG 2.5.3).
     */
    label: string;
    /**
     * Why it cannot be added: the tile stays focusable (aria-disabled),
     * a click, tap or key adds nothing and starts no drag, and the reason
     * shows as its tooltip and describes it (lib/disabled-reason).
     */
    disabledReason?: string;
    /**
     * Adds the thing (a click, Enter or Space). Optional only where the
     * tile is a popover's trigger, whose own handler opens the list.
     */
    onSelect?: () => void;
    /**
     * It also takes a pointer drag (the caller's pointer handlers place
     * the thing): `touch-none`, so a touch drag does not scroll the page.
     * Not HTML drag and drop.
     */
    draggable?: boolean;
    size?: AddTileSize;
    /** Layout only, never the look. */
    className?: string;
  };

/*
 * The Studio's add-widget tile (and the compact rail's Add widget
 * button): a quiet bordered tile with an icon over one or two lines of
 * words, the fill on hover, the focus ring; disabled with a reason it
 * fades and keeps its place in the tab order.
 */
const BASE =
  "flex w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-small border border-line-soft bg-surface px-1 text-center leading-3.5 font-medium text-ink outline-none select-none " +
  "transition-colors duration-fast ease-standard not-aria-disabled:hover:bg-fill focus-visible:focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

const SIZES: Record<AddTileSize, string> = {
  default: "h-14 text-xs",
  // As high as its words need: two whole lines of a long German word
  // ("Widget hinzufügen") in an 88 px rail.
  compact: "min-h-14 py-2 text-2xs",
};

/**
 * A tile that adds one kind of thing: a palette's widget type. Native
 * attributes reach the button.
 */
export function AddTile({
  icon,
  label,
  disabledReason,
  onSelect,
  draggable = false,
  size = "default",
  className,
  onClick,
  "aria-describedby": ownDescribedBy,
  ...props
}: AddTileProps) {
  const reasonId = useId();
  const reason = disabledReason || undefined;
  const classes = cn(BASE, SIZES[size], draggable && "touch-none", className);
  const words =
    size === "compact" ? (
      <span className="max-w-full break-words">{label}</span>
    ) : (
      <span className="line-clamp-2 max-w-full break-words hyphens-auto">
        {label}
      </span>
    );
  // One element whether or not it can be added, so a tile that becomes
  // blocked keeps the focus; DisabledReason refuses its press, keys and
  // pointer down (no drag) while blocked.
  return (
    <DisabledReason reason={reason} reasonId={reasonId}>
      <button
        type="button"
        data-slot="add-tile"
        data-size={size}
        data-draggable={draggable || undefined}
        {...(reason ? withoutHandlers(props) : props)}
        aria-disabled={reason ? true : undefined}
        aria-describedby={describedBy(
          ownDescribedBy,
          reason ? reasonId : undefined,
        )}
        onClick={
          reason
            ? undefined
            : (event) => {
                onClick?.(event);
                if (!event.defaultPrevented) onSelect?.();
              }
        }
        className={classes}
      >
        <Icon name={icon} size={18} />
        {words}
      </button>
    </DisabledReason>
  );
}
