import type {
  CheckResult,
  ConnectionContext,
  Connector,
  ConnectorLogger,
  ConnectorManifest,
  FreshnessEntry,
  ManifestTranslation,
  Resource,
  SyncRequest,
  SyncResult,
} from "@netrics/connector-sdk";
import { z } from "zod";

import {
  CURRENCY_DIMENSION,
  CURRENCY_MINOR_UNIT,
  readsDataset,
} from "@netrics/connector-sdk";

import {
  APP_STORE_CONNECT_HOST,
  MIN_REMAINING_REQUESTS,
  createAppStoreConnectClient,
  type AppStoreConnectClient,
  type AscFetch,
} from "./api.js";
import {
  ANALYTICS_APPS_PER_PAGE,
  ANALYTICS_METRIC_KEYS,
  ANALYTICS_SEGMENT_HOSTS,
  ANALYTICS_STREAM,
  syncAnalyticsApps,
} from "./analytics-sync.js";
import { PACIFIC_TIME_ZONE, withBoundFreshness } from "../freshness.js";
import { ANALYTICS_SOURCE_TYPES, OTHER_SOURCE } from "./analytics-report.js";
import {
  ARTWORK_HOSTS,
  ITUNES_LOOKUP_HOST,
  appIcons,
  budgetedFetch,
  lookupSellerUrls,
  lookupSupportUrls,
  MAX_SUPPORT_URL_APPS,
} from "./icons.js";

/**
 * The time the optional website lookups of one discovery may take (#987),
 * well inside discovery's own 15 seconds.
 */
export const WEBSITE_LOOKUP_BUDGET_MS = 5_000;
/** The host's time for one discovery (executeDiscover), from its start. */
export const DISCOVER_TIME_MS = 15_000;
/** Kept free at the end of discovery for the answer itself. */
const DISCOVER_RESERVE_MS = 2_000;
/** Less time than this left for the lookups: they are skipped. */
export const MIN_WEBSITE_LOOKUP_MS = 3_000;
import { checkKey, vendorNumberOf } from "./probes.js";
import {
  LISTING_RATINGS_STREAM,
  ratingStorefront,
  storeRatingsDataset,
  syncWithStoreRatings,
  withoutStoreRatingsCursor,
} from "./store-ratings.js";
import {
  RATINGS,
  REVIEWS_APPS_PER_PAGE,
  REVIEW_METRIC_KEYS,
  TOP_REVIEW_TERRITORIES,
  syncReviewApps,
} from "./reviews.js";
import {
  BACKFILL_DAYS,
  OTHERS,
  SALES_METRIC_KEYS,
  SALES_STREAM,
  TOP_TERRITORIES,
  syncSalesPage,
} from "./sales-sync.js";
import { salesDataset } from "./sales-dataset.js";

export {
  APP_STORE_CONNECT_API,
  APP_STORE_CONNECT_HOST,
  AppStoreConnectApiError,
  AppStoreConnectRateBudgetError,
  MIN_REMAINING_REQUESTS,
  createAppStoreConnectClient,
  parseRateLimit,
  type AscFetch,
} from "./api.js";
export {
  ANALYTICS_ACCESS_TYPE,
  activeRequest,
  ensureAnalyticsRequest,
  listAnalyticsRequests,
  type AnalyticsReportRequest,
  type AnalyticsRequestOutcome,
} from "./analytics-requests.js";
export {
  ANALYTICS_SOURCE_TYPES,
  AnalyticsReportError,
  DISCOVERY_REPORT_NAME,
  DOWNLOADS_REPORT_NAME,
  OTHER_SOURCE,
  md5Hex,
  parseDiscoveryReport,
  parseDownloadsReport,
  readSegment,
  reportDate,
  sourceLabel,
} from "./analytics-report.js";
export {
  ANALYTICS_APPS_PER_PAGE,
  ANALYTICS_LOOKBACK_DAYS,
  ANALYTICS_METRIC_KEYS,
  ANALYTICS_SEGMENT_HOSTS,
  ANALYTICS_STREAM,
  AnalyticsSegmentHostError,
  downloadSegment,
  readAppAnalytics,
  syncAnalyticsApps,
  type AppAnalyticsResult,
  type AppAnalyticsStatus,
} from "./analytics-sync.js";
export {
  AGREEMENTS_CODE,
  AGREEMENTS_MESSAGE,
  KEY_MISMATCH_CODE,
  KEY_MISMATCH_MESSAGE,
  ROLE_CODE,
  ROLE_MESSAGE,
  SALES_REPORT_FILTERS,
  VENDOR_NUMBER_FORMAT_MESSAGE,
  checkKey,
  latestReportDate,
  latestReportDay,
  pacificToday,
  probeApps,
  probeSalesReport,
  vendorNumberMessage,
  vendorNumberOf,
  type ProbeResult,
} from "./probes.js";
export {
  MAX_REVIEW_PAGES,
  RATINGS,
  REVIEWS_ADMIN_MESSAGE,
  REVIEWS_APPS_PER_PAGE,
  REVIEWS_KEY_MISMATCH_MESSAGE,
  REVIEWS_LOOKBACK_DAYS,
  REVIEWS_PAGE_SIZE,
  REVIEWS_PAUSED_MESSAGE,
  REVIEWS_ROLE_MESSAGE,
  REVIEW_FIELDS,
  REVIEW_METRIC_KEYS,
  REVIEW_TEXT_DAYS,
  REVIEW_TEXT_LIMITS,
  REVIEW_TEXT_PER_APP,
  TOP_REVIEW_TERRITORIES,
  capReviewText,
  probeCustomerReviews,
  probeReviewsKeyNotAdmin,
  readAppReviews,
  reviewObservations,
  reviewTextOf,
  reviewsProbeApp,
  reviewsWindow,
  syncReviewApps,
  type AppReviewsResult,
  type ReviewEntry,
} from "./reviews.js";
export {
  ARTWORK_HOSTS,
  ArtworkHostError,
  ICON_SIZE,
  ITUNES_LOOKUP_HOST,
  ITUNES_LOOKUP_URL,
  LOOKUP_BATCH_SIZE,
  MAX_LOOKUP_REQUESTS,
  appIcons,
  buildIconTemplate,
  checkArtworkUrl,
  fillIconTemplate,
  findArtwork,
  lookupArtwork,
  resizeArtworkUrl,
} from "./icons.js";
export { territoryAlpha2 } from "./territories.js";
export {
  MAX_REPORT_BYTES,
  PRODUCT_TYPES,
  SALES_REPORT_VERSION,
  currencyExponent,
  inflateReport,
  parseSalesReport,
  productCategory,
  rowProceeds,
  toMinorUnits,
  type ProductCategory,
  type SalesRow,
} from "./sales-report.js";
export {
  BACKFILL_DAYS,
  INCREMENTAL_LOOKBACK_DAYS,
  LATE_REPORT_BOUND_DAYS,
  OTHERS,
  REPORT_CONCURRENCY,
  SALES_CUTOFF_HOUR_PT,
  SALES_EARLIEST_HOUR_PT,
  SALES_METRIC_KEYS,
  SALES_STREAM,
  TOP_TERRITORIES,
  UNKNOWN,
  salesFreshness,
  salesNotFoundKind,
  type SalesNotFound,
} from "./sales-sync.js";
export { LISTING_RATINGS_STREAM } from "./store-ratings.js";

/** The freshness stream of the review metrics (ADR 0025): continuous. */
export const REVIEWS_STREAM = "reviews";

/** Apps per page of `GET /v1/apps` (Apple allows up to 200). */
export const APPS_PAGE_SIZE = 100;

/**
 * German texts of the manifest (ADR 0016, #257): "du" where the text
 * addresses the reader; product names and stored values stay as they are.
 */
const appStoreConnectDe: ManifestTranslation = {
  name: "App Store Connect",
  description:
    "Downloads, In-App-Käufe und Erlöse pro App; Gesamtbewertung und Anzahl der App-Store-Bewertungen für dein gewähltes Land; App-Store-Analysen nach Aktivierung und geschriebene Rezensionen mit einem optionalen Customer-Support-Schlüssel.",
  resourceNoun: { singular: "App", plural: "Apps" },
  config: {
    ratingStorefront: {
      title: "Storefront für Bewertungen",
      description:
        "Ländercode aus zwei Buchstaben für die Gesamtbewertung und Anzahl der Bewertungen im App Store (z. B. US oder DE). Standard: US. Jedes Land hat eigene Bewertungen; diese sind getrennt von geschriebenen Rezensionen.",
    },
    vendorNumber: {
      title: "Anbieternummer",
      description:
        "Die Nummer, die App Store Connect unter Zahlungen und Finanzberichte neben dem Namen deiner juristischen Person anzeigt (nur Ziffern, z. B. 85012345).",
    },
  },
  metrics: {
    [SALES_METRIC_KEYS.downloads]: {
      name: "Downloads",
      description:
        "Erstdownloads pro Tag und App (kostenlose, kostenpflichtige, Bundle- und Custom-Apps) aus dem täglichen App-Store-Verkaufsbericht. Berichtstage folgen der pazifischen Zeit; Rückerstattungen zählen negativ.",
    },
    [SALES_METRIC_KEYS.downloadsByTerritory]: {
      name: "Downloads nach Land",
      description: `Erstdownloads pro Tag für die ${TOP_TERRITORIES} größten App-Store-Länder jeder App und jedes Kalendermonats (ISO-Ländercodes); andere Länder werden als „${OTHERS}“ zusammengefasst.`,
    },
    [SALES_METRIC_KEYS.downloadsByDevice]: {
      name: "Downloads nach Gerät",
      description:
        "Erstdownloads pro Tag und Gerät (iPhone, iPad, Desktop, Apple TV, Apple Vision, …).",
    },
    [SALES_METRIC_KEYS.redownloads]: {
      name: "Erneute Downloads",
      description:
        "Downloads einer App durch Personen, die sie schon einmal geladen haben, pro Tag und App.",
    },
    [SALES_METRIC_KEYS.updates]: {
      name: "Updates",
      description: "Installierte App-Updates pro Tag und App.",
    },
    [SALES_METRIC_KEYS.iapUnits]: {
      name: "In-App-Käufe",
      description:
        "In-App-Käufe und Abo-Käufe pro Tag, gezählt für ihre App; wiederhergestellte Käufe zählen nicht, Rückerstattungen zählen negativ.",
    },
    [SALES_METRIC_KEYS.proceeds]: {
      name: "Erlöse",
      description:
        "Was Apple dir auszahlt (Einheiten × Entwicklererlös) pro Tag und App, in jeder Erlöswährung, ohne Umrechnung. Rückerstattungen zählen negativ.",
    },
    [ANALYTICS_METRIC_KEYS.impressions]: {
      name: "App-Store-Impressionen",
      description:
        "Wie oft das Icon der App im App Store gezeigt wurde (Suchergebnisse, Charts, Heute, Apps und Spiele), pro Tag und App. Aus den App-Store-Analysen, die einmal aktiviert werden müssen; ein Tag ist etwa zwei Tage später vollständig.",
    },
    [ANALYTICS_METRIC_KEYS.productPageViews]: {
      name: "Produktseitenaufrufe",
      description:
        "Aufrufe der App-Store-Produktseite der App (auch Produktseiten, die in anderen Apps angezeigt werden), pro Tag und App. Aus den App-Store-Analysen.",
    },
    [ANALYTICS_METRIC_KEYS.storeDownloads]: {
      name: "Downloads nach Quelle",
      description: `Erstdownloads pro Tag, App und Ort, an dem Personen die App gefunden haben: ${ANALYTICS_SOURCE_TYPES.join(", ")} (alles Neue ist „${OTHER_SOURCE}“). Aus den App-Store-Analysen.`,
    },
    [REVIEW_METRIC_KEYS.reviews]: {
      name: "Rezensionen",
      description:
        "Kundenrezensionen pro Tag und App, wie die App Store Connect API sie liefert (Tage in pazifischer Zeit). Braucht den optionalen Customer-Support-Schlüssel. Nicht die Sternebewertung im App Store: Die API liefert keine Gesamtbewertung.",
    },
    [REVIEW_METRIC_KEYS.reviewRatingSum]: {
      name: "Rezensionssterne",
      description:
        "Die Summe der Sternebewertungen (1–5) der Rezensionen pro Tag und App. Geteilt durch Rezensionen ergibt sie die durchschnittliche Bewertung dieser Rezensionen. Braucht den optionalen Customer-Support-Schlüssel.",
    },
    [REVIEW_METRIC_KEYS.reviewsByRating]: {
      name: "Rezensionen nach Bewertung",
      description: `Kundenrezensionen pro Tag, App und Sternebewertung (${RATINGS.join(", ")}). Braucht den optionalen Customer-Support-Schlüssel.`,
    },
    [REVIEW_METRIC_KEYS.reviewsByTerritory]: {
      name: "Rezensionen nach Land",
      description: `Kundenrezensionen pro Tag für die ${TOP_REVIEW_TERRITORIES} Länder mit den meisten Rezensionen jeder App und jedes Kalendermonats (ISO-Ländercodes); andere Länder werden als „${OTHERS}“ zusammengefasst. Braucht den optionalen Customer-Support-Schlüssel.`,
    },
  },
  dimensions: {
    resource: "App",
    territory: "Land",
    device: "Gerät",
    currency: "Währung",
    source: "Quelle",
    rating: "Bewertung",
  },
  freshnessStreams: {
    [SALES_STREAM]: "Verkäufe",
    [ANALYTICS_STREAM]: "App-Store-Analysen",
    [REVIEWS_STREAM]: "Rezensionen",
    [LISTING_RATINGS_STREAM]: "Bewertungen im App Store",
  },
};

export const appStoreConnectManifest: ConnectorManifest = {
  id: "app-store-connect",
  version: "0.1.6",
  // 0.2.25: Resource.domains, the apps' seller and support websites (#987);
  // 0.2.28: `optionalDatasets`, the store ratings turned off (#964).
  sdkVersion: "^0.2.28",
  category: "apps",
  brandColor: "#0d84ff",
  name: "App Store Connect",
  description:
    "Downloads, in-app purchases and proceeds per app; overall App Store rating and rating count for your chosen storefront; App Store analytics once enabled and written reviews with an optional Customer Support key.",
  url: "https://appstoreconnect.apple.com/",
  docsUrl:
    "https://github.com/netrics-so/netrics/blob/main/docs/connectors/app-store-connect.md",
  authStrategies: [{ strategy: "signed-key", provider: "app-store-connect" }],
  configSchema: {
    type: "object",
    properties: {
      vendorNumber: {
        type: "string",
        title: "Vendor number",
        description:
          "The number shown in App Store Connect under Payments and Financial Reports, next to your legal entity name (digits only, e.g. 85012345).",
      },
      ratingStorefront: {
        type: "string",
        title: "Rating storefront",
        description:
          "Two-letter country code for the overall App Store rating and rating count (for example US or DE). Defaults to US. Each storefront has its own ratings; these are separate from written reviews.",
        default: "US",
        minLength: 2,
        maxLength: 2,
        pattern: "^[A-Za-z]{2}$",
      },
    },
    required: ["vendorNumber"],
    additionalProperties: false,
  },
  datasets: [storeRatingsDataset, salesDataset],
  // The storefront ratings are read on their own and may be turned off per
  // connection (#964); the sales report also carries the sales metrics.
  optionalDatasets: [storeRatingsDataset.key],
  supportsResourceSelection: true,
  metrics: [
    {
      key: SALES_METRIC_KEYS.downloads,
      name: "Downloads",
      description:
        "First-time downloads per day and app (free, paid, bundle and custom apps), from the daily App Store sales report. Reporting days are Pacific Time; refunds count negative.",
      kind: "delta",
      unit: "downloads",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.downloadsByTerritory,
      name: "Downloads by territory",
      description: `First-time downloads per day for the ${TOP_TERRITORIES} largest App Store territories of each app and calendar month (ISO country codes); other territories are grouped as "${OTHERS}".`,
      kind: "delta",
      unit: "downloads",
      granularity: "day",
      dimensions: ["resource", "territory"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.downloadsByDevice,
      name: "Downloads by device",
      description:
        "First-time downloads per day and device (iPhone, iPad, Desktop, Apple TV, Apple Vision, …).",
      kind: "delta",
      unit: "downloads",
      granularity: "day",
      dimensions: ["resource", "device"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.redownloads,
      name: "Redownloads",
      description:
        "Downloads of an app by people who downloaded it before, per day and app.",
      kind: "delta",
      unit: "downloads",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.updates,
      name: "Updates",
      description: "App updates installed per day and app.",
      kind: "delta",
      unit: "updates",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.iapUnits,
      name: "In-app purchases",
      description:
        "In-app purchases and subscription purchases per day, counted for their app; restored purchases are not counted, refunds count negative.",
      kind: "delta",
      unit: "purchases",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: SALES_METRIC_KEYS.proceeds,
      name: "Proceeds",
      description:
        "What Apple pays you (units × developer proceeds) per day and app, in each currency of proceeds, without conversion. Refunds count negative.",
      kind: "delta",
      unit: CURRENCY_MINOR_UNIT,
      granularity: "day",
      dimensions: ["resource", CURRENCY_DIMENSION],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: ANALYTICS_METRIC_KEYS.impressions,
      name: "App Store impressions",
      description:
        "How often the app's icon was shown on the App Store (search results, charts, Today, Apps and Games), per day and app. From App Store analytics, which have to be enabled once; a day is complete about two days later.",
      kind: "delta",
      unit: "impressions",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: ANALYTICS_METRIC_KEYS.productPageViews,
      name: "Product page views",
      description:
        "Views of the app's App Store product page (including product pages shown inside other apps), per day and app. From App Store analytics.",
      kind: "delta",
      unit: "views",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: ANALYTICS_METRIC_KEYS.storeDownloads,
      name: "Downloads by source",
      description: `First-time downloads per day, app and where people found the app: ${ANALYTICS_SOURCE_TYPES.join(", ")} (anything new is "${OTHER_SOURCE}"). From App Store analytics.`,
      kind: "delta",
      unit: "downloads",
      granularity: "day",
      dimensions: ["resource", "source"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: REVIEW_METRIC_KEYS.reviews,
      name: "Reviews",
      description:
        "Customer reviews per day and app, as the App Store Connect API returns them (Pacific Time days). Needs the optional Customer Support key. Not the App Store's star rating: the API has no aggregate rating.",
      kind: "delta",
      unit: "reviews",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: REVIEW_METRIC_KEYS.reviewRatingSum,
      name: "Review stars",
      description:
        "The sum of the star ratings (1–5) of the reviews per day and app. Divided by Reviews it is the average rating of those reviews. Needs the optional Customer Support key.",
      kind: "delta",
      unit: "stars",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: REVIEW_METRIC_KEYS.reviewsByRating,
      name: "Reviews by rating",
      description: `Customer reviews per day, app and star rating (${RATINGS.join(", ")}). Needs the optional Customer Support key.`,
      kind: "delta",
      unit: "reviews",
      granularity: "day",
      dimensions: ["resource", "rating"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: REVIEW_METRIC_KEYS.reviewsByTerritory,
      name: "Reviews by territory",
      description: `Customer reviews per day for the ${TOP_REVIEW_TERRITORIES} territories with the most reviews of each app and calendar month (ISO country codes); other territories are grouped as "${OTHERS}". Needs the optional Customer Support key.`,
      kind: "delta",
      unit: "reviews",
      granularity: "day",
      dimensions: ["resource", "territory"],
      aggregations: ["sum", "avg", "min", "max"],
    },
  ],
  // Daily reports arrive once a day, the next morning Pacific Time.
  minRefreshIntervalSeconds: 6 * 60 * 60,
  // Apple keeps daily sales reports for a year; one request per day, a
  // tenth of the hourly limit (ADR 0014).
  supportsBackfill: true,
  backfillDays: BACKFILL_DAYS,
  // The API, the bucket host of the presigned analytics segment URLs, and
  // for app icons (#226) the public App Store lookup and Apple's image CDN,
  // all exactly (ADR 0014: never *.amazonaws.com; never *.mzstatic.com).
  outboundDomains: [
    APP_STORE_CONNECT_HOST,
    ...ANALYTICS_SEGMENT_HOSTS,
    ITUNES_LOOKUP_HOST,
    ...ARTWORK_HOSTS,
  ],
  resourceNoun: { singular: "app", plural: "apps" },
  translations: { de: appStoreConnectDe },
  // When the numbers arrive (ADR 0025): sales by Pacific day for the whole
  // vendor, analytics per app about two days later, reviews and the rating
  // snapshots whenever a sync reads them.
  freshnessStreams: [
    {
      key: SALES_STREAM,
      name: "Sales",
      kind: "periodic",
      timeZone: PACIFIC_TIME_ZONE,
      metrics: Object.values(SALES_METRIC_KEYS),
      datasets: [salesDataset.key],
    },
    {
      key: ANALYTICS_STREAM,
      name: "App Store analytics",
      kind: "periodic",
      timeZone: PACIFIC_TIME_ZONE,
      metrics: Object.values(ANALYTICS_METRIC_KEYS),
    },
    {
      key: REVIEWS_STREAM,
      name: "Reviews",
      kind: "continuous",
      metrics: Object.values(REVIEW_METRIC_KEYS),
    },
    {
      key: LISTING_RATINGS_STREAM,
      name: "App Store ratings",
      kind: "continuous",
      datasets: [storeRatingsDataset.key],
    },
  ],
  // Apple's limit is per key and rolling hour; connections sharing a key
  // share it (ADR 0014).
  rateLimit: { maxRequests: 3500, windowSeconds: 3600, scope: "key" },
};

// ─── Response shapes (a changed shape fails parsing, and the tests) ─────────

const appsPageSchema = z.object({
  data: z.array(
    z
      .object({
        type: z.literal("apps"),
        id: z.string().regex(/^\d+$/),
        attributes: z
          .object({
            name: z.string().min(1),
            bundleId: z.string().optional(),
            sku: z.string().optional(),
          })
          .loose(),
        relationships: z
          .object({
            appStoreVersions: z
              .object({
                data: z
                  .array(z.object({ type: z.string(), id: z.string() }).loose())
                  .optional(),
              })
              .loose()
              .optional(),
          })
          .loose()
          .optional(),
      })
      .loose(),
  ),
  included: z
    .array(
      z
        .object({
          type: z.string(),
          id: z.string(),
          attributes: z
            .object({ platform: z.string().optional() })
            .loose()
            .optional(),
        })
        .loose(),
    )
    .optional(),
  links: z.object({ next: z.string().optional() }).loose().optional(),
});

/** Apple's platform enum, as a label. */
const PLATFORM_LABELS: Record<string, string> = {
  IOS: "iOS",
  MAC_OS: "macOS",
  TV_OS: "tvOS",
  VISION_OS: "visionOS",
};
const PLATFORM_ORDER = Object.keys(PLATFORM_LABELS);

export interface AppStoreApp {
  /** The numeric Apple ID, also the sales report's Apple Identifier. */
  id: string;
  name: string;
  bundleId: string | undefined;
  sku: string | undefined;
  /** Platforms of the app's App Store versions (IOS, MAC_OS, …). */
  platforms: string[];
}

/**
 * Every app of the key's team: `GET /v1/apps`, paginated by `links.next`.
 * The platforms come from the included App Store versions (one request per
 * page instead of one listing per platform); they are only a label.
 */
export async function listApps(
  client: AppStoreConnectClient,
): Promise<AppStoreApp[]> {
  const apps: AppStoreApp[] = [];
  let next: string | undefined = "/v1/apps";
  let query: Record<string, string> | undefined = {
    "fields[apps]": "name,bundleId,sku,appStoreVersions",
    include: "appStoreVersions",
    "fields[appStoreVersions]": "platform",
    "limit[appStoreVersions]": "50",
    limit: String(APPS_PAGE_SIZE),
  };
  const visited = new Set<string>();
  while (next !== undefined) {
    const pageUrl = new URL(
      next,
      `https://${APP_STORE_CONNECT_HOST}`,
    ).toString();
    if (visited.has(pageUrl))
      throw new Error("App Store Connect repeated an app-listing page");
    visited.add(pageUrl);
    const body = appsPageSchema.parse(await client.getJson(next, query));
    const platformOf = new Map(
      (body.included ?? [])
        .filter((entry) => entry.type === "appStoreVersions")
        .map((entry) => [entry.id, entry.attributes?.platform]),
    );
    for (const app of body.data) {
      const platforms = new Set<string>();
      for (const version of app.relationships?.appStoreVersions?.data ?? []) {
        const platform = platformOf.get(version.id);
        if (platform) platforms.add(platform);
      }
      apps.push({
        id: app.id,
        name: app.attributes.name,
        bundleId: app.attributes.bundleId,
        sku: app.attributes.sku,
        platforms: [...platforms].sort(
          (a, b) =>
            (PLATFORM_ORDER.indexOf(a) + 1 || 99) -
              (PLATFORM_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
        ),
      });
    }
    // links.next carries every query parameter (and the page cursor).
    next = body.links?.next;
    query = undefined;
  }
  const unique = new Map(apps.map((app) => [app.id, app]));
  return [...unique.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
}

/** A seller URL's host as the app's domain (#987); none for no https URL. */
function sellerDomains(url: string | undefined): string[] | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? [parsed.hostname]
      : undefined;
  } catch {
    return undefined;
  }
}

function platformLabel(platforms: string[]): string {
  return platforms.length === 0
    ? "app"
    : platforms
        .map((platform) => PLATFORM_LABELS[platform] ?? platform)
        .join(", ");
}

function accessTokenOf(context: ConnectionContext): string | undefined {
  const token = context.credentials.accessToken;
  return typeof token === "string" && token.trim() !== ""
    ? token.trim()
    : undefined;
}

/**
 * The token of the optional reviews key (#190), signed by the host like the
 * main one. Absent when the connection has no reviews key, or on a host
 * that does not know reviews keys: then no review is read.
 */
function reviewsTokenOf(context: ConnectionContext): string | undefined {
  const token = context.credentials.reviewsAccessToken;
  return typeof token === "string" && token.trim() !== ""
    ? token.trim()
    : undefined;
}

export interface AppStoreConnectConnectorOptions {
  now?: () => number;
  /**
   * Notes that carry no data (unknown product type codes, skipped
   * analytics, reports not published yet), as plain messages. Tests use
   * it. Default: the host's runtime.log (SDK 0.2.14), or console.warn on
   * a host without one.
   */
  log?: (message: string) => void;
  /**
   * Read App Store analytics after the sales (default true). The sales
   * tests turn it off to look at sales pages alone.
   */
  analytics?: boolean;
  /** Read public all-version storefront rating snapshots (default true). */
  ratings?: boolean;
  /** Retain typed original sales records (default true). */
  rawSales?: boolean;
}

/**
 * What a run has confirmed so far, carried through its analytics and
 * reviews cursors to the done result (ADR 0025): the sales entry, the last
 * analytics day per app read, and whether every reviews page read every
 * app. Cursors written before freshness carry nothing: such a run reports
 * no sales or reviews entry.
 */
interface RunFreshness {
  sales?: FreshnessEntry;
  analytics?: Record<string, string>;
  reviews?: boolean;
}

const runFreshnessSchema = z.object({
  sales: z
    .object({
      stream: z.literal(SALES_STREAM),
      dataThrough: z.iso.date(),
      expectedFrom: z.iso.datetime().optional(),
      nextExpectedAt: z.iso.datetime().optional(),
    })
    .optional(),
  analytics: z.record(z.string().regex(/^\d+$/), z.iso.date()).optional(),
  reviews: z.boolean().optional(),
});

function encodeRunFreshness(value: RunFreshness): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeRunFreshness(value: string | undefined): RunFreshness {
  if (value === undefined) return {};
  try {
    return runFreshnessSchema.parse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8")),
    );
  } catch {
    throw new Error("Invalid App Store Connect checkpoint");
  }
}

/** The done result's freshness entries of what the run confirmed. */
function freshnessOf(run: RunFreshness): FreshnessEntry[] {
  return [
    ...(run.sales ? [run.sales] : []),
    ...Object.entries(run.analytics ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([resource, dataThrough]) => ({
        stream: ANALYTICS_STREAM,
        resource,
        dataThrough,
      })),
    ...(run.reviews === true ? [{ stream: REVIEWS_STREAM }] : []),
  ];
}

/**
 * The cursor of a reviews page: `reviews:<app index>:[f.<freshness>:]<sales
 * cursor>`, read after the analytics pages with the optional reviews key
 * (#190).
 */
const REVIEWS_CURSOR = /^reviews:(\d+):(?:f\.([A-Za-z0-9_-]+):)?(.+)$/;

function withRun(salesCursor: string, run: RunFreshness | undefined): string {
  return run === undefined
    ? salesCursor
    : `f.${encodeRunFreshness(run)}:${salesCursor}`;
}

export function reviewsCursor(
  index: number,
  salesCursor: string,
  run?: RunFreshness,
): string {
  return `reviews:${index}:${withRun(salesCursor, run)}`;
}

/**
 * The cursor of an analytics page: `analytics:<app index>:[f.<freshness>:]
 * <sales cursor>`. Sales cursors are ISO timestamps, so they never look
 * like this; the sales cursor is where the next sync's sales continue.
 */
const ANALYTICS_CURSOR = /^analytics:(\d+):(?:f\.([A-Za-z0-9_-]+):)?(.+)$/;
export function analyticsCursor(
  index: number,
  salesCursor: string,
  run?: RunFreshness,
): string {
  return `analytics:${index}:${withRun(salesCursor, run)}`;
}

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;

/**
 * A ConnectorLogger over a plain message function. Lines below `minimum`
 * are dropped; fields are left out (the messages name what matters).
 */
function messageLogger(
  write: (message: string) => void,
  minimum: (typeof LOG_LEVELS)[number] = "info",
): ConnectorLogger {
  const at = (level: (typeof LOG_LEVELS)[number]) =>
    LOG_LEVELS.indexOf(level) >= LOG_LEVELS.indexOf(minimum)
      ? (message: string) => write(message)
      : () => {};
  return {
    debug: at("debug"),
    info: at("info"),
    warn: at("warn"),
    error: at("error"),
  };
}

/**
 * App Store Connect (ADR 0014). The host signs a fresh ES256 token from the
 * connection's team key for every call and hands the connector
 * `credentials: { accessToken }`; connector code never sees the key and
 * only reaches api.appstoreconnect.apple.com.
 *
 * One connection holds one key and one vendor number (config). The apps of
 * the key's team are its resources, keyed by their numeric Apple ID.
 */
export function createAppStoreConnectConnector(
  options: AppStoreConnectConnectorOptions = {},
): Connector {
  const now = options.now ?? Date.now;
  /** Where this call's notes go (#638): see options.log. */
  const logOf = (runtime: Parameters<Connector["sync"]>[2]): ConnectorLogger =>
    runtime.log && !options.log
      ? runtime.log
      : messageLogger(options.log ?? ((message) => console.warn(message)));
  const analytics = options.analytics ?? true;
  const ratings = options.ratings ?? true;
  const rawSales = options.rawSales ?? true;

  function token(context: ConnectionContext): string {
    const value = accessTokenOf(context);
    if (!value) {
      throw new Error("App Store Connect connection has no signed token");
    }
    return value;
  }

  return {
    manifest: appStoreConnectManifest,

    async check(context, runtime): Promise<CheckResult> {
      const accessToken = accessTokenOf(context);
      if (!accessToken) {
        return {
          ok: false,
          message:
            "This connection has no App Store Connect key. Upload a team key.",
        };
      }
      if (!vendorNumberOf(context.config)) {
        return {
          ok: false,
          message:
            "Enter the vendor number from Payments and Financial Reports (digits only) to finish setup.",
        };
      }
      try {
        ratingStorefront(context.config);
      } catch {
        return {
          ok: false,
          message: "Enter a two-letter country code for the rating storefront.",
        };
      }
      return checkKey(
        createAppStoreConnectClient(runtime.fetch, accessToken),
        context.config,
        now(),
      );
    },

    async discover(context, runtime): Promise<Resource[]> {
      // Discovery's own deadline runs from here (the host's 15 s): the
      // optional lookups get what the listing leaves, never the list.
      const started = now();
      // One client, one rate-limit budget: the lookups' requests go through
      // the listing's client, which knows what the key has left.
      let route: AscFetch = runtime.fetch;
      const client = createAppStoreConnectClient(
        (url, init) => route(url, init),
        token(context),
      );
      const apps = await listApps(client);
      const budget = Math.min(
        WEBSITE_LOOKUP_BUDGET_MS,
        started + DISCOVER_TIME_MS - DISCOVER_RESERVE_MS - now(),
      );
      const planned = Math.min(apps.length, MAX_SUPPORT_URL_APPS);
      const left = client.remaining?.();
      const resource = (app: (typeof apps)[number], domains?: string[]) => ({
        id: app.id,
        name: app.name,
        kind: platformLabel(app.platforms),
        metadata: {
          ...(app.bundleId ? { bundleId: app.bundleId } : {}),
          ...(app.sku ? { sku: app.sku } : {}),
          platforms: app.platforms,
        },
        ...(domains ? { domains } : {}),
      });
      // Too little time or rate budget left: no lookups, the stored
      // domains stay.
      if (
        budget < MIN_WEBSITE_LOOKUP_MS ||
        (left !== undefined && left - planned < MIN_REMAINING_REQUESTS)
      )
        return apps.map((app) => resource(app));
      // The apps' websites (#987): the seller URL from the public lookup
      // in the rating storefront (without the key) and the support URL
      // from App Store Connect, one request per app. Best effort, within
      // their own time budget, so they never cost discovery its app list:
      // an app is given domains only when both answered for it (a refresh
      // that is authoritative); otherwise its stored domains stay.
      const lookups = budgetedFetch(runtime.fetch, budget, now);
      route = lookups;
      const empty = {
        urls: new Map<string, string>(),
        checked: new Set<string>(),
      };
      let storefront: string | undefined;
      try {
        storefront = ratingStorefront(context.config);
      } catch {
        storefront = undefined;
      }
      const [sellers, support] = await Promise.all([
        lookupSellerUrls(
          lookups,
          apps.map((app) => app.id),
          storefront,
        ).catch(() => empty),
        lookupSupportUrls(
          client,
          apps.map((app) => app.id),
        ).catch(() => empty),
      ]);
      return apps.map((app) => {
        const domains =
          sellers.checked.has(app.id) && support.checked.has(app.id)
            ? [
                ...new Set([
                  ...(sellerDomains(sellers.urls.get(app.id)) ?? []),
                  ...(sellerDomains(support.urls.get(app.id)) ?? []),
                ]),
              ]
            : undefined;
        return resource(app, domains);
      });
    },

    /**
     * App icons (#226): the App Store artwork from the public lookup, else
     * the newest build's icon when the key may read builds. The signed
     * token goes to the App Store Connect API only, never to the lookup or
     * the image CDN.
     */
    async resourceIcons(context, request, runtime) {
      const accessToken = accessTokenOf(context);
      return {
        icons: await appIcons(
          runtime.fetch,
          request.resources,
          accessToken
            ? createAppStoreConnectClient(runtime.fetch, accessToken)
            : undefined,
        ),
      };
    },

    async sync(context, request: SyncRequest, runtime): Promise<SyncResult> {
      // The store ratings may be turned off per connection (#964): then
      // the storefront is not asked, and a run begun with them goes on
      // from the position its rating cursor carries.
      if (!ratings || !readsDataset(request, storeRatingsDataset.key)) {
        const cursor = withoutStoreRatingsCursor(request.cursor);
        const { cursor: _cursor, ...rest } = request;
        return withBoundFreshness(
          await syncLegacy(
            context,
            { ...rest, ...(cursor !== undefined ? { cursor } : {}) },
            runtime,
          ),
          async () =>
            request.resources ??
            (
              await listApps(
                createAppStoreConnectClient(runtime.fetch, token(context)),
              )
            ).map((app) => app.id),
        );
      }
      return syncWithStoreRatings(request, runtime, {
        storefront: ratingStorefront(context.config),
        now: now(),
        appIds: async () =>
          request.resources ??
          (
            await listApps(
              createAppStoreConnectClient(runtime.fetch, token(context)),
            )
          ).map((app) => app.id),
        legacy: (next) => syncLegacy(context, next, runtime),
      });
    },
  };

  async function syncLegacy(
    context: ConnectionContext,
    request: SyncRequest,
    runtime: Parameters<Connector["sync"]>[2],
  ): Promise<SyncResult> {
    const vendorNumber = vendorNumberOf(context.config);
    if (!vendorNumber) {
      throw new Error(
        "Enter the vendor number from Payments and Financial Reports (digits only) to finish setup.",
      );
    }
    const client = createAppStoreConnectClient(runtime.fetch, token(context));
    const reviewsToken = reviewsTokenOf(context);
    const log = logOf(runtime);
    const appIdsOf = async () =>
      request.resources !== undefined
        ? [...request.resources].sort()
        : (await listApps(client)).map((app) => app.id).sort();
    /** The end of the run: the cursor and what the run confirmed. */
    const finish = async (
      result: Pick<SyncResult, "observations" | "reviews" | "reviewWindows">,
      salesCursor: string,
      run: RunFreshness,
    ): Promise<SyncResult> => {
      // Unbounded here: the connector's final assembly bounds the entries
      // together with the listing entry (withBoundFreshness).
      const freshness = freshnessOf(run);
      return {
        ...result,
        nextCursor: salesCursor,
        // The next incremental window starts at the sales resume stamp (the
        // lookback days), which the reviews also read from (#758).
        ...(z.iso.datetime({ offset: false }).safeParse(salesCursor).success
          ? { nextFrom: salesCursor }
          : {}),
        ...(freshness.length > 0 ? { freshness } : {}),
        done: true,
      };
    };
    /** What follows the analytics: the reviews, or the end of the run. */
    const afterAnalytics = async (
      observations: SyncResult["observations"],
      salesCursor: string,
      run: RunFreshness,
    ): Promise<SyncResult> =>
      reviewsToken !== undefined && request.resources?.length !== 0
        ? {
            observations,
            nextCursor: reviewsCursor(0, salesCursor, {
              ...run,
              reviews: true,
            }),
            done: false,
          }
        : finish({ observations }, salesCursor, run);
    // Reviews pages come last (#190), with the reviews key's own token
    // and hourly budget. A refused reviews key pauses only the reviews.
    const reviewsResumed = REVIEWS_CURSOR.exec(request.cursor ?? "");
    if (reviewsResumed) {
      const start = Number(reviewsResumed[1]);
      const run = decodeRunFreshness(reviewsResumed[2]);
      const salesCursor = reviewsResumed[3]!;
      if (reviewsToken === undefined) {
        return finish({ observations: [] }, salesCursor, {
          ...run,
          reviews: false,
        });
      }
      const appIds = await appIdsOf();
      const end = Math.min(start + REVIEWS_APPS_PER_PAGE, appIds.length);
      const { observations, reviews, reviewWindows, stop, skipped } =
        await syncReviewApps(
          createAppStoreConnectClient(runtime.fetch, reviewsToken),
          appIds.slice(start, end),
          { now: now(), from: request.from, maxDays: BACKFILL_DAYS, log },
        );
      // Review text (ADR 0019 §11): the newest reviews of each app read
      // on this page, and the spans read completely (neither when no app
      // was read, e.g. after a rate limit).
      const text =
        reviews.length > 0 || reviewWindows.length > 0
          ? { reviews, reviewWindows }
          : {};
      // Reviews count as read when every page read every app (ADR 0025).
      const next: RunFreshness = {
        ...run,
        reviews: run.reviews === true && !stop && skipped === 0,
      };
      return end < appIds.length && !stop
        ? {
            observations,
            ...text,
            nextCursor: reviewsCursor(end, salesCursor, next),
            done: false,
          }
        : finish({ observations, ...text }, salesCursor, next);
    }
    // Analytics pages come after the sales of a sync (ADR 0014, #174):
    // a few apps per page, each page within its own time budget.
    const resumed = ANALYTICS_CURSOR.exec(request.cursor ?? "");
    if (resumed) {
      const start = Number(resumed[1]);
      const run = decodeRunFreshness(resumed[2]);
      const salesCursor = resumed[3]!;
      const appIds = await appIdsOf();
      const end = Math.min(start + ANALYTICS_APPS_PER_PAGE, appIds.length);
      const { observations, rateLimited, dataThrough } =
        await syncAnalyticsApps(
          client,
          runtime.fetch,
          appIds.slice(start, end),
          { now: now(), log },
        );
      // Apps whose analytics were read completely (ADR 0025); an app
      // without analytics, or whose read failed, gets no entry.
      const next: RunFreshness = {
        ...run,
        ...(dataThrough.size > 0
          ? {
              analytics: {
                ...run.analytics,
                ...Object.fromEntries(dataThrough),
              },
            }
          : {}),
      };
      return end < appIds.length && !rateLimited
        ? {
            observations,
            nextCursor: analyticsCursor(end, salesCursor, next),
            done: false,
          }
        : await afterAnalytics(observations, salesCursor, next);
    }
    const sales = await syncSalesPage(client, request, {
      now: now(),
      vendorNumber,
      log,
      rawData: rawSales,
      listAppIds: appIdsOf,
      listAppSkus: async () =>
        new Map(
          (await listApps(client)).flatMap((app) =>
            app.sku ? [[app.sku, app.id] as const] : [],
          ),
        ),
    });
    if (!sales.done || request.resources?.length === 0) {
      return sales;
    }
    const { freshness: salesFreshness, ...salesResult } = sales;
    const run: RunFreshness = salesFreshness?.[0]
      ? { sales: salesFreshness[0] }
      : {};
    if (!analytics) {
      return {
        ...(await afterAnalytics(
          salesResult.observations,
          sales.nextCursor!,
          run,
        )),
        ...(sales.datasetPages ? { datasetPages: sales.datasetPages } : {}),
      };
    }
    return {
      observations: sales.observations,
      ...(sales.datasetPages ? { datasetPages: sales.datasetPages } : {}),
      nextCursor: analyticsCursor(0, sales.nextCursor!, run),
      done: false,
    };
  }
}
