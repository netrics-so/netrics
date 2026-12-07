"use client";

import type { ReactNode } from "react";

import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

import { LogoMark, Wordmark } from "./logo";

/*
 * The top bar (spec "Top bar"), a grid over the whole width: the logo in a
 * column as wide as the menu, so the area switcher's left edge lines up
 * with the content container's; the switcher; the search slot centred in
 * the rest; the tools (bell, account) on the right. The first column
 * follows the menu's width in step with the menu.
 *
 * Phones: menu button and logo, search and tools on the first row, the
 * area switcher as a full-width second row.
 *
 * Slots, filled by the app shell: searchSlot (the search pill), bellSlot
 * and accountSlot. Empty slots take no room. Below the compact breakpoint
 * the search is a round button beside the tools, 8 px from the bell.
 */
export interface TopBarProps {
  minimized: boolean;
  /** Toggles the menu from the logo; absent while the menu is forced. */
  onToggleMenu?: () => void;
  /** The id of the menu the logo opens and closes. */
  menuId: string;
  /** The phone drawer's menu button. */
  menuButton: ReactNode;
  areaSwitcher: ReactNode;
  searchSlot?: ReactNode;
  bellSlot?: ReactNode;
  accountSlot?: ReactNode;
}

export function TopBar({
  minimized,
  onToggleMenu,
  menuId,
  menuButton,
  areaSwitcher,
  searchSlot,
  bellSlot,
  accountSlot,
}: TopBarProps) {
  const t = useT("shell");
  const mark = (
    <>
      <LogoMark />
      <Wordmark
        className={cn(
          "transition-opacity duration-fast ease-standard max-phone:hidden",
          minimized && "opacity-0",
        )}
      >
        {t("brand")}
      </Wordmark>
    </>
  );
  return (
    <header
      className={cn(
        "grid grid-cols-[var(--menu-width)_auto_minmax(0,1fr)_auto] items-center pt-4 pr-5 pb-3",
        "transition-[grid-template-columns] duration-slow ease-standard",
        "max-phone:grid-cols-[auto_minmax(0,1fr)_auto] max-phone:gap-y-2.5 max-phone:p-3",
      )}
    >
      <div className="flex min-w-0 items-center gap-2 overflow-hidden pl-5 max-phone:overflow-visible max-phone:pl-0">
        {menuButton}
        {onToggleMenu ? (
          <button
            type="button"
            data-testid="logo-toggle"
            aria-label={t("logoToggle", {
              brand: t("brand"),
              action: minimized ? t("expandMenu") : t("minimizeMenu"),
            })}
            aria-expanded={!minimized}
            aria-controls={menuId}
            onClick={onToggleMenu}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-control outline-none focus-visible:focus-ring max-phone:hidden"
          >
            {mark}
          </button>
        ) : null}
        {/* On phones, and while the menu is forced: the mark alone. */}
        <span
          className={cn(
            "flex min-w-0 items-center gap-2.5",
            onToggleMenu && "phone:hidden",
          )}
        >
          {mark}
        </span>
      </div>
      <div className="min-w-0 max-phone:col-span-full max-phone:row-start-2">
        {areaSwitcher}
      </div>
      <div className="flex min-w-0 justify-center px-4 max-compact:justify-end max-compact:pr-2 max-compact:pl-0">
        {searchSlot}
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {bellSlot}
        {accountSlot}
      </div>
    </header>
  );
}
