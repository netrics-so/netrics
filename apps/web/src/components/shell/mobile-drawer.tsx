"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Drawer } from "@netrics/ui/components/drawer";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Logo } from "@netrics/ui/components/logo";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

import { ROUND_BUTTON } from "./round-button";

/*
 * The left menu on phones (spec "Responsive behaviour"): a drawer from the
 * left behind the menu button, over a dimmed page. It closes on Escape, on
 * the backdrop, from its close button and when an entry is chosen; focus
 * returns to the menu button. Widening the window past the phone
 * breakpoint closes it: the menu is beside the content there.
 */
export function MobileDrawer({
  label,
  pathname,
  children,
}: {
  /** The menu's name, as the side nav's. */
  label: string;
  pathname: string;
  /** The menu; called with a function that closes the drawer. */
  children: (close: () => void) => ReactNode;
}) {
  const t = useT("shell");
  const menuButton = useRef<HTMLButtonElement>(null);
  // Open on the page it was opened on: another page (an entry chosen, back
  // or forward) closes it without waiting for an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (next: boolean) => setOpenOn(next ? pathname : null);
  useEffect(() => {
    if (openOn !== null && openOn !== pathname) setOpenOn(null);
  }, [openOn, pathname]);

  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia(`(min-width: ${BREAKPOINTS.phone}px)`);
    const onChange = () => {
      if (wide.matches) setOpenOn(null);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={menuButton}
        data-testid="menu-button"
        aria-label={t("openMenu")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(ROUND_BUTTON, "phone:hidden")}
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" size={20} />
      </button>
      <Drawer
        open={open}
        onOpenChange={setOpen}
        label={label}
        returnFocusTo={menuButton}
      >
        <div className="flex shrink-0 items-center gap-2.5 pr-2 pb-2 pl-5">
          {/* The top bar's lockup: tile 28 px, clear space included. */}
          <span className="flex flex-1">
            <Logo variant="horizontal" label={t("brand")} className="w-31.5" />
          </span>
          <IconButton
            icon="close"
            label={t("closeMenu")}
            variant="ghost"
            className="size-11"
            onClick={() => setOpen(false)}
          />
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-3">
          {children(() => setOpen(false))}
        </div>
      </Drawer>
    </>
  );
}
