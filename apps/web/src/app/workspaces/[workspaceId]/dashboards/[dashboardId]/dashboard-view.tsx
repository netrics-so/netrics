"use client";
import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { DashboardFilters } from "@/components/studio/shared-filters";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { Dashboard, WorkspaceMetric } from "@netrics/contracts";
import type { DisplayMode } from "@netrics/domain";

import {
  apiErrorMessage,
  deleteDashboard,
  duplicateDashboard,
} from "@/lib/api";
import { useConfirmation } from "@/components/confirm-dialog";
import { ScrollView } from "@/components/scroll/scroll-view";
import { LiveScrollWidget } from "@/components/scroll/scroll-widgets";
import { pickableMetrics } from "@/lib/format-metric";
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
import { useLocale, useT } from "@/lib/i18n/client";

function metricId(metric: WorkspaceMetric) {
  return `${metric.connectionId}|${metric.key}`;
}

/**
 * A dashboard's slides with live data, and what the role may do with it.
 * Every dashboard, tile dashboards included, is edited in the Studio
 * (#223, #225). Two display modes (ADR 0017, section 5): scroll view, a
 * responsive page with every slide as a section (phones and tablets by
 * default), and screen view, the slides on their canvas (desktops).
 */
export function DashboardView({
  workspaceId,
  dashboard: initial,
  metrics,
  connections,
  canEdit,
  canDuplicate,
  canDelete,
  theme,
  timeZone,
  images,
  initialMode = null,
  readOnlyNote = null,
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
  canEdit: boolean;
  canDuplicate: boolean;
  canDelete: boolean;
  /** Tests: the mode to render with, instead of the browser's default. */
  initialMode?: DisplayMode | null;
  /** Why Studio and the other actions are missing, for viewers (#636). */
  readOnlyNote?: ReactNode;
}) {
  const locale = useLocale();
  const t = useT("dashboard");
  const common = useT("common");
  const confirmation = useConfirmation();
  const router = useRouter();
  useServerRefresh();
  const [dashboard, setDashboard] = useState(initial);
  const [filterValues, setFilterValues] = useState<
    Record<string, import("@netrics/domain").DashboardFilterValue>
  >({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const pickable = pickableMetrics(metrics);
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
  const studioHref = `/workspaces/${workspaceId}/dashboards/${dashboard.id}/studio`;

  async function onDuplicate() {
    setPending(true);
    try {
      const copy = await duplicateDashboard(workspaceId, dashboard.id);
      router.push(`/workspaces/${workspaceId}/dashboards/${copy.dashboard.id}`);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      setPending(false);
    }
  }

  async function onDelete() {
    const confirmed = await confirmation.ask({
      title: t("deleteConfirm", { name: dashboard.name }),
      confirm: common("delete"),
      cancel: common("cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    setPending(true);
    try {
      await deleteDashboard(workspaceId, dashboard.id);
      router.push(`/workspaces/${workspaceId}/dashboards`);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      setPending(false);
    }
  }

  const actions = (
    <div className="actions">
      <DisplayModeSwitch mode={mode} onChange={setMode} />
      {canEdit ? (
        <Link href={studioHref}>
          <button type="button" className="primary">
            {t("openStudio")}
          </button>
        </Link>
      ) : null}
      <Link href={`/workspaces/${workspaceId}/dashboards/${dashboard.id}/tv`}>
        <button type="button">{t("tvMode")}</button>
      </Link>
      {canDuplicate ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => void onDuplicate()}
        >
          {t("duplicate")}
        </button>
      ) : null}
      {canDelete ? (
        <button
          type="button"
          className="danger"
          disabled={pending}
          onClick={() => void onDelete()}
        >
          {common("delete")}
        </button>
      ) : null}
      {confirmation.dialog}
    </div>
  );
  const filterBar = (
    <DashboardFilters
      workspaceId={workspaceId}
      valuesFrom={{ dashboardId: dashboard.id }}
      filters={dashboard.settings.dataFilters ?? []}
      values={filterValues}
      onChange={setFilterValues}
    />
  );
  const errorBox = error ? (
    <div className="error" role="alert">
      {error}
    </div>
  ) : null;

  if (widgetCount === 0) {
    return (
      <>
        <div className="dashboard-header">
          <h1>{dashboard.name}</h1>
          {actions}
        </div>
        {readOnlyNote}
        {errorBox}
        <div className="card">
          <p>{t("empty")}</p>
          {pickable.length === 0 ? (
            <p className="muted">
              {t.rich("needsConnection", {
                link: (
                  <Link
                    key="link"
                    href={`/workspaces/${workspaceId}/connections/new`}
                  >
                    {t("addConnection")}
                  </Link>
                ),
              })}
            </p>
          ) : canEdit ? (
            <Link href={studioHref}>
              <button type="button" className="primary">
                {t("openStudio")}
              </button>
            </Link>
          ) : null}
        </div>
      </>
    );
  }

  if (mode === "scroll") {
    return (
      <>
        {readOnlyNote}
        {errorBox}
        {filterBar}
        <DashboardDataProvider
          workspaceId={workspaceId}
          dashboardId={dashboard.id}
          slides={dashboard.slides}
          filters={dashboard.settings.dataFilters ?? []}
          values={filterValues}
        >
          <ScrollView
            name={dashboard.name}
            logoImageId={logoImageId(dashboard.settings)}
            slides={shownSlides}
            tokens={theme.tokens}
            images={env.images}
            toolbar={actions}
            renderWidget={(widget, size) => (
              <LiveScrollWidget widget={widget} env={env} size={size} />
            )}
          />
        </DashboardDataProvider>
      </>
    );
  }

  return (
    <>
      <div className="dashboard-header">
        <h1>{dashboard.name}</h1>
        {actions}
      </div>
      {readOnlyNote}
      {errorBox}
      {filterBar}
      {mode === "screen" ? (
        <DashboardDataProvider
          workspaceId={workspaceId}
          dashboardId={dashboard.id}
          slides={dashboard.slides}
          filters={dashboard.settings.dataFilters ?? []}
          values={filterValues}
        >
          <SlideViewer
            dashboard={{ ...dashboard, slides: shownSlides }}
            tokens={theme.tokens}
            env={env}
          />
        </DashboardDataProvider>
      ) : (
        // Until the browser's default is known (after mount).
        <div className="display-mode-pending" aria-busy="true" />
      )}
    </>
  );
}
