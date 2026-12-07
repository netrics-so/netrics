"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import { Icon } from "@netrics/ui/components/icon";
import { cn } from "@netrics/ui/lib/cn";

import type { AreaKey, NavArea } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

/*
 * The area switcher (spec "Top bar"): Build, Data and Admin as a pill
 * group whose left edge lines up with the content container. Each area
 * opens its first item. The active area sits on a dark pill that slides
 * between the areas (transform only, the slow duration and the standard
 * easing; none with reduced motion).
 *
 * The areas share one width, the widest label's (a grid of equal
 * columns), so the pill is one column wide and moves by whole columns:
 * pure CSS, right on the server's first paint, no measuring. Below the
 * compact breakpoint the areas show their labels only, which leaves the
 * top bar room for the round search button beside the bell (German
 * labels at 768 px with the full menu need it). On phones the group is a
 * full-width second row of the top bar and the columns share that width.
 */
export function AreaSwitcher({
  areas,
  active,
}: {
  areas: readonly NavArea[];
  active: AreaKey | null;
}) {
  const t = useT("shell");
  const index = areas.findIndex((area) => area.key === active);
  const pill = {
    "--area-count": areas.length,
    "--area-index": Math.max(index, 0),
  } as CSSProperties;
  return (
    <nav
      aria-label={t("areasNav")}
      data-testid="area-switcher"
      style={pill}
      className={cn(
        "relative inline-grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-surface p-1 ring-1 ring-line-soft",
        "max-phone:w-full max-phone:auto-cols-[minmax(0,1fr)]",
      )}
    >
      <span
        aria-hidden="true"
        data-slot="area-pill"
        className={cn(
          "pointer-events-none absolute inset-y-1 left-1 rounded-full bg-ink",
          "w-[calc((100%-0.5rem-(var(--area-count)-1)*0.25rem)/var(--area-count))]",
          "translate-x-[calc(var(--area-index)*(100%+0.25rem))]",
          "transition-[translate] duration-slow ease-standard",
          index < 0 && "hidden",
        )}
      />
      {areas.map((area) => {
        const current = area.key === active;
        return (
          <Link
            key={area.key}
            href={area.href}
            data-testid={`area-${area.key}`}
            aria-current={current ? "true" : undefined}
            className={cn(
              "relative z-1 flex min-w-0 items-center justify-center gap-2 rounded-full px-4 py-[9px] font-medium whitespace-nowrap",
              "text-ink-muted transition-colors duration-base ease-standard hover:text-ink",
              "outline-none focus-visible:focus-ring",
              "aria-[current]:text-on-ink aria-[current]:hover:text-on-ink",
              "max-phone:min-h-11 max-phone:px-2",
            )}
          >
            <Icon
              name={area.icon}
              size={18}
              className="shrink-0 max-compact:hidden"
            />
            <span className="truncate">{t(`areas.${area.key}`)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
