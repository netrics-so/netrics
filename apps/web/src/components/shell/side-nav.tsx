"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";

import { Icon } from "@netrics/ui/components/icon";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { Truncate } from "@netrics/ui/components/truncate";
import { cn } from "@netrics/ui/lib/cn";

import type { AreaKey, NavArea, NavItem, NavKey } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

import { AttentionDot } from "./attention-dot";

/*
 * The left menu of one area (spec "Left menu"): its items in groups with
 * small uppercase headings, then the workspace slot at the bottom above a
 * hairline. Full: icon, label and an optional count. Minimized: icons
 * only, the label as a tooltip on the right; headings and labels fade but
 * keep their room, so nothing in the menu reflows while its width
 * animates. The active item has the surface background, which nothing
 * else in the menu uses. The items slide in subtly when the area changes.
 *
 * The same menu sits in the phone drawer (placement "drawer"): always
 * full there, with 44 px rows.
 */

export type MenuPlacement = "rail" | "drawer";

interface MenuContext {
  /** Icons only: the slots show their compact form. */
  minimized: boolean;
  placement: MenuPlacement;
}

const MenuContext = createContext<MenuContext>({
  minimized: false,
  placement: "rail",
});

/**
 * How the menu around a slot is shown, for the workspace slot (the
 * workspace switcher shows only the initial when minimized).
 */
export function useMenuContext(): MenuContext {
  return useContext(MenuContext);
}

export interface SideNavProps {
  area: NavArea;
  activeItem: NavKey | null;
  /** The path, to tell an item's own page from a page below it. */
  pathname: string;
  minimized: boolean;
  placement: MenuPlacement;
  /** Sources needing attention: the badge on Sync health. */
  attention: number;
  /** The bottom of the menu: the workspace switcher. */
  workspaceSlot?: ReactNode;
  /** Called when an item is chosen (the drawer closes). */
  onNavigate?: () => void;
}

export function SideNav({
  area,
  activeItem,
  pathname,
  minimized,
  placement,
  attention,
  workspaceSlot,
  onNavigate,
}: SideNavProps) {
  const t = useT("shell");
  const list = useAreaSlide(area.key);
  const drawer = placement === "drawer";
  return (
    <MenuContext.Provider value={{ minimized, placement }}>
      <nav
        data-testid="side-nav"
        aria-label={t("menuNav", { area: t(`areas.${area.key}`) })}
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div ref={list} className="flex flex-col">
          {area.groups.map((group, index) => {
            const groupKey = group.key;
            const heading =
              groupKey === null ? null : `menu-${placement}-${groupKey}`;
            return (
              <div key={group.key ?? `top-${index}`}>
                {groupKey !== null && heading ? (
                  <p
                    id={heading}
                    className={cn(
                      "eyebrow mx-3 mt-3.5 mb-1.5 whitespace-nowrap text-ink-muted",
                      "transition-opacity duration-fast ease-standard",
                      minimized && "opacity-0",
                    )}
                  >
                    {t(`groups.${groupKey}`)}
                  </p>
                ) : (
                  <div aria-hidden="true" className="h-1.5" />
                )}
                <ul
                  aria-labelledby={heading ?? undefined}
                  className="m-0 flex list-none flex-col gap-0.5 p-0"
                >
                  {group.items.map((item) => (
                    <li key={item.key}>
                      <MenuItem
                        item={item}
                        label={t(`items.${item.key}`)}
                        current={
                          item.key === activeItem
                            ? pathname.replace(/\/+$/, "") === item.href
                              ? "page"
                              : "true"
                            : undefined
                        }
                        minimized={minimized}
                        drawer={drawer}
                        badge={
                          item.key === "syncHealth" && attention > 0
                            ? {
                                count: attention,
                                label: t("attention", { count: attention }),
                              }
                            : null
                        }
                        onNavigate={onNavigate}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </nav>
      {workspaceSlot ? (
        <div className="relative mt-3.5 shrink-0 pt-2 before:absolute before:inset-x-2.5 before:top-0 before:h-px before:bg-line">
          {workspaceSlot}
        </div>
      ) : null}
    </MenuContext.Provider>
  );
}

function MenuItem({
  item,
  label,
  current,
  minimized,
  drawer,
  badge,
  onNavigate,
}: {
  item: NavItem;
  label: string;
  current: "page" | "true" | undefined;
  minimized: boolean;
  drawer: boolean;
  badge: { count: number; label: string } | null;
  onNavigate?: () => void;
}) {
  const link: ReactElement<Record<string, unknown>> = (
    <Link
      href={item.href}
      data-testid={`nav-${item.key}`}
      aria-current={current}
      // Minimized, the label is hidden from sight only: the link keeps its
      // name, and the tooltip shows it.
      onClick={onNavigate}
      className={cn(
        "group/item relative flex h-10 items-center gap-3 rounded-control px-[13px] font-medium whitespace-nowrap",
        "text-ink-muted transition-[background-color,color] duration-fast ease-standard",
        "hover:bg-fill hover:text-ink",
        "outline-none focus-visible:focus-ring",
        "aria-[current]:bg-surface aria-[current]:text-ink aria-[current]:shadow-raised aria-[current]:ring-1 aria-[current]:ring-line-soft",
        drawer && "h-11",
      )}
    >
      <Icon
        name={item.icon}
        size={18}
        className="group-aria-[current]/item:text-accent"
      />
      {/* A label cut in a narrow menu keeps its whole text in the title;
          minimized, the Tooltip shows it instead (one at a time). */}
      <Truncate
        withTitle={!minimized}
        className={cn(
          "flex-1 transition-opacity duration-fast ease-standard",
          minimized && "opacity-0",
        )}
      >
        {label}
      </Truncate>
      {badge ? (
        <span
          className={cn(
            "shrink-0 rounded-full bg-bad-tint px-[7px] py-px text-xs font-semibold text-bad tabular-nums",
            "transition-opacity duration-fast ease-standard",
            minimized && "opacity-0",
          )}
        >
          <span aria-hidden="true">{badge.count}</span>
          <span className="sr-only">{badge.label}</span>
        </span>
      ) : null}
      {badge && minimized ? (
        <AttentionDot ring="background" className="top-2 left-6.75" />
      ) : null}
    </Link>
  );
  // Always inside the tooltip, which is off while the label shows: the
  // link is never remounted by a toggle, so a focused item keeps focus.
  return (
    <Tooltip content={label} side="right" disabled={!minimized}>
      {link}
    </Tooltip>
  );
}

/**
 * The menu's items slide in from the left when the area changes (8 px
 * and a fade, the base duration), not on the first paint and not when
 * moving between pages of one area. Transform and opacity only; nothing
 * with reduced motion (the duration token is 0 then).
 */
function useAreaSlide(area: AreaKey) {
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef<AreaKey | null>(null);
  useLayoutEffect(() => {
    const previous = shown.current;
    shown.current = area;
    const element = list.current;
    if (previous === null || previous === area || !element) return;
    const styles = getComputedStyle(element);
    const duration = parseFloat(styles.getPropertyValue("--dur-base")) || 0;
    if (duration <= 0 || typeof element.animate !== "function") return;
    element.animate(
      [
        { opacity: 0, transform: "translateX(-8px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration,
        easing: styles.getPropertyValue("--ease").trim() || "ease-out",
      },
    );
  }, [area]);
  return list;
}
