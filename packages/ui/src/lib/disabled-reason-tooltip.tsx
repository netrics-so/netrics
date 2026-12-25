"use client";

import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type Ref,
  type SyntheticEvent,
} from "react";

import { createPortal } from "react-dom";

import { Tooltip } from "#components/tooltip";
import { oneCallerElement } from "#lib/caller-element";
import { usePortalContainer } from "#lib/portal-container";

/*
 * A control disabled with a reason (Button, IconButton, a page action,
 * DropdownMenuItem): it stays focusable (aria-disabled, never the disabled
 * attribute), activating it does nothing of its own, and the reason is
 * there for everyone:
 *
 * - a tooltip on hover and keyboard focus, as any tooltip;
 * - on touch, where there is neither: a tap (or Enter, or Space) opens
 *   the same tooltip, and announces the reason in a polite live region,
 *   again on every activation. The region is portalled to the body (or
 *   where a PortalContainer says, as the tooltip is), so a menu's roles
 *   and focus handling never see it. A tap elsewhere,
 *   Escape, blur or moving away closes the tooltip;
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
  /**
   * Why the control is disabled; undefined while it is enabled. The
   * control stays the same element either way (its tooltip, if any, is
   * `content`), so a control that becomes disabled with a reason keeps
   * the focus.
   */
  reason: string | undefined;
  /**
   * The id of the reason's hidden description (the control names it).
   * Not `id`: that is the control's own, given by an outer trigger.
   */
  reasonId: string;
  side?: "top" | "left";
  /**
   * The tooltip's content: the reason by default while disabled; while
   * enabled, nothing unless given.
   */
  content?: ReactElement | string;
  /** The control: one element that takes a ref and props. */
  children: ReactElement<Record<string, unknown>>;
};

/**
 * Props a parent gives the control through this component (an outer
 * Tooltip's trigger props, when a Button is its trigger) go onto the
 * control: the control's own win, handlers both define run both (the
 * control's first), refs both are set, undefined never overwrites.
 */
function onto(
  passed: Record<string, unknown>,
  own: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...passed };
  for (const [key, value] of Object.entries(own)) {
    if (value === undefined) continue;
    const before = merged[key];
    if (key === "ref" && before !== undefined) {
      merged.ref = (node: unknown) => {
        for (const ref of [value, before] as Ref<unknown>[]) {
          if (typeof ref === "function") ref(node);
          else if (ref) (ref as { current: unknown }).current = node;
        }
      };
    } else
      merged[key] =
        /^on[A-Z]/.test(key) &&
        typeof value === "function" &&
        typeof before === "function"
          ? (...args: unknown[]) => {
              (value as (...a: unknown[]) => unknown)(...args);
              (before as (...a: unknown[]) => unknown)(...args);
            }
          : value;
  }
  return merged;
}

export function DisabledReason({
  reason,
  reasonId: id,
  side = "top",
  content,
  children,
  ...passed
}: DisabledReasonProps & Record<string, unknown>) {
  const [open, setOpen] = useState(false);
  const container = usePortalContainer();
  // How often it was activated: each activation inserts a new node into
  // the live region, so it is announced again. 0: nothing to announce.
  const [announced, setAnnounced] = useState(0);
  // The live region is portalled to the body, which exists on the client
  // only.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // The pointer of the last press, and whether a touch opened the reason:
  // Chromium follows a tap with compatibility mouse events, a mouseleave
  // among them, which Base UI reads as a hover ending. That closes only a
  // reason a hover or a mouse opened.
  const pointer = useRef<string | null>(null);
  const byTouch = useRef(false);
  const show = (event: SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    byTouch.current = pointer.current === "touch";
    setOpen(true);
    setAnnounced((count) => count + 1);
  };
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const close = () => {
    byTouch.current = false;
    setOpen(false);
    setAnnounced(0);
  };
  const active = reason !== undefined;
  // Enabled again (or disabled anew): a reason's tooltip does not linger.
  useEffect(() => {
    setOpen(false);
    setAnnounced(0);
  }, [active]);
  const shown = content ?? reason;
  // Nothing to show: the trigger keeps the control as it was without a
  // tooltip (Base UI's trigger id and marks are left off), so an enabled
  // control renders as it always did. What the control already carries,
  // such as an outer Tooltip's trigger props, stays.
  // A control built in a Server Component (a Button rendered there)
  // reaches this client component as a lazy reference: resolved first.
  const child = oneCallerElement(children, "DisabledReason");
  const own = onto(passed, child.props);
  const bare =
    shown === undefined
      ? {
          id: own.id,
          "data-trigger-disabled": own["data-trigger-disabled"],
          "data-base-ui-tooltip-trigger": own["data-base-ui-tooltip-trigger"],
        }
      : {};
  const control = cloneElement(
    child,
    active
      ? {
          ...own,
          ...bare,
          onClick: show,
          onPointerDown: (event: PointerEvent) => {
            pointer.current = event.pointerType;
            stop(event);
          },
          onMouseDown: stop,
          onKeyDown: (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            pointer.current = null;
            show(event);
          },
          // A native button clicks on Space's keyup.
          onKeyUp: (event: KeyboardEvent) => {
            if (event.key === " ") event.preventDefault();
          },
          onBlur: (event: SyntheticEvent) => {
            close();
            (own.onBlur as ((event: SyntheticEvent) => void) | undefined)?.(
              event,
            );
          },
        }
      : { ...own, ...bare },
  );
  return (
    <>
      <Tooltip
        content={shown}
        side={side}
        disabled={shown === undefined}
        open={open}
        onOpenChange={(next, why) => {
          if (next) return setOpen(true);
          if (active && why === "trigger-hover" && byTouch.current) return;
          close();
        }}
        closeOnClick={!active}
      >
        {control}
      </Tooltip>
      {active ? (
        <span id={id} hidden>
          {reason}
        </span>
      ) : null}
      {active && mounted
        ? createPortal(
            <span
              data-slot="disabled-reason-live"
              data-for={id}
              aria-live="polite"
              className="sr-only"
            >
              {announced ? <span key={announced}>{reason}</span> : null}
            </span>,
            container ?? document.body,
          )
        : null}
    </>
  );
}
