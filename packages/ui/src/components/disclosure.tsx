"use client";

import { useRef, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

/** Open state as on the layers: controlled, or uncontrolled, never both. */
type OpenProps =
  | {
      /**
       * Open or closed (controlled): the summary and find in page ask
       * `onOpenChange`, and the caller decides. A page that sends the
       * user back to the setup steps (a refused key) sets it true.
       */
      open: boolean;
      onOpenChange: (open: boolean) => void;
      defaultOpen?: never;
    }
  | {
      /** Open at first (uncontrolled); the user opens and closes it. */
      defaultOpen?: boolean;
      open?: never;
      /** Hears the user open or close it. */
      onOpenChange?: (open: boolean) => void;
    };

export type DisclosureProps = OpenProps & {
  /** The line that opens and closes it; names the summary control. */
  label: string;
  /** What it shows while open: steps, links, more detail. */
  children: ReactNode;
  /**
   * The content starts at the summary's edge (its 14 px padding), not
   * under its label after the chevron: content that is a grid of its own
   * (the add-widget palette's tiles), not text read under the label.
   */
  flush?: boolean;
  /** Layout only (margins, width), never the look. */
  className?: string;
} & NativeAttributes;

/**
 * Something to read on request, such as a provider's setup steps: a
 * native <details> whose <summary> is the control (keyboard, find in
 * page and assistive technology come with the element), at least 44 px
 * tall, with a chevron that turns when it opens. The content is quieter
 * 13 px text; links inside it are underlined in ink. The chevron follows
 * its own Disclosure only (a named group), also inside another open one. Native attributes
 * reach the summary, the interactive element.
 *
 * `open` with `onOpenChange` is controlled, as on Modal, Flyout and
 * Drawer: a click on the summary (or Enter, Space) does not toggle the
 * element but asks the caller; an opening by the browser itself (find in
 * page) asks too and is put back until the caller agrees. `defaultOpen`
 * leaves it to the user.
 */
export function Disclosure({
  label,
  children,
  open,
  defaultOpen,
  onOpenChange,
  flush = false,
  className,
  ...native
}: DisclosureProps) {
  const controlled = open !== undefined;
  // The latest props, for the toggle event, which comes after a render.
  const latest = useRef({ open, onOpenChange });
  latest.current = { open, onOpenChange };
  return (
    <details
      data-slot="disclosure"
      open={controlled ? open : defaultOpen}
      onToggle={(event) => {
        const element = event.currentTarget;
        const { open: wanted, onOpenChange: ask } = latest.current;
        if (wanted === undefined) {
          ask?.(element.open);
          return;
        }
        if (element.open === wanted) return;
        // Opened or closed by the browser (find in page): ask, and keep
        // the state the caller gives until it gives another.
        const next = element.open;
        element.open = wanted;
        ask?.(next);
      }}
      className={cn(
        "group/disclosure min-w-0 rounded-card bg-background",
        className,
      )}
    >
      <summary
        {...native}
        onClick={(event) => {
          if (!controlled) return;
          event.preventDefault();
          onOpenChange?.(!open);
        }}
        data-slot="disclosure-summary"
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-card px-3.5 py-2.5 text-sm leading-5 font-[560] text-ink select-none",
          "outline-none focus-visible:focus-ring [&::-webkit-details-marker]:hidden",
        )}
      >
        <Icon
          name="chevron-right"
          size={16}
          className="shrink-0 text-ink-muted transition-transform duration-fast ease-standard group-open/disclosure:rotate-90"
        />
        <span className="min-w-0 flex-1 break-words hyphens-auto">{label}</span>
      </summary>
      <div
        data-slot="disclosure-content"
        className={cn(
          "flex min-w-0 flex-col gap-2 px-3.5 pb-3.5 text-[13px] leading-5 break-words hyphens-auto text-ink-muted",
          flush ? "ps-3.5" : "ps-10",
          "[&_a]:text-link",
          "[&_ol]:m-0 [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-1.5 [&_ol]:ps-4 [&_p]:m-0",
        )}
      >
        {children}
      </div>
    </details>
  );
}
