"use client";

import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import Link from "next/link";
import { useMemo } from "react";

import {
  ScreenStatusChip,
  screenStatusLabels,
} from "@/components/build/screen-status-chip";
import { screenHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import type { ScreenState, SlideDrawing } from "@/lib/screens";

/**
 * A screen as the Overview lists it: a slice of the Screens page's row
 * (screenRows), serialisable, without the device record.
 */
export type OverviewScreen = {
  id: string;
  name: string;
  /** "Apple TV", "iPad"; null when the device never said. */
  platform: string | null;
  state: Exclude<ScreenState, "revoked">;
  lastSeenAt: string | null;
  /** The dashboard it shows; null without one. */
  dashboard: { id: string; name: string } | null;
  /** That dashboard's first slide (SlideThumbnail); null without one. */
  drawing: SlideDrawing | null;
};

/**
 * The Overview's screens (spec "Overview"): up to five of the project's
 * screens as a compact table, each with its state and what it shows (the
 * dashboard's first slide beside the screen's name, the dashboard's name
 * cut on one line). A row is one link: the
 * screen's flyout, which lives on the Screens page (screenHref), so the
 * link goes there and Back returns here. The list page has the search,
 * the tiles, the sort and the row menus; none of that repeats here.
 */
export function OverviewScreensTable({
  workspaceId,
  rows,
}: {
  workspaceId: string;
  rows: OverviewScreen[];
}) {
  const t = useT("screens");
  const home = useT("workspace.home.screenList");
  const locale = useLocale();
  const columns = useMemo<DataTableColumn<OverviewScreen>[]>(
    () => [
      {
        id: "name",
        label: t("columns.screen"),
        role: "primary",
        priority: "always",
        // The name keeps its room: it grows to its widest value before the
        // dashboard's name gets more than its least width (the wrapper
        // fills the cell: without flex-1 a stacked row squeezed it to its
        // content). Beside it, the first slide of what the screen shows
        // (an empty box without one, so the names line up).
        cell: (row) => (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {/* From the phone breakpoint up, as DataTableName's icon: on a
                phone the stacked row's name takes the whole width. */}
            <span className="flex w-10 shrink-0 max-phone:hidden">
              {row.drawing ? (
                <SlideThumbnail {...row.drawing} size="small" markEmpty />
              ) : null}
            </span>
            <DataTableName
              title={row.name}
              description={row.platform ?? undefined}
            />
          </span>
        ),
      },
      {
        id: "status",
        label: t("columns.status"),
        role: "status",
        // The longest words a chip can say: on a phone it goes under the
        // name, as on the Screens page (#1180).
        minWidth: chipLeastWidth(screenStatusLabels(t)),
        cell: (row) => (
          <ScreenStatusChip
            state={row.state}
            lastSeenAt={row.lastSeenAt}
            locale={locale}
          />
        ),
      },
      {
        id: "dashboard",
        label: t("columns.dashboard"),
        width: "fill",
        minWidth: 10,
        // Stacked rows say it in their phoneDetail. A long name is cut on
        // one line, whole in its title (and in the screen's flyout).
        omittable: true,
        cell: (row) =>
          row.dashboard ? (
            row.dashboard.name
          ) : (
            <span className="text-ink-muted">{t("noDashboard")}</span>
          ),
        truncate: (row) => row.dashboard?.name ?? t("noDashboard"),
      },
    ],
    [t, locale],
  );
  return (
    <DataTable<OverviewScreen>
      label={home("tableLabel")}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      locale={locale}
      rowLink={(row, content) => (
        <Link href={screenHref(workspaceId, row.id)} data-screen-id={row.id}>
          {content}
        </Link>
      )}
      phoneDetail={(row) => row.dashboard?.name ?? t("noDashboard")}
      // The page shows a line with Pair a screen instead of an empty table.
      empty={null}
    />
  );
}
