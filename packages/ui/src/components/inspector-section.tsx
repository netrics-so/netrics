"use client";

import { useId, useState, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

/** Always open; or collapsible, controlled or uncontrolled, never both. */
type CollapseProps =
  | {
      collapsible?: false;
      open?: never;
      onOpenChange?: never;
      defaultOpen?: never;
    }
  | {
      collapsible: true;
      /** Open or closed (controlled): the head asks `onOpenChange`. */
      open: boolean;
      onOpenChange: (open: boolean) => void;
      defaultOpen?: never;
    }
  | {
      collapsible: true;
      /** Open at first (default true); the user opens and closes it. */
      defaultOpen?: boolean;
      open?: never;
      /** Hears the user open or close it. */
      onOpenChange?: (open: boolean) => void;
    };

export type InspectorSectionProps = NativeAttributes &
  CollapseProps & {
    /** The section's heading (an h3); with `collapsible`, its toggle. */
    title: string;
    /** A line under the title; describes the section. */
    description?: ReactNode;
    /**
     * Controls at the end of the head (Move up, Remove): beside the
     * toggle, never inside it, and shown while collapsed.
     */
    actions?: ReactNode;
    children: ReactNode;
    /** Layout only, never the look. */
    className?: string;
  };

/**
 * A titled group of fields inside an InspectorPanel's body: a column of a
 * rows widget, a compare widget's two sides, a shared filter. A hairline
 * above it parts it from the fields before (not from the panel's top),
 * 12 px between the head and its fields, 16 px between the fields.
 *
 * A group named by its h3 and described by its description; native
 * attributes reach it. `collapsible` makes the title a button inside the
 * h3 (`aria-expanded`, `aria-controls`; Enter and Space as on any button)
 * with a chevron; closed, the fields stay mounted but hidden, so what was
 * typed in them is kept. `open` with `onOpenChange` is controlled (the
 * caller keeps the state, per section id, in `sessionStorage`), else
 * `defaultOpen` (true). `actions` sit beside the toggle in the head.
 */
export function InspectorSection({
  title,
  description,
  actions,
  children,
  collapsible = false,
  open: controlledOpen,
  defaultOpen = true,
  onOpenChange,
  className,
  ...native
}: InspectorSectionProps) {
  const base = useId();
  const titleId = `${base}title`;
  const descriptionId = `${base}description`;
  const contentId = `${base}content`;
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const open = !collapsible
    ? true
    : controlledOpen !== undefined
      ? controlledOpen
      : ownOpen;
  const described = description !== undefined && description !== null;

  function toggle() {
    const next = !open;
    if (controlledOpen === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  }

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      aria-describedby={described ? descriptionId : undefined}
      {...native}
      data-slot="inspector-section"
      data-open={open || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-3 border-t border-line-soft pt-4 first:border-t-0 first:pt-0",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <h3
            id={collapsible ? undefined : titleId}
            className="m-0 flex min-w-0 flex-1 text-[13px] leading-5 font-semibold text-ink"
          >
            {collapsible ? (
              <button
                type="button"
                id={titleId}
                aria-expanded={open}
                aria-controls={contentId}
                onClick={toggle}
                data-slot="inspector-section-toggle"
                className={cn(
                  "-mx-1.5 flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-small px-1.5 text-left outline-none select-none max-phone:min-h-11",
                  "transition-colors duration-fast ease-standard hover:bg-fill focus-visible:focus-ring",
                )}
              >
                <Icon
                  name="chevron-right"
                  size={14}
                  className={cn(
                    "shrink-0 text-ink-muted transition-transform duration-fast ease-standard",
                    open && "rotate-90",
                  )}
                />
                <span className="min-w-0 break-words hyphens-auto">
                  {title}
                </span>
              </button>
            ) : (
              <span className="min-w-0 break-words hyphens-auto">{title}</span>
            )}
          </h3>
          {actions ? (
            <div
              data-slot="inspector-section-actions"
              className="-my-1.5 flex shrink-0 items-center gap-1"
            >
              {actions}
            </div>
          ) : null}
        </div>
        {described ? (
          <p
            id={descriptionId}
            className={cn(
              "m-0 text-[13px] leading-[18px] break-words text-ink-muted",
              collapsible && "ps-5",
            )}
          >
            {description}
          </p>
        ) : null}
      </div>
      <div
        id={contentId}
        hidden={!open}
        data-slot="inspector-section-content"
        className="flex min-w-0 flex-col gap-4"
      >
        {children}
      </div>
    </div>
  );
}
