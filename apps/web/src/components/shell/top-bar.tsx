"use client";

import type { ReactNode } from "react";

import { Logo } from "@netrics/ui/components/logo";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

/*
 * The logo's sizes (BRAND.md in netrics-so/brand): the tile 28 px high,
 * as the placeholder mark was, so the lockup is 112 px wide (the brand's
 * minimum is 110) and the symbol at its minimum of 28; the widths below
 * hold the brand's clear space as well (Logo).
 */
const LOCKUP = "w-31.5";
const SYMBOL = "w-9.5";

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
  // The lockup beside the full menu, the symbol beside the minimized one.
  const mark = (label?: string) =>
    minimized ? (
      <Logo variant="symbol" label={label} className={SYMBOL} />
    ) : (
      <Logo variant="horizontal" label={label} className={LOCKUP} />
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
            className="flex min-w-0 cursor-pointer items-center rounded-control outline-none focus-visible:focus-ring max-phone:hidden"
          >
            {mark()}
          </button>
        ) : null}
        {/* On phones the symbol; while the menu is forced, the logo alone. */}
        <span
          className={cn(
            "flex min-w-0 items-center",
            onToggleMenu && "phone:hidden",
          )}
        >
          <Logo
            variant="symbol"
            label={t("brand")}
            className={cn(SYMBOL, "phone:hidden")}
          />
          <span className="flex max-phone:hidden">{mark(t("brand"))}</span>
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
