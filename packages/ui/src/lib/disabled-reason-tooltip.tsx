"use client";

import {
  cloneElement,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SyntheticEvent,
} from "react";

import { Tooltip } from "#components/tooltip";

/*
 * A control disabled with a reason (Button, IconButton, PageAction,
 * DropdownMenuItem): it stays focusable (aria-disabled, never the disabled
 * attribute), activating it does nothing of its own, and the reason is
 * there for everyone:
 *
 * - a tooltip on hover and keyboard focus, as any tooltip;
 * - on touch, where there is neither: a tap (or Enter, or Space) opens
 *   the same tooltip, and announces the reason in a polite live region.
 *   A tap elsewhere, Escape, blur or moving away closes it;
 * - its accessible description: a hidden element with the reason, which
 *   the control's aria-describedby names (the tooltip exists only while
 *   it shows).
 *
 * Activation is neutralised on the control itself: click (so a submit
 * button does not submit), pointer and mouse down (so a menu or popover
 * trigger does not open), and Enter and Space. The caller's own handlers
 * are not run.
 */

export type DisabledReasonProps = {
  reason: string;
  /** The id of the reason's hidden description (the control names it). */
  id: string;
  side?: "top" | "left";
  /** The tooltip's content; the reason by default. */
  content?: ReactElement | string;
  /**
   * Announce the reason in a live region when it is opened by a tap or a
   * key. Off inside a menu, whose children are its items only; there the
   * focused item's description says it.
   */
  live?: boolean;
  /** The control: one element that takes a ref and props. */
  children: ReactElement<Record<string, unknown>>;
};

export function DisabledReason({
  reason,
  id,
  side = "top",
  content,
  live = true,
  children,
}: DisabledReasonProps) {
  const [open, setOpen] = useState(false);
  const [announced, setAnnounced] = useState(false);
  const show = (event: SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen(true);
    setAnnounced(true);
  };
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const control = cloneElement(children, {
    onClick: show,
    onPointerDown: stop,
    onMouseDown: stop,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") show(event);
    },
    // A native button clicks on Space's keyup.
    onKeyUp: (event: KeyboardEvent) => {
      if (event.key === " ") event.preventDefault();
    },
  });
  return (
    <>
      <Tooltip
        content={content ?? reason}
        side={side}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAnnounced(false);
        }}
        closeOnClick={false}
      >
        {control}
      </Tooltip>
      <span id={id} hidden>
        {reason}
      </span>
      {live ? (
        <span
          data-slot="disabled-reason-live"
          aria-live="polite"
          className="sr-only"
        >
          {announced ? reason : ""}
        </span>
      ) : null}
    </>
  );
}
