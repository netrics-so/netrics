"use client";

import { Icon } from "@netrics/ui/components/icon";
import { Kbd } from "@netrics/ui/components/kbd";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

import { useShortcutLabel } from "./use-shortcut-label";

/*
 * The edge toggle (spec "Left menu"): a 20 px strip over the boundary of
 * the menu and the content, the whole height of the body. Hovering it
 * fades in a 1 px line and an 18 px round arrow, vertically centred;
 * keyboard focus shows both too. A click anywhere on the strip
 * toggles the menu. It follows the menu's width with a transform, in step
 * with the menu (the slow duration), and the arrow turns to point the way
 * the menu will go.
 */
export function MenuEdgeToggle({
  minimized,
  onToggle,
  controls,
}: {
  minimized: boolean;
  onToggle: () => void;
  /** The id of the menu it opens and closes. */
  controls: string;
}) {
  const t = useT("shell");
  const label = minimized ? t("expandMenu") : t("minimizeMenu");
  const shortcut = useShortcutLabel("B");
  return (
    <Tooltip
      side="right"
      content={
        <>
          {label}
          {shortcut ? <Kbd>{shortcut}</Kbd> : null}
        </>
      }
    >
      <button
        type="button"
        data-testid="menu-edge-toggle"
        aria-label={label}
        aria-expanded={!minimized}
        aria-controls={controls}
        onClick={onToggle}
        className={cn(
          "group absolute inset-y-0 left-0 z-10 grid w-5 cursor-pointer place-items-center outline-none",
          "translate-x-[calc(var(--menu-width)-0.625rem)] transition-[translate] duration-slow ease-standard",
          // The line: from below the menu's first row to the bottom.
          "before:absolute before:top-6 before:bottom-0 before:left-[9.5px] before:w-px before:bg-ink before:opacity-0",
          "before:transition-opacity before:duration-fast before:ease-standard hover:before:opacity-15 focus-visible:before:opacity-15",
          "max-phone:hidden",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-[18px] scale-80 place-items-center rounded-full bg-surface text-ink-muted opacity-0 shadow-raised ring-1 ring-line",
            "transition-[opacity,scale,color] duration-fast ease-standard",
            "group-hover:scale-100 group-hover:text-ink group-hover:opacity-100",
            "group-focus-visible:scale-100 group-focus-visible:text-ink group-focus-visible:opacity-100 group-focus-visible:focus-ring",
          )}
        >
          <Icon
            name="chevron-left"
            size={14}
            className={cn(
              "size-[11px] transition-[rotate] duration-slow ease-standard",
              minimized && "rotate-180",
            )}
          />
        </span>
      </button>
    </Tooltip>
  );
}
