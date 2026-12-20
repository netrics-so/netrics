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
 * dashboard's first slide beside its name). A row is one link: the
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
        maxWidth: 16,
        cell: (row) => (
          <DataTableName
            title={row.name}
            description={row.platform ?? undefined}
          />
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
        // Stacked rows say it in their phoneDetail. A long name wraps (the
        // slide beside it would not fit a cut cell).
        omittable: true,
        cell: (row) =>
          row.dashboard ? (
            <span className="flex min-w-0 items-center gap-2.5">
              {row.drawing ? (
                <SlideThumbnail {...row.drawing} size="small" />
              ) : null}
              <span className="min-w-0 break-words">{row.dashboard.name}</span>
            </span>
          ) : (
            <span className="text-ink-muted">{t("noDashboard")}</span>
          ),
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
