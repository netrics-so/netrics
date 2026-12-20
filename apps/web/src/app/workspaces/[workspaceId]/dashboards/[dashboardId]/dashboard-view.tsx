"use client";

import { Button } from "@netrics/ui/components/button";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Skeleton } from "@netrics/ui/components/skeleton";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { Dashboard, WorkspaceMetric } from "@netrics/contracts";
import type { DashboardFilterValue, DisplayMode } from "@netrics/domain";

import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { DashboardFilters } from "@/components/studio/shared-filters";
import { ScrollView } from "@/components/scroll/scroll-view";
import { LiveScrollWidget } from "@/components/scroll/scroll-widgets";
import { workspacePath } from "@/lib/app-nav";
import { dashboardHref } from "@/lib/build-links";
import { pickableMetrics } from "@/lib/format-metric";
import { useT } from "@/lib/i18n/client";
import type { ResolvedTheme } from "@/lib/studio-theme";
import {
  logoImageId,
  scopedSlide,
  type StudioEnv,
  type StudioImage,
} from "@/lib/studio-widgets";

import { DisplayModeSwitch, useDisplayMode } from "./display-mode-switch";
import type { TileConnection } from "./metric-tile";
import { SlideViewer } from "./slide-viewer";
import { useServerRefresh } from "./use-server-refresh";

function metricId(metric: WorkspaceMetric) {
  return `${metric.connectionId}|${metric.key}`;
}

/**
 * The body of the dashboard page under its header (spec "Dashboard"): a
 * dashboard's slides with live data, every dashboard, tile dashboards
 * included, edited in the Studio (#223, #225). Two display modes (ADR
 * 0017, section 5), chosen in a row of their own: scroll view, a
 * responsive page with every slide as a section (phones and tablets by
 * default), and screen view, the slides on their canvas (desktops). Under
 * it the shared filter bar, then the surface. The surfaces (ScrollView,
 * SlideViewer, DashboardFilters) are drawn by tv.css as they are; the
 * scroll view comes without its toolbar and announces its name one level
 * below the page's <h1> (`headingLevel={2}`).
 *
 * A dashboard without widgets is an EmptyState: Open in Studio for who
 * may edit it, Add source when the workspace has nothing to show yet.
 * Until the browser's default mode is known, the body is a busy 16:9
 * skeleton.
 */
export function DashboardView({
  workspaceId,
  dashboard: initial,
  metrics,
  connections,
  canEdit,
  canAddSource,
  archived = false,
  theme,
  timeZone,
  images,
  initialMode = null,
}: {
  workspaceId: string;
  dashboard: Dashboard;
  metrics: WorkspaceMetric[];
  connections: Record<string, TileConnection>;
  /** The dashboard's theme, resolved on the server (#216). */
  theme: ResolvedTheme;
  /** The workspace's time zone, for clocks and chart labels. */
  timeZone: string;
  /** The workspace images the slides show (#217). */
  images: StudioImage[];
  /** Open in Studio, in the empty state (not for an archived one). */
  canEdit: boolean;
  /** Add source, in the empty state of a workspace without data. */
  canAddSource: boolean;
  /** An archived dashboard: its empty state says it is read-only. */
  archived?: boolean;
  /** Tests: the mode to render with, instead of the browser's default. */
  initialMode?: DisplayMode | null;
}) {
  const t = useT("dashboard");
  const list = useT("dashboardsPage");
  useServerRefresh();
  const [dashboard, setDashboard] = useState(initial);
  const [filterValues, setFilterValues] = useState<
    Record<string, DashboardFilterValue>
  >({});
  const [mode, setMode] = useDisplayMode(initialMode);

  // Follow the server's copy when it changes (refreshed every minute), so
  // changes saved elsewhere show up.
  useEffect(() => {
    setDashboard(initial);
  }, [initial]);

  // As screens show them: widgets follow their slide's scope (#707).
  const shownSlides = useMemo(
    () =>
      dashboard.slides.map((slide) =>
        scopedSlide(slide, dashboard.productApps),
      ),
    [dashboard.slides, dashboard.productApps],
  );
  const metricsById = useMemo(
    () => new Map(metrics.map((metric) => [metricId(metric), metric])),
    [metrics],
  );
  const env: StudioEnv = useMemo(
    () => ({
      workspaceId,
      // Saved widgets are read by id, as saved (#1015).
      dashboardId: dashboard.id,
      dataFilters: dashboard.settings.dataFilters ?? [],
      filterValues,
      onFilterValue: (filterId, value) =>
        setFilterValues((values) => {
          const { [filterId]: _previous, ...rest } = values;
          return value === undefined ? rest : { ...rest, [filterId]: value };
        }),
      timeZone,
      fontScale: theme.tokens.fontScale,
      showHeader: dashboard.settings.showHeader,
      metrics: metricsById,
      connections,
      images: new Map(images.map((image) => [image.id, image])),
    }),
    [
      workspaceId,
      dashboard.id,
      timeZone,
      theme.tokens.fontScale,
      dashboard.settings.showHeader,
      dashboard.settings.dataFilters,
      filterValues,
      metricsById,
      connections,
      images,
    ],
  );
  const widgetCount = dashboard.slides.reduce(
    (sum, slide) => sum + slide.widgets.length,
    0,
  );

  if (widgetCount === 0) {
    // Nothing a widget could show yet: the way to data comes first, for
    // who may add a source; a role that may not is told what it can do,
    // and an archived dashboard why it is read-only.
    const addSource =
      !archived && canAddSource && pickableMetrics(metrics).length === 0;
    return (
      <EmptyState
        icon="dashboard"
        title={t("emptyTitle")}
        description={
          archived
            ? t("emptyArchived")
            : addSource
              ? t("emptyNeedsSource")
              : canEdit
                ? t("emptyText")
                : t("emptyReadOnly")
        }
        {...(addSource
          ? {
              action: (
                <Button icon="plus" asChild>
                  <Link href={workspacePath(workspaceId, "connections/new")}>
                    {t("addSource")}
                  </Link>
                </Button>
              ),
            }
          : canEdit
            ? {
                action: (
                  <Button icon="pencil" asChild>
                    <Link
                      href={`${dashboardHref(workspaceId, dashboard.id)}/studio`}
                    >
                      {list("menu.studio")}
                    </Link>
                  </Button>
                ),
              }
            : {})}
      />
    );
  }

  // The surface, drawn by tv.css: one element the page's tests and visual
  // states can find (and mask) without its classes.
  const data = (surface: ReactNode) => (
    <div data-testid="dashboard-surface" className="min-w-0">
      <DashboardDataProvider
        workspaceId={workspaceId}
        dashboardId={dashboard.id}
        slides={dashboard.slides}
        filters={dashboard.settings.dataFilters ?? []}
        values={filterValues}
      >
        {surface}
      </DashboardDataProvider>
    </div>
  );

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <DisplayModeSwitch mode={mode} onChange={setMode} />
      </div>
      {(dashboard.settings.dataFilters ?? []).length > 0 ? (
        // The shared filter bar, drawn by tv.css like the surface (its
        // contrast, phone wrapping and inset: #1302).
        <div data-testid="dashboard-filters" className="min-w-0">
          <DashboardFilters
            workspaceId={workspaceId}
            valuesFrom={{ dashboardId: dashboard.id }}
            filters={dashboard.settings.dataFilters ?? []}
            values={filterValues}
            onChange={setFilterValues}
          />
        </div>
      ) : null}
      {mode === "scroll" ? (
        data(
          <ScrollView
            name={dashboard.name}
            logoImageId={logoImageId(dashboard.settings)}
            slides={shownSlides}
            tokens={theme.tokens}
            images={env.images}
            headingLevel={2}
            renderWidget={(widget, size) => (
              <LiveScrollWidget widget={widget} env={env} size={size} />
            )}
          />,
        )
      ) : mode === "screen" ? (
        data(
          <SlideViewer
            dashboard={{ ...dashboard, slides: shownSlides }}
            tokens={theme.tokens}
            env={env}
          />,
        )
      ) : (
        // Until the browser's default is known (after mount).
        <div aria-busy="true" data-testid="display-mode-pending">
          <Skeleton className="aspect-video h-auto rounded-card" />
        </div>
      )}
    </>
  );
}
