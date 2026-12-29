import type { ReactElement, ReactNode } from "react";

import { can } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import { cn } from "@netrics/ui/lib/cn";
import Link from "next/link";

import { RelativeTime } from "@/components/page/relative-time";
import { appPortfolioHref } from "@/lib/build-links";
import { listObservations } from "@/lib/api";
import { formatReportingDay } from "@/lib/app-store-analytics";
import { appleAdsConnectionAccount } from "@/lib/apple-ads";
import { displayHealth } from "@/lib/connection-health";
import { getConnectionDataSources } from "@/lib/data-api";
import { getT } from "@/lib/i18n/server";
import { providerName } from "@/lib/oauth-connection";
import { intervalLabel } from "@/lib/relative-time";
import {
  APP_STORE_CONNECT_DOCS_URL,
  APPLE_ADS_DOCS_URL,
  latestReportingDay,
} from "@/lib/signed-key";
import { requireSession } from "@/lib/session";

import { RateLimitText } from "../../../rate-limit-text";
import { connectionTabHref } from "../anchor-tabs";
import { ConnectionFreshness } from "../connection-freshness";
import { connectorAccessNote, HETZNER_CLOUD_DOCS_URL } from "../connector-note";
import { type ConnectionPageData } from "../load-connection";
import { rowsFigure } from "./overview-figures";
import { RecentRuns } from "./recent-runs";

const SEARCH_CONSOLE_DOCS_URL =
  "https://github.com/netrics-so/netrics/blob/main/docs/connectors/google-search-console.md";

/** How many runs Overview lists; the Sync tab has all of them. */
const RECENT_RUNS = 5;

/** A link to a connector's documentation, in a new tab. */
function DocsLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="rounded-small font-medium text-ink underline underline-offset-2 outline-none focus-visible:focus-ring"
    >
      {children}
    </a>
  );
}

/** A paragraph of a card's explanations. */
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
      {children}
    </p>
  );
}

/**
 * The connection page's Overview (plan Task 13): an App dashboard offer
 * for the stores, four tiles (last successful sync, rows, interval, next
 * sync), the account's state, the data's freshness, what to know about
 * the source, and the newest runs with a link to all of them on the
 * Sync tab. A viewer sees counts, never data values.
 */
export async function OverviewTab({
  data,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, detail, connector, role, locale, workspaceId } = data;
  const customApi = connection.customApi;
  const { forwarded } = await requireSession();
  const [t, d, health, ads, stores, formats] = await Promise.all([
    getT("sources.connectionPage"),
    getT("connections.detail"),
    getT("health"),
    getT("connections.appleAds"),
    getT("storeTemplate"),
    getT("formats.nextSync"),
  ]);

  // Rows: what the datasets hold, for a role that may see them; else
  // what the newest successful run wrote (rowsFigure).
  const hasDatasets = (connector?.datasetsCount ?? 0) > 0 || customApi !== null;
  const datasets =
    hasDatasets && can(role, "data:preview")
      ? (
          await getConnectionDataSources(
            workspaceId,
            connection.id,
            forwarded,
          ).catch(() => [])
        ).filter((source) => source.kind === "source")
      : [];
  const numbers = new Intl.NumberFormat(locale);
  const figure = rowsFigure(datasets, detail.syncRuns);
  const rows =
    figure.kind === "datasets"
      ? {
          value: numbers.format(figure.total),
          description: t("tiles.rowsInDatasets", { count: figure.datasets }),
        }
      : {
          value: figure.written === null ? "—" : numbers.format(figure.written),
          description: t("tiles.rowsLastRun"),
        };

  const interval = intervalLabel(connection.state.pollIntervalSeconds, locale);
  // Where the interval comes from, under it.
  const intervalSource = connection.syncInterval
    ? t(
        connection.syncInterval.chosenSeconds === null
          ? "tiles.intervalDefault"
          : connection.syncInterval.belowMinimum
            ? "tiles.intervalRaised"
            : "tiles.intervalChosen",
      )
    : undefined;
  // The scheduler skips a connection whose sign-in fails: "Paused", and
  // until when under it.
  const pausedUntil =
    connection.state.authState === "needs_reauthorization"
      ? formats("pausedReconnect")
      : connection.state.authState === "auth_failed"
        ? formats("pausedCredentials")
        : null;

  // Observations are data values (#1015): editors and up. Read for the
  // App Store's latest reporting day and the apps' names of the
  // freshness entries reported per app (ADR 0025).
  const perResource = detail.freshness.some((stream) =>
    stream.entries.some((entry) => entry.resource !== null),
  );
  const observations =
    data.canReadData && (data.appStore || perResource)
      ? (
          await listObservations(forwarded, workspaceId, connection.id, {
            limit: 100,
          })
        ).observations
      : [];
  const appStoreDay = data.appStore ? latestReportingDay(observations) : null;

  const oauth = connection.oauth;
  const rateLimitedUntil = connection.state.rateLimitedUntil ?? null;
  const account: KeyValueItem[] = [
    // How it is doing, apart from whether the provider accepts its
    // sign-in: an outage is not an authentication state.
    {
      id: "status",
      term: d("status"),
      value: health(`states.${displayHealth(connection.state)}`),
    },
    {
      id: "sign-in",
      term: d("signIn"),
      value: d(
        `signInStates.${
          connection.state.authState === "outage"
            ? "ok"
            : connection.state.authState
        }`,
      ),
    },
    ...(rateLimitedUntil
      ? [
          {
            id: "rate-limit",
            term: d("rateLimit"),
            value: (
              <RateLimitText
                rateLimitedUntil={rateLimitedUntil}
                connectorName={connection.connectorName}
              />
            ),
          },
        ]
      : []),
    {
      id: "failures",
      term: d("consecutiveFailures"),
      value: numbers.format(connection.state.consecutiveFailures),
    },
    oauth
      ? {
          id: "provider",
          term: d("providerAccount", {
            provider: providerName(oauth.provider),
          }),
          value: oauth.accountEmail
            ? d("connectedAs", { email: oauth.accountEmail })
            : d("connected"),
        }
      : {
          id: "credentials",
          term: d("credentials"),
          value: connection.hasCredentials
            ? d("credentialsStored")
            : d("credentialsNone"),
        },
  ];

  // What to know about the source: one card, its facts and notes.
  const adAccount = data.appleAds
    ? appleAdsConnectionAccount(connection.config)
    : null;
  const accessNote = connectorAccessNote(connection.connectorId);
  const aboutFacts: KeyValueItem[] = [
    ...(adAccount
      ? [
          {
            id: "ad-account",
            term: ads("adAccount"),
            value: adAccount.id
              ? `${adAccount.name ?? ads("unknown")} · ${adAccount.id}`
              : (adAccount.name ?? ads("unknown")),
          },
          {
            id: "currency",
            term: ads("currency"),
            value: adAccount.currency ?? ads("unknown"),
          },
          {
            id: "time-zone",
            term: ads("timeZone"),
            value: adAccount.timeZone ?? ads("unknown"),
          },
        ]
      : []),
    ...(data.appStore && data.canReadData
      ? [
          {
            id: "reporting-day",
            term: d("latestReportingDay"),
            value: appStoreDay
              ? formatReportingDay(appStoreDay, locale)
              : d("noneYet"),
          },
        ]
      : []),
  ];
  const aboutNotes: ReactNode[] = [];
  let docs: string | null = null;
  if (adAccount) {
    if (adAccount.timeZone)
      aboutNotes.push(
        [
          ads("daysLabel", { timeZone: adAccount.timeZone }),
          adAccount.currency
            ? ads("currencyNote", { currency: adAccount.currency })
            : null,
          ads("compareHint"),
        ]
          .filter(Boolean)
          .join(" "),
      );
    aboutNotes.push(ads("timing"));
    docs = APPLE_ADS_DOCS_URL;
  }
  if (data.appStore) {
    aboutNotes.push(d("appStoreTiming"));
    docs = APP_STORE_CONNECT_DOCS_URL;
  }
  if (accessNote) {
    aboutNotes.push(d(accessNote));
    docs = HETZNER_CLOUD_DOCS_URL;
  }
  if (data.searchConsole) {
    aboutNotes.push(d("searchConsoleTiming"), d("searchConsolePrivacy"));
    docs = SEARCH_CONSOLE_DOCS_URL;
  }

  const about = aboutFacts.length > 0 || aboutNotes.length > 0;

  // The resources' names for the freshness entries reported per app:
  // the selection's first, so viewers (no observations) get them too.
  const resourceNames: Record<string, string> = Object.fromEntries([
    ...(detail.resourceSelection ?? []).flatMap((resource) =>
      resource.name ? [[resource.id, resource.name]] : [],
    ),
    ...observations.flatMap((observation) =>
      observation.resourceName && observation.dimensions.resource
        ? [[observation.dimensions.resource, observation.resourceName]]
        : [],
    ),
  ]);

  const storeOffer =
    !connection.setupPending &&
    data.storeConnection &&
    can(role, "dashboards:create") &&
    can(role, "data:publish");

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {storeOffer ? (
        <Card
          title={stores("title")}
          description={stores("subtitle")}
          headingLevel={2}
          actions={
            <Button icon="dashboard" asChild>
              <Link
                href={appPortfolioHref(workspaceId, {
                  connectionId: connection.id,
                })}
              >
                {stores("appDashboard")}
              </Link>
            </Button>
          }
        />
      ) : null}

      <StatTileGroup label={t("tilesLabel")}>
        <StatTile
          label={t("tiles.lastSuccess")}
          value={
            <RelativeTime
              value={connection.state.lastSuccessAt}
              locale={locale}
            />
          }
        />
        <StatTile
          label={t("tiles.rows")}
          value={rows.value}
          description={rows.description}
        />
        <StatTile
          label={t("tiles.interval")}
          value={<span data-testid="sync-interval-value">{interval}</span>}
          valueText={interval}
          description={intervalSource}
        />
        <StatTile
          label={t("tiles.nextSync")}
          value={
            pausedUntil ? (
              t("tiles.paused")
            ) : (
              <RelativeTime
                value={
                  connection.setupPending ? null : connection.state.nextDueAt
                }
                locale={locale}
              />
            )
          }
          description={pausedUntil ?? undefined}
        />
      </StatTileGroup>

      <div
        className={cn(
          "grid min-w-0 grid-cols-1 gap-6",
          about && "narrow:grid-cols-2",
        )}
      >
        <Card title={t("account.title")} headingLevel={2}>
          <KeyValueList items={account} />
        </Card>
        {about ? (
          <Card
            title={t("about.title")}
            headingLevel={2}
            {...(accessNote ? { id: "connector-access" } : {})}
          >
            {aboutFacts.length > 0 ? <KeyValueList items={aboutFacts} /> : null}
            {aboutNotes.map((note, index) => (
              <Note key={index}>{note}</Note>
            ))}
            {docs ? (
              <Note>
                <DocsLink href={docs}>{d("moreAboutConnector")}</DocsLink>
              </Note>
            ) : null}
          </Card>
        ) : null}
      </div>

      <ConnectionFreshness
        streams={detail.freshness}
        nextCheckAt={connection.state.nextDueAt}
        authState={connection.state.authState}
        resourceNames={resourceNames}
      />

      <Card
        title={t("runs.title")}
        description={t("runs.description")}
        headingLevel={2}
        actions={
          <Button variant="secondary" size="small" asChild>
            <Link
              href={connectionTabHref(data.basePath, "sync")}
              prefetch={false}
            >
              {t("runs.allRuns")}
            </Link>
          </Button>
        }
      >
        <RecentRuns
          runs={detail.syncRuns.slice(0, RECENT_RUNS)}
          rowCounts={customApi === null}
          emptyText={connection.setupPending ? d("nothingSyncs") : d("noRuns")}
        />
      </Card>
    </div>
  );
}
