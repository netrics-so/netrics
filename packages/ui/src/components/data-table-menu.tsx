"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Icon } from "./icon";
import { IconButton, iconButtonClasses } from "./icon-button";

/**
 * A row's menu button (DataTable's and EditableGrid's rows): 40 px at
 * every width, so a dense row keeps its height; below 720 px its tap area
 * grows to 44 px (phoneTarget "area", #1185).
 *
 * A long table would mount a menu and a tooltip per row up front; instead each row starts with a plain button of the same
 * look, name and menu role, and the real menu mounts on first use: when
 * the pointer enters the row or the focus moves into it (DataRow sets
 * `live`), or when the stand-in itself takes the focus or a click. The
 * focus, if the stand-in had it, moves to the real button; a press on the
 * stand-in (a tap, or a screen reader's click without focus) focuses the
 * real button and clicks it, so the menu opens with the focus in it and
 * gives it back to the button on Escape. The row wakes it synchronously on
 * pointer enter, so a mouse press usually lands on the real button; one
 * that lands on the stand-in (the pointer entered the row before the page
 * was hydrated) opens the menu as a tap does, with its own compatibility
 * mouse events prevented (see onPointerDown). Like the real button, only
 * the main button opens it.
 */
export function RowMenu({
  live,
  onLive,
  label,
  tabIndex,
  children,
}: {
  live: boolean;
  onLive: () => void;
  label: string;
  /** -1 in a grid that moves the focus with the arrow keys (EditableGrid). */
  tabIndex?: number;
  /** The menu's items, rendered once it opens. */
  children: () => ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const openOnMount = useRef(false);
  useLayoutEffect(() => {
    if (!live) return;
    const button = trigger.current;
    if (refocus.current || openOnMount.current) button?.focus();
    // Opened by the real button, so the menu knows where the focus goes
    // back to when it closes.
    if (openOnMount.current) button?.click();
    refocus.current = false;
    openOnMount.current = false;
  }, [live]);
  if (!live)
    return (
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={false}
        tabIndex={tabIndex}
        data-slot="icon-button"
        data-variant="ghost"
        data-phone-target="area"
        className={iconButtonClasses("ghost", undefined, "area")}
        onFocus={() => {
          refocus.current = true;
          onLive();
        }}
        // A press before the row woke it (a tap on a touch screen, or a
        // mouse that entered the row before the page was hydrated): the
        // menu mounts open. Only the main button, as on the real button
        // (a right click keeps the browser's own menu, a middle click its
        // autoscroll). A mouse's or pen's own mousedown would follow this
        // pointerdown and land on the open menu's backdrop, which
        // dismisses it at once as a press outside; preventDefault drops
        // those compatibility mouse events (the layout effect moves the
        // focus to the real button). A touch's come only after the tap,
        // on the menu.
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if (event.pointerType !== "touch") event.preventDefault();
          openOnMount.current = true;
          onLive();
        }}
        onClick={() => {
          openOnMount.current = true;
          onLive();
        }}
      >
        <Icon name="more" size={18} />
      </button>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={trigger}
        render={
          <IconButton
            icon="more"
            variant="ghost"
            label={label}
            phoneTarget="area"
            tabIndex={tabIndex}
          />
        }
      />
      <DropdownMenuContent>{children()}</DropdownMenuContent>
    </DropdownMenu>
  );
}
