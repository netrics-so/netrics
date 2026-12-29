"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import type { DashboardListResponse } from "@netrics/contracts";
import { SCREEN_FORMATS, type Locale } from "@netrics/domain";
import { MediaCard } from "@netrics/ui/components/media-card";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import { StatusChip } from "@netrics/ui/components/status-chip";
import type { NativeAttributes } from "@netrics/ui/lib/native";

import { TextWithTime } from "@/components/page/text-with-time";
import { useT } from "@/lib/i18n/client";
import { slideStubs, type SlideDrawing } from "@/lib/screens";
import { builtinThemeName } from "@/lib/theme-name";

/**
 * A dashboard as its card shows it: the list's summary, and whether a
 * template update concerns it ("available": an update to review;
 * "progress": one under way; "copy": the update's copy, not on the
 * screens yet).
 */
export type DashboardCardData = DashboardListResponse["dashboards"][number] & {
  update?: "available" | "progress" | "copy" | null;
};

type MenuProps =
  | {
      /**
       * DropdownMenuItems; undefined (or nothing) for a card without a
       * menu: no button renders then.
       */
      menu: ReactNode | undefined;
      /** "Actions for {name}": always given with the `menu` key. */
      menuLabel: string;
    }
  | { menu?: undefined; menuLabel?: undefined };

export type DashboardCardProps = {
  dashboard: DashboardCardData;
  /** The dashboard's page (dashboardHref). */
  href: string;
  locale: string;
  /** 3 under the page's heading (the default), 2 where the grid is the page's first level. */
  headingLevel?: 2 | 3;
  /**
   * Muted and without its link (an archived dashboard, opened read-only
   * from its menu); `disabledReason` says why inside the card.
   */
  disabled?: boolean;
  disabledReason?: string;
} & MenuProps &
  NativeAttributes;

/** The first slide as SlideThumbnail draws it; an empty slide without one. */
function drawingOf(dashboard: DashboardCardData): SlideDrawing {
  const drawn = slideStubs(dashboard);
  if (drawn) return drawn;
  const format =
    SCREEN_FORMATS[dashboard.primaryFormat] ?? SCREEN_FORMATS["16x9"];
  const { background, surface, border } = dashboard.preview;
  return {
    aspectRatio: format.reference.width / format.reference.height,
    colors: { background, surface, border, accent: dashboard.accent },
    stubs: [],
  };
}

/**
 * A dashboard in the Dashboards grid (spec "Dashboards"): a MediaCard
 * whose picture is its first slide in its theme's colours (the accent
 * included); the name is the card's
 * one link (the dashboard's page); the description says the slide count
 * in words (the picture is hidden from screen readers) and when it was
 * last changed (relative, the absolute time as its title); the chips say
 * where it is shown ("On 2 screens", "Not shown", or "Archived" for an
 * archived original), its theme, and
 * whether a template update concerns it. Native attributes (test ids)
 * land on the card's `<article>`.
 */
export function DashboardCard({
  dashboard,
  href,
  locale,
  headingLevel = 3,
  menu,
  menuLabel,
  disabled = false,
  disabledReason,
  ...native
}: DashboardCardProps) {
  const t = useT("dashboardsPage.card");
  const updates = useT("storeUpdate");
  const drawing = drawingOf(dashboard);
  const theme = dashboard.theme.builtin
    ? builtinThemeName(dashboard.theme.builtin, locale as Locale)
    : dashboard.theme.name;
  const menuProps =
    menu && menuLabel ? { menu, menuLabel } : ({} as Record<string, never>);
  return (
    <MediaCard
      {...native}
      {...menuProps}
      headingLevel={headingLevel}
      // The slide count once, in the description (the picture is hidden
      // from screen readers anyway).
      // An empty first slide reads as empty, not as a dark block.
      media={<SlideThumbnail {...drawing} markEmpty />}
      title={dashboard.name}
      render={<Link href={href} />}
      {...(disabled
        ? { disabled: true, ...(disabledReason ? { disabledReason } : {}) }
        : {})}
      description={
        <TextWithTime
          format={(time) =>
            t("description", { count: dashboard.slideCount, time })
          }
          value={dashboard.updatedAt}
          locale={locale}
        />
      }
      badges={
        <>
          {dashboard.archivedAt !== null ? (
            // An archived original: its copy is on the screens now.
            <StatusChip tone="neutral">{t("archived")}</StatusChip>
          ) : dashboard.screenCount > 0 ? (
            <StatusChip tone="ok">
              {t("onScreens", { count: dashboard.screenCount })}
            </StatusChip>
          ) : (
            <StatusChip tone="neutral">{t("notShown")}</StatusChip>
          )}
          <StatusChip tone="neutral">{theme}</StatusChip>
          {dashboard.update === "available" ? (
            <StatusChip tone="warning">{updates("badge")}</StatusChip>
          ) : dashboard.update === "progress" ? (
            <StatusChip tone="warning">{updates("progressChip")}</StatusChip>
          ) : dashboard.update === "copy" ? (
            <StatusChip tone="warning">{updates("copyChip")}</StatusChip>
          ) : null}
        </>
      }
    />
  );
}
