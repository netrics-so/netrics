import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { can } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { CardLink } from "@netrics/ui/components/card";
import { CardGrid } from "@netrics/ui/components/card-grid";
import { Icon } from "@netrics/ui/components/icon";
import { Page } from "@netrics/ui/components/page";
import {
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { DashboardCard } from "@/components/build/dashboard-card";
import { teamHref } from "@/lib/admin-links";
import {
  listConnections,
  listDashboards,
  listDevices,
  listProjects,
  loadTemplateInstalls,
} from "@/lib/api";
import { sourcesNeedingAttention, workspacePath } from "@/lib/app-nav";
import {
  addSourceHref,
  dashboardHref,
  dashboardsHref,
  newDashboardHref,
  pairHref,
  screensHref,
  sourcesHref,
} from "@/lib/build-links";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";
import { parseOAuthOutcome } from "@/lib/oauth-connection";
import {
  canExploreDemo,
  getStartedSteps,
  hasDemoSource,
  overviewScreens,
  projectScreens,
  realSourceCount,
  showGetStarted,
  startHrefs,
} from "@/lib/overview";
import { GET_STARTED_COOKIE, parseGetStartedHidden } from "@/lib/preferences";
import {
  activeProjectName,
  inPickerScope,
  navigationQuery,
  projectScope,
} from "@/lib/project-scope";

import { OAuthOutcomeBanner } from "../connections/oauth-outcome";
import {
  dashboardCounts,
  dashboardItems,
  filterDashboards,
} from "../dashboards/dashboard-filters";
import { screenCounts } from "../screens/screen-filters";
import { screenRows } from "../screens/screen-rows";
import { GetStarted } from "./get-started";
import { OverviewFailure, OverviewNotLoaded } from "./overview-failure";
import {
  OverviewScreensTable,
  type OverviewScreen,
} from "./overview-screens-table";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("workspace.home");
  return { title: t("metaTitle") };
}

interface OverviewPageProps {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Query keys of the old all-in-one page that belong to Sources now. */
const SOURCES_QUERY = ["disconnected", "revoked", "keyRemoved"];

/**
 * The first link card's id: where the focus goes when "Get started" is
 * hidden (the card above it leaves).
 */
const SUMMARY_FIRST = "overview-summary-first";

/** How many dashboards "Recently changed" shows. */
const RECENT_DASHBOARDS = 6;

/** A list read, or that it failed: the page shows the rest either way. */
type Read<T> = { ok: true; value: T } | { ok: false };

const settle = <T,>(request: Promise<T>): Promise<Read<T>> =>
  request.then(
    (value): Read<T> => ({ ok: true, value }),
    (): Read<T> => ({ ok: false }),
  );

/** An inline link in running text (the viewer's Team link). */
const TEXT_LINK =
  "rounded-small font-medium text-ink underline underline-offset-2 outline-none focus-visible:focus-ring";

/**
 * The Overview (spec "Overview", the workspace's first page): what the
 * active project shows, where, and whether anything needs a person.
 *
 * Scope: the active project, like every Build and Data page; "All
 * projects" is the workspace. Counts, recent dashboards and sources are
 * the project's; its screens are those that show one of its dashboards
 * (projectScreens). Every figure is counted by the function of the page
 * it links to (dashboardCounts, screenCounts, sourcesNeedingAttention),
 * and a card that reports a problem links to that page's tile for it.
 * Workspace-wide source health stays in the shell (badge and bell): no
 * unscoped read here.
 *
 * Layout: the header (workspace name; project and role as text; New
 * dashboard, and Pair a screen and Add source in its menu; a viewer gets
 * no actions and the hint with its Team link instead); at most one
 * Banner (a sign-in's outcome, else the project's sources that need
 * attention); three link cards (Dashboards, Screens, Sources); then
 * "Recently changed" beside "Screens" from 1280 px, or "Get started"
 * while the project has no dashboard. A list that cannot be read says so
 * in its place with Try again; the rest of the page stays.
 *
 * Every entry point opens the real thing: New dashboard the create
 * flyout, Pair a screen the pair flyout, a screen's row its flyout. Each
 * flyout is URL state of its list page, so the link goes there and Back
 * returns here (deliberate: one flyout, one place).
 */
export default async function OverviewPage({
  params,
  searchParams,
}: OverviewPageProps) {
  const { workspaceId } = await params;
  const query = await searchParams;
  // Links from before the split (a deleted connection's outcome) go on
  // to Sources, where the connections are now.
  if (Object.keys(query).some((key) => SOURCES_QUERY.includes(key))) {
    const forward = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      for (const one of [value ?? []].flat()) {
        forward.append(key, one);
      }
    }
    redirect(`${workspacePath(workspaceId, "sources")}?${forward}`);
  }
  const outcome = parseOAuthOutcome(query.oauth);
  const { forwarded, membership } = await requireMembership(workspaceId);
  const role = membership.role;
  const may = {
    createDashboard: can(role, "dashboards:create"),
    addSource: can(role, "connections:create"),
    viewScreens: can(role, "devices:view"),
    pair: can(role, "devices:manage"),
  };
  const viewer = role === "viewer";
  // The server reads an archived active project back as null ("All").
  const listed = navigationQuery(
    projectScope(membership.activeProjectId, null),
  );

  const [
    locale,
    t,
    roles,
    viewerHint,
    screensT,
    devicesT,
    { projects },
    dashboardsRead,
    installs,
    devicesRead,
    connectionsRead,
    workspaceSourcesRead,
  ] = await Promise.all([
    getLocale(),
    getT("workspace.home"),
    // A role as a name of its own, as in Team's and Settings' header line.
    getT("workspace.team.roleNames"),
    getT("workspace.viewerHint"),
    getT("screens"),
    getT("devices"),
    listProjects(forwarded, workspaceId),
    settle(
      listDashboards(forwarded, workspaceId, {
        ...listed,
        archived: "include",
      }),
    ),
    // Updates are an extra: without them no card says one is waiting.
    loadTemplateInstalls(forwarded, workspaceId),
    may.viewScreens ? settle(listDevices(forwarded, workspaceId)) : null,
    settle(listConnections(forwarded, workspaceId, listed)),
    // "Get started" only: the sources the project's dashboards can read
    // (its own and the unassigned ones) and whether the workspace has
    // demo data (the server adds it unassigned). Under "All projects"
    // the list above is the workspace's already.
    listed.project === "all"
      ? null
      : settle(listConnections(forwarded, workspaceId, { project: "all" })),
  ]);
  const scope = projectScope(membership.activeProjectId, projects);
  const project = activeProjectName(scope, projects);
  const number = new Intl.NumberFormat(locale);

  // Dashboards, as the Dashboards page counts and orders them.
  const items = dashboardsRead.ok
    ? dashboardItems(
        dashboardsRead.value.dashboards,
        installs.installs,
        workspaceId,
      )
    : null;
  const dashboards = items ? dashboardCounts(items) : null;
  const recent = items
    ? filterDashboards(items, "all", "", "changed", locale).slice(
        0,
        RECENT_DASHBOARDS,
      )
    : [];

  // Screens: the project's, as the Screens page counts them. Which
  // dashboards are the project's comes from the dashboards' list, so
  // the screens cannot be told without it.
  const screens: OverviewScreen[] | null =
    devicesRead?.ok && dashboardsRead.ok
      ? screenRows({
          devices: projectScreens(
            devicesRead.value.devices,
            new Set(dashboardsRead.value.dashboards.map(({ id }) => id)),
            scope.active !== null,
          ),
          dashboards: dashboardsRead.value.dashboards,
          shown: new Map(),
          themes: new Map(),
          now: Date.now(),
          t: { screens: screensT, devices: devicesT },
          locale,
        }).flatMap((row) =>
          row.state === "revoked"
            ? []
            : [
                {
                  id: row.id,
                  name: row.name,
                  platform: row.platform,
                  state: row.state,
                  lastSeenAt: row.lastSeenAt,
                  dashboard: row.dashboard,
                  drawing: row.drawing,
                },
              ],
        )
      : null;
  const screenTally = screens ? screenCounts(screens) : null;

  // Sources: the project's, by the rule of the Connected list's tile.
  const sources = connectionsRead.ok ? connectionsRead.value.connections : null;
  const attention = sources ? sourcesNeedingAttention(sources) : 0;

  const pairReason = may.pair ? null : screensT("cannotManage");
  const menuActions: PageActions = [
    {
      label: t("pairScreen"),
      icon: "screen",
      render: <Link href={pairHref(workspaceId)} />,
      ...(pairReason ? { disabled: true, disabledReason: pairReason } : {}),
    },
    may.addSource && {
      label: t("addSource"),
      icon: "plug",
      render: <Link href={addSourceHref(workspaceId)} />,
    },
  ];

  // A list that could not be read: one notice with one Try again, and
  // "Could not load" where each part would be (a card's chip, a
  // section's line).
  const failed =
    items === null || sources === null || (may.viewScreens && screens === null);

  // At most one Banner: a sign-in's outcome wins (OAuthOutcomeBanner,
  // shown once); else how many of the project's sources need attention
  // (what needs a person among the parts that did load); else the notice
  // of what could not be read, with the page's one Try again. When the
  // notice is not the Banner, each failed part carries its own small
  // Try again in its quiet line, so a retry is always in reach.
  const oauthShown = outcome !== null && outcome !== "connected";
  const failureNotice = !oauthShown && attention === 0 && failed;
  const inlineRetry = failed && !failureNotice;
  const banner: ReactNode = oauthShown ? (
    <OAuthOutcomeBanner outcome={outcome} />
  ) : attention > 0 ? (
    <Banner
      tone="warning"
      title={
        project !== null
          ? t("attention.titleInProject", { count: attention, project })
          : t("attention.title", { count: attention })
      }
      action={
        <Button variant="secondary" size="small" asChild>
          <Link href={sourcesHref(workspaceId, { filter: "attention" })}>
            {t("attention.action")}
          </Link>
        </Button>
      }
      data-testid="overview-attention"
    >
      {t("attention.text")}
    </Banner>
  ) : failed ? (
    <OverviewFailure title={t("failed.title")} data-testid="overview-failed" />
  ) : null;

  const failedCard = (label: string, icon: "dashboard" | "screen" | "plug") => (
    <CardLink
      icon={<Icon name={icon} />}
      title={label}
      badges={<StatusChip tone="error">{t("failed.card")}</StatusChip>}
      render={
        <Link
          href={
            icon === "dashboard"
              ? dashboardsHref(workspaceId)
              : icon === "screen"
                ? screensHref(workspaceId)
                : sourcesHref(workspaceId)
          }
        />
      }
      className="h-full"
    />
  );

  const cards = [
    <li key="dashboards" className="min-w-0">
      {dashboards ? (
        <CardLink
          icon={<Icon name="dashboard" />}
          title={t("dashboards.title", { count: dashboards.all })}
          description={t("dashboards.onScreens", {
            count: dashboards.onscreens,
          })}
          badges={
            dashboards.update > 0 ? (
              <StatusChip tone="warning">
                {t("dashboards.updates", { count: dashboards.update })}
              </StatusChip>
            ) : null
          }
          render={
            <Link
              href={dashboardsHref(
                workspaceId,
                dashboards.update > 0 ? { show: "update" } : {},
              )}
            />
          }
          className="h-full"
          id={SUMMARY_FIRST}
          data-testid="overview-dashboards"
        />
      ) : (
        failedCard(t("dashboards.label"), "dashboard")
      )}
    </li>,
    may.viewScreens ? (
      <li key="screens" className="min-w-0">
        {screenTally ? (
          <CardLink
            icon={<Icon name="screen" />}
            title={
              screenTally.all > 0
                ? t("screens.title", {
                    online: number.format(screenTally.online),
                    total: number.format(screenTally.all),
                  })
                : project !== null
                  ? // The workspace may have screens: none shows this project.
                    t("screens.noneInProject", { project })
                  : t("screens.none")
            }
            description={
              project === null
                ? t("screens.inWorkspace")
                : screenTally.all > 0
                  ? t("screens.inProject", { project })
                  : t("screens.noneInProjectText")
            }
            badges={
              screenTally.all === 0 ? null : screenTally.offline > 0 ? (
                <StatusChip tone="error">
                  {t("screens.offline", {
                    count: number.format(screenTally.offline),
                  })}
                </StatusChip>
              ) : (
                <StatusChip tone="ok">{t("screens.allOnline")}</StatusChip>
              )
            }
            render={
              <Link
                href={screensHref(
                  workspaceId,
                  screenTally.offline > 0 ? { show: "offline" } : {},
                )}
              />
            }
            className="h-full"
            data-testid="overview-screens"
          />
        ) : (
          failedCard(t("screens.label"), "screen")
        )}
      </li>
    ) : null,
    <li key="sources" className="min-w-0">
      {sources ? (
        <CardLink
          icon={<Icon name="plug" />}
          title={t("sources.title", { count: sources.length })}
          description={
            project !== null
              ? t("sources.inProject", { project })
              : t("sources.inWorkspace")
          }
          badges={
            sources.length === 0 ? null : attention > 0 ? (
              <StatusChip tone="warning">
                {t("sources.attention", { count: number.format(attention) })}
              </StatusChip>
            ) : (
              <StatusChip tone="ok">{t("sources.allFresh")}</StatusChip>
            )
          }
          render={
            <Link
              href={sourcesHref(
                workspaceId,
                attention > 0 ? { filter: "attention" } : {},
              )}
            />
          }
          className="h-full"
          data-testid="overview-sources"
        />
      ) : (
        failedCard(t("sources.label"), "plug")
      )}
    </li>,
  ].filter((card) => card !== null);

  // "Get started" (spec "The first run, as one path"): its steps from
  // what the project has, so every member and every browser sees the
  // same; only Hide is this browser's (a cookie, read here so a hidden
  // card never flashes). Without the dashboards' list there is no card;
  // above a project that has dashboards, only once the sources and the
  // screens are known too (a list that failed is not an open step).
  // Step 1 counts the sources the project's dashboards can read: its own
  // and the unassigned ones, as the pickers offer them (pickerQuery).
  const workspaceSources = workspaceSourcesRead
    ? workspaceSourcesRead.ok
      ? workspaceSourcesRead.value.connections
      : null
    : sources;
  const reachable =
    workspaceSources?.filter((source) =>
      inPickerScope(source.projectId, scope),
    ) ?? null;
  const realSources = reachable ? realSourceCount(reachable) : 0;
  const demoSource = reachable ? hasDemoSource(reachable) : false;
  // The newest: the dashboard changed last, as "Recently changed" leads.
  const newestDashboardId = recent[0]?.id ?? null;
  const steps = dashboards
    ? getStartedSteps({
        realSources,
        demoSource,
        dashboards: dashboards.all,
        screens: screenTally?.all ?? 0,
        can: {
          addSource: may.addSource,
          createDashboard: may.createDashboard,
          pair: may.pair,
        },
        hrefs: startHrefs(workspaceId, {
          realSources,
          newestDashboardId,
        }),
        reasons: {
          source: viewerHint("text"),
          dashboard: viewerHint("text"),
          screen: screensT("cannotManage"),
        },
      })
    : null;
  const known =
    reachable !== null && (!may.viewScreens || screenTally !== null);
  const getStarted =
    steps && dashboards
      ? dashboards.all === 0 || known
        ? showGetStarted({
            steps,
            dashboards: dashboards.all,
            hidden: parseGetStartedHidden(
              (await cookies()).get(GET_STARTED_COOKIE)?.value,
            ).has(workspaceId),
            onScreens: dashboards.onscreens,
          })
        : "none"
      : "none";
  const getStartedCard = steps ? (
    <GetStarted
      workspaceId={workspaceId}
      steps={steps}
      projectName={getStarted === "alone" ? project : null}
      // The old welcome page's "Skip, use demo data", which it offered on
      // its source step only: while step 1 is open (no real source in
      // reach). And only while the workspace has no demo data anywhere:
      // one copy is enough.
      exploreDemo={
        realSources === 0 &&
        canExploreDemo({
          demoSource:
            workspaceSources === null || hasDemoSource(workspaceSources),
          can: {
            addSource: may.addSource,
            createDashboard: may.createDashboard,
          },
        })
      }
      hideable={getStarted === "above"}
      focusAfterHide={SUMMARY_FIRST}
    />
  ) : null;

  // A brand-new workspace (nothing yet, everything read): no row of
  // zeros, the page leads to Get started alone.
  const brandNew =
    getStarted === "alone" &&
    sources?.length === 0 &&
    (screenTally === null ? !may.viewScreens : screenTally.all === 0);

  const sectionLink = (href: string, label: string) => (
    <Button variant="ghost" size="small" asChild>
      <Link href={href}>{label}</Link>
    </Button>
  );

  const description = (
    <>
      {project !== null
        ? t("description", { project, role: roles(role) })
        : t("descriptionAll", { role: roles(role) })}
      {viewer ? (
        <>
          {" "}
          <span role="note">
            {viewerHint("text")}{" "}
            <Link href={teamHref(workspaceId)} className={TEXT_LINK}>
              {viewerHint("team")}
            </Link>
          </span>
        </>
      ) : null}
    </>
  );

  return (
    <Page width="full">
      {viewer ? (
        // A viewer gets no actions: the hint says why, with its Team link.
        <PageHeader title={membership.name} description={description} />
      ) : (
        <PageHeader
          title={membership.name}
          description={description}
          // Every role but the viewer creates dashboards.
          primaryAction={
            <Button icon="plus" asChild>
              <Link
                href={newDashboardHref(workspaceId)}
                data-testid="new-dashboard"
              >
                {t("newDashboard")}
              </Link>
            </Button>
          }
          menuActions={menuActions}
          moreLabel={t("moreActions")}
        />
      )}
      {banner}
      {getStarted === "above" ? getStartedCard : null}
      {brandNew ? null : (
        <ul
          aria-label={t("summaryLabel")}
          className={`m-0 grid list-none gap-3 p-0 ${
            cards.length === 3 ? "compact:grid-cols-3" : "compact:grid-cols-2"
          }`}
        >
          {cards}
        </ul>
      )}
      {inlineRetry && sources === null ? (
        // The sources have no section: their quiet line is under the cards.
        <OverviewNotLoaded
          retry
          text={t("failed.sources")}
          data-testid="overview-sources-failed"
        />
      ) : null}
      {getStarted === "alone" ? (
        getStartedCard
      ) : (
        // Screens first: what the screens show and whether one is down is
        // the page's first question; the recent dashboards beside them
        // from 1280 px, below them on smaller windows.
        <div
          className={
            may.viewScreens
              ? "grid items-start gap-8 wide:grid-cols-2"
              : "grid gap-8"
          }
        >
          {may.viewScreens ? (
            <Section
              title={t("screenList.title")}
              actions={sectionLink(
                screensHref(workspaceId),
                t("screenList.all"),
              )}
            >
              {screens === null ? (
                <OverviewNotLoaded
                  retry={inlineRetry}
                  text={t("failed.card")}
                  data-testid="overview-screens-failed"
                />
              ) : screens.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="m-0 text-sm text-ink-muted">
                    {project !== null
                      ? t("screenList.emptyInProject", { project })
                      : t("screenList.empty")}
                  </p>
                  {pairReason === null ? (
                    <Button variant="secondary" icon="plus" asChild>
                      <Link href={pairHref(workspaceId)}>
                        {t("pairScreen")}
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      icon="plus"
                      disabled
                      disabledReason={pairReason}
                    >
                      {t("pairScreen")}
                    </Button>
                  )}
                </div>
              ) : (
                <OverviewScreensTable
                  workspaceId={workspaceId}
                  rows={overviewScreens(screens, locale)}
                />
              )}
            </Section>
          ) : null}
          <Section
            title={t("recent.title")}
            actions={sectionLink(dashboardsHref(workspaceId), t("recent.all"))}
          >
            {items ? (
              // Two columns on a tablet, as every card grid (owner, 2026-12-20).
              <CardGrid label={t("recent.title")}>
                {recent.map((item) => (
                  <DashboardCard
                    key={item.id}
                    data-testid="dashboard-card"
                    data-dashboard-id={item.id}
                    dashboard={item}
                    href={dashboardHref(workspaceId, item.id)}
                    locale={locale}
                    headingLevel={3}
                  />
                ))}
              </CardGrid>
            ) : (
              <OverviewNotLoaded
                retry={inlineRetry}
                text={t("failed.card")}
                data-testid="overview-dashboards-failed"
              />
            )}
          </Section>
        </div>
      )}
    </Page>
  );
}
