"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { CardGrid } from "@netrics/ui/components/card-grid";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Select } from "@netrics/ui/components/select";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import { DashboardCard } from "@/components/build/dashboard-card";
import { ShowOnScreensFlyout } from "@/components/build/show-on-screens-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { HashRedirect } from "@/components/page/hash-redirect";
import { ShallowLink } from "@/components/page/shallow-link";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useListQuery } from "@/components/page/use-list-query";
import { workspacePath } from "@/lib/app-nav";
import {
  appPortfolioHref,
  dashboardHref,
  developerPortfolioHref,
  newDashboardHref,
  type NewDashboardChoice,
} from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";

import { CreateDashboardForm } from "../create-dashboard-form";
import {
  DASHBOARD_SHOWS,
  DASHBOARD_SORTS,
  dashboardCounts,
  dashboardQueryParams,
  filterDashboards,
  parseDashboardQuery,
  type DashboardItem,
  type DashboardShow,
} from "./dashboard-filters";
import { useDashboardActions } from "./use-dashboard-actions";

/*
 * The Dashboards list's client parts (spec "Dashboards", the card grid
 * page): the header with the count, the active project and New
 * dashboard; the filter tiles (All, On screens, Not shown, and Update
 * available and Archived while any exists); the toolbar with the search,
 * "Sort by" and the count; the grid of DashboardCards with their menus;
 * the projects line under it; and the create flyout. The server page
 * loads the list whole, so tiles, search and order run here. The tiles
 * count the whole list (the Build area's rule); the toolbar's count says
 * what the search leaves.
 *
 * Tile, search and order are URL state written in place (useListQuery,
 * `?show=&q=&sort=`, each replacing the entry). New dashboard opens the
 * create flyout as URL state (useFlyoutParam, `?new=blank|overview|brand`;
 * the old `#new-dashboard` is replaced by `?new=blank` after load). Until
 * Task 14 the flyout holds the existing CreateDashboardForm as it is.
 *
 * A card's actions live in its menu, each only for a role that may use
 * it (Open in Studio, Show on screens, TV mode, Review update, Duplicate,
 * Delete); an archived original's menu only switches back. After a
 * delete the focus moves to the next card's link (or the previous one),
 * else to New dashboard.
 *
 * Show on screens opens its flyout as URL state too (`?onscreens=<id>`,
 * ShowOnScreensFlyout), for a role with `devices:manage`; an unknown or
 * archived dashboard, or a role without it, opens nothing and is told.
 * After a save the page's chips are read again.
 */

const TILE_TONES: Record<DashboardShow, StatTileTone> = {
  all: "default",
  onscreens: "ok",
  notshown: "default",
  update: "warning",
  archived: "default",
};

const NEW_CHOICES: readonly NewDashboardChoice[] = [
  "blank",
  "overview",
  "brand",
];

/** The test id of the header's New dashboard (the focus goes there last). */
const NEW_DASHBOARD = "new-dashboard";

/** The link of card `next`, else the header's New dashboard. */
function focusTargetAfterDelete(next: string | null): HTMLElement | null {
  const card = next
    ? document.querySelector(`[data-dashboard-id="${CSS.escape(next)}"]`)
    : null;
  const link = card?.querySelector<HTMLElement>("a[href]");
  // The header's copy or the pinned bar's, whichever can be reached now.
  const fallback = [
    ...document.querySelectorAll<HTMLElement>(
      `[data-testid="${NEW_DASHBOARD}"]`,
    ),
  ].find((button) => !button.closest("[inert]"));
  return link ?? fallback ?? null;
}

export type DashboardsGridProps = {
  workspaceId: string;
  /** The project's dashboards, archived originals included. */
  items: DashboardItem[];
  /** The active project, where a new dashboard starts; null: All projects. */
  projectId?: string | null;
  /** Its name, for the header and the empty state. */
  projectName: string | null;
  /** Under All projects with no dashboards: those archived projects hide (#640). */
  hiddenInArchived: number;
  can: {
    create: boolean;
    edit: boolean;
    remove: boolean;
    /** Choose the screens that show a dashboard (`devices:manage`). */
    screens: boolean;
  };
  /** Why New dashboard is disabled; null when the role may create. */
  createReason: string | null;
  /** The workspace's projects, for the line under the grid. */
  projects: { active: number; archived: number };
  /**
   * The template installs could not be read: no dashboard says whether
   * an update concerns it, and the page says so.
   */
  installsFailed?: boolean;
};

export function DashboardsGrid({
  workspaceId,
  items,
  projectId = null,
  projectName,
  hiddenInArchived,
  can,
  createReason,
  projects,
  installsFailed = false,
}: DashboardsGridProps) {
  const t = useT("dashboardsPage");
  const updatesT = useT("storeUpdate");
  const storesT = useT("storeTemplate");
  const developerT = useT("developerTemplate");
  const common = useT("common");
  const screensT = useT("showOnScreens");
  const locale = useLocale();
  const router = useRouter();
  const actions = useDashboardActions(workspaceId);

  const { query, change, type } = useListQuery(
    (params) =>
      parseDashboardQuery({
        show: params.get("show") ?? undefined,
        sort: params.get("sort") ?? undefined,
        q: params.get("q") ?? undefined,
      }),
    dashboardQueryParams,
  );
  const rawNew = useSearchParams().get("new");
  const flyout = useFlyoutParam("new", {
    valid: (value) =>
      can.create && (NEW_CHOICES as readonly string[]).includes(value),
    invalidNotice:
      !can.create &&
      createReason &&
      (NEW_CHOICES as readonly (string | null)[]).includes(rawNew)
        ? createReason
        : t("newGone"),
  });

  const onScreens = useFlyoutParam("onscreens", {
    valid: (id) =>
      can.screens &&
      items.some((entry) => entry.id === id && entry.archivedAt === null),
    invalidNotice: can.screens ? screensT("notFound") : screensT("noAccess"),
  });
  const onScreensOf = onScreens.value
    ? (items.find((entry) => entry.id === onScreens.value) ?? null)
    : null;

  const counts = useMemo(() => dashboardCounts(items), [items]);
  const tiles = DASHBOARD_SHOWS.filter(
    (tile) => (tile !== "update" && tile !== "archived") || counts[tile] > 0,
  );
  // Update and Archived only while one exists: else the URL's is All.
  const show: DashboardShow = tiles.includes(query.show) ? query.show : "all";
  const q = useDeferredValue(query.q);
  const shown = useMemo(
    () => filterDashboards(items, show, q, query.sort, locale),
    [items, show, q, query.sort, locale],
  );
  const number = new Intl.NumberFormat(locale);
  const filtered = show !== "all" || q.trim() !== "";
  const hasDashboards = counts.all + counts.archived > 0;

  // A tile, order or search the page does not offer (`?show=nope`,
  // `?show=archived` without archived dashboards): shown as the default
  // and written away in place, so the URL says what the page shows.
  const params = useSearchParams();
  const canonical = dashboardQueryParams({ ...query, show });
  const stale =
    (params.get("show") ?? null) !== canonical.show ||
    (params.get("sort") ?? null) !== canonical.sort;
  // Only when the URL is stale; `change` replaces the entry.
  const latest = useRef({ query, show, change });
  latest.current = { query, show, change };
  useEffect(() => {
    if (!stale) return;
    const { query: now, show: shownTile, change: write } = latest.current;
    write({ ...now, show: shownTile });
  }, [stale]);

  // After a delete: once the card is gone and the question has given the
  // focus back, the next card's link, the one before, or New dashboard.
  const moveFocusAfter = useFocusAfterRemoval(
    items,
    (entry) => entry.id,
    focusTargetAfterDelete,
  );

  async function remove(entry: DashboardItem) {
    const at = shown.findIndex((other) => other.id === entry.id);
    const next = shown[at + 1] ?? shown[at - 1] ?? null;
    if (await actions.remove(entry)) moveFocusAfter(entry.id, next?.id ?? null);
  }

  const newDashboard = (testId?: string) =>
    can.create ? (
      <Button icon="plus" asChild>
        <ShallowLink href={flyout.href("blank")} data-testid={testId}>
          {t("newDashboard")}
        </ShallowLink>
      </Button>
    ) : (
      <Button
        icon="plus"
        disabled
        data-testid={testId}
        {...(createReason ? { disabledReason: createReason } : {})}
      >
        {t("newDashboard")}
      </Button>
    );

  function menuOf(entry: DashboardItem): ReactNode | undefined {
    const href = dashboardHref(workspaceId, entry.id);
    // An archived dashboard: opened read-only (its card has no link), and
    // back to its update when one names it (the old archived section's
    // "Switch back").
    if (entry.archivedAt !== null)
      return (
        <>
          <DropdownMenuItem icon="show" render={<Link href={href} />}>
            {t("menu.open")}
          </DropdownMenuItem>
          {can.edit && entry.updateHref ? (
            <DropdownMenuItem
              icon="refresh"
              render={<Link href={entry.updateHref} />}
            >
              {t("menu.switchBack")}
            </DropdownMenuItem>
          ) : null}
        </>
      );
    return (
      <>
        {can.edit ? (
          <DropdownMenuItem
            icon="pencil"
            render={<Link href={`${href}/studio`} />}
          >
            {t("menu.studio")}
          </DropdownMenuItem>
        ) : null}
        {can.screens ? (
          <DropdownMenuItem
            icon="screen"
            // The list's tile, search and order stay behind the flyout.
            render={<ShallowLink href={onScreens.href(entry.id)} />}
          >
            {t("menu.screens")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem icon="show" render={<Link href={`${href}/tv`} />}>
          {t("menu.tv")}
        </DropdownMenuItem>
        {can.edit && entry.update !== null && entry.updateHref ? (
          <DropdownMenuItem
            icon="refresh"
            render={<Link href={entry.updateHref} />}
          >
            {t("menu.review")}
          </DropdownMenuItem>
        ) : null}
        {can.create ? (
          <DropdownMenuItem
            icon="copy"
            onClick={() => void actions.duplicate(entry)}
          >
            {t("menu.duplicate")}
          </DropdownMenuItem>
        ) : null}
        {can.remove ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              icon="trash"
              tone="danger"
              onClick={() => void remove(entry)}
            >
              {t("menu.delete")}
            </DropdownMenuItem>
          </>
        ) : null}
      </>
    );
  }

  // No dashboard but archived ones: All is the real empty state, with the
  // Archived tile still offered above it.
  const empty =
    counts.all === 0 && show === "all" ? (
      projectName !== null ? (
        <EmptyState
          icon="dashboard"
          title={t("emptyProject.title", { project: projectName })}
          description={
            can.create ? t("emptyProject.text") : t("emptyProject.readOnly")
          }
          {...(can.create ? { action: newDashboard() } : {})}
        />
      ) : (
        <EmptyState
          icon="dashboard"
          title={t("empty.title")}
          description={
            hiddenInArchived > 0
              ? t("empty.hiddenInArchived", { count: hiddenInArchived })
              : can.create
                ? t("empty.text")
                : t("empty.readOnly")
          }
          {...(can.create ? { action: newDashboard() } : {})}
        />
      )
    ) : (
      <EmptyState
        icon="search"
        title={t("filteredTitle")}
        description={t("filteredDescription")}
        action={
          <Button
            variant="secondary"
            onClick={() => change({ ...query, show: "all", q: "" })}
          >
            {t("clearFilters")}
          </Button>
        }
      />
    );

  return (
    <>
      {/* The old hash of the palette and the Overview: the flyout's URL. */}
      <HashRedirect map={{ "#new-dashboard": newDashboardHref(workspaceId) }} />
      <PageHeader
        title={t("list")}
        description={
          projectName !== null
            ? t("descriptionInProject", {
                count: counts.all,
                project: projectName,
              })
            : t("description", { count: counts.all })
        }
        primaryAction={newDashboard(NEW_DASHBOARD)}
        // Interim (plan Task 13 review, I2): the two template pages the
        // old templates row linked. Task 21 replaces both with "Browse
        // templates", which opens its Templates index.
        menuActions={[
          {
            label: storesT("title"),
            icon: "template",
            render: <Link href={appPortfolioHref(workspaceId)} />,
          },
          {
            label: developerT("title"),
            icon: "template",
            render: <Link href={developerPortfolioHref(workspaceId)} />,
          },
        ]}
        moreLabel={t("moreActions")}
      />
      {installsFailed ? (
        <Banner
          tone="warning"
          title={t("installsFailed.title")}
          data-testid="installs-failed"
        >
          {t("installsFailed.text")}
        </Banner>
      ) : null}
      {hasDashboards ? (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {tiles.map((tile) => (
              <StatTile
                key={tile}
                label={t(`tiles.${tile}`)}
                value={number.format(counts[tile])}
                description={t(`tileDescriptions.${tile}`)}
                tone={TILE_TONES[tile]}
                pressed={show === tile}
                // A single choice: pressing the chosen tile again is All.
                onPressedChange={(on) =>
                  change({ ...query, show: on ? tile : "all" })
                }
              />
            ))}
          </StatTileGroup>
          <Toolbar
            label={t("toolbarLabel")}
            search={{
              value: query.q,
              onValueChange: (next) => type({ ...query, q: next }),
              label: t("searchLabel"),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            filters={
              <div className="w-48 max-w-full">
                <Select
                  aria-label={t("sortLabel")}
                  value={query.sort}
                  onValueChange={(next) =>
                    change({
                      ...query,
                      sort: parseDashboardQuery({ sort: next ?? undefined })
                        .sort,
                    })
                  }
                  options={DASHBOARD_SORTS.map((sort) => ({
                    value: sort,
                    label: t(`sort.${sort}`),
                  }))}
                />
              </div>
            }
            count={
              filtered
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(
                      show === "archived" ? counts.archived : counts.all,
                    ),
                  })
                : t("count", { count: counts.all })
            }
          />
        </>
      ) : null}
      {/* Two columns on a tablet, as every card grid (owner, 2026-12-20). */}
      <CardGrid label={t("list")} minColumnWidth="small" empty={empty}>
        {shown.map((entry) => {
          const menu = menuOf(entry);
          return (
            <DashboardCard
              key={entry.id}
              data-testid="dashboard-card"
              data-dashboard-id={entry.id}
              dashboard={entry}
              href={dashboardHref(workspaceId, entry.id)}
              locale={locale}
              headingLevel={3}
              menu={menu}
              menuLabel={t("menuLabel", { name: entry.name })}
              {...(entry.archivedAt !== null
                ? {
                    disabled: true,
                    disabledReason:
                      entry.archivedAs === "original"
                        ? updatesT("studioArchived")
                        : entry.archivedAs === "copy"
                          ? updatesT("studioArchivedCopy")
                          : t("card.archivedOther"),
                  }
                : {})}
            />
          );
        })}
      </CardGrid>
      <p className="m-0 text-[13px] leading-[18px] text-ink-muted">
        {t("projects.overview", {
          active: projects.active,
          archived: projects.archived,
        })}{" "}
        <Link
          href={workspacePath(workspaceId, "settings/projects")}
          className="rounded-small font-medium text-ink underline underline-offset-2 outline-none focus-visible:focus-ring"
        >
          {t("projects.summary")}
        </Link>
      </p>

      <GuardedFlyout
        open={flyout.value !== null}
        onOpenChange={(open) => (open ? undefined : flyout.close())}
        title={t("newDashboard")}
        closeLabel={common("close")}
        footer={
          <Button variant="secondary" onClick={() => flyout.close()}>
            {common("cancel")}
          </Button>
        }
      >
        {flyout.value !== null ? (
          <CreateDashboardForm
            key={flyout.value}
            workspaceId={workspaceId}
            initialChoice={flyout.value as NewDashboardChoice}
            projectId={projectId}
          />
        ) : null}
      </GuardedFlyout>
      <ShowOnScreensFlyout
        workspaceId={workspaceId}
        dashboard={
          onScreensOf ? { id: onScreensOf.id, name: onScreensOf.name } : null
        }
        onOpenChange={(open) => (open ? undefined : onScreens.close())}
        onSaved={() => router.refresh()}
      />
      {actions.dialog}
    </>
  );
}

/**
 * The Dashboards list while it loads, shaped like the page so nothing
 * jumps when it arrives: the tiles without figures, the toolbar and
 * skeleton cards in the same grid.
 */
export function DashboardsGridSkeleton() {
  const t = useT("dashboardsPage");
  return (
    <>
      <StatTileGroup
        label={t("tilesLabel")}
        // The loaded group's shape on a phone (its tiles are filters).
        phoneLayout="compact"
        aria-busy="true"
      >
        {(["all", "onscreens", "notshown"] as const).map((tile) => (
          <StatTile
            key={tile}
            label={t(`tiles.${tile}`)}
            value="–"
            description={t(`tileDescriptions.${tile}`)}
            tone={TILE_TONES[tile]}
          />
        ))}
      </StatTileGroup>
      <Toolbar
        label={t("toolbarLabel")}
        search={{
          value: "",
          onValueChange: () => {},
          label: t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        actions={<Spinner label={t("loading")} />}
      />
      <CardGrid label={t("list")} minColumnWidth="small" loading>
        {[]}
      </CardGrid>
    </>
  );
}
