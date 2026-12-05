import { sourceDatasetSchema, DATASET_LIMITS } from "./datasets.js";
import { z } from "zod";

import {
  freshnessStreamSchema,
  FRESHNESS_LIMITS,
  type FreshnessStream,
} from "./freshness.js";
import { configuredHostPath } from "./hosts.js";
import { logoSchema } from "./logo.js";
import { parseRange } from "./semver.js";

/**
 * Connector-defined schemas (credentials, configuration) travel as plain JSON
 * Schema objects so the same manifest can cross a JSON-RPC process boundary.
 */
export const jsonSchemaSchema = z.record(z.string(), z.unknown());
export type JsonSchema = z.infer<typeof jsonSchemaSchema>;

/**
 * How a user obtains the credential, shown in the connection wizard: a few
 * short steps and, optionally, the provider page where it is created.
 */
export const credentialSetupSchema = z.object({
  steps: z.array(z.string().min(1)).min(1).max(8),
  url: z.url().optional(),
});
export type CredentialSetup = z.infer<typeof credentialSetupSchema>;

/** Credentials the user pastes ("token") or none at all ("none"). */
export const credentialAuthStrategySchema = z.object({
  strategy: z.enum(["token", "none"]),
  /**
   * For "token": `{ properties: { token: { title?, description? } } }`; the
   * title and description label the token field.
   */
  credentialsSchema: jsonSchemaSchema.optional(),
  setup: credentialSetupSchema.optional(),
});
export type CredentialAuthStrategy = z.infer<
  typeof credentialAuthStrategySchema
>;

/**
 * Id of a host-defined auth provider ("google", "app-store-connect"):
 * lowercase words joined by single hyphens.
 */
export const authProviderIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/**
 * The user authorizes netrics at an OAuth provider (ADR 0012). A connector
 * only names the provider and the scopes it needs; endpoints and client
 * secrets are trusted host code and instance configuration. The host hands
 * the connector `credentials: { accessToken }` and never the refresh token.
 * Since SDK 0.2.1.
 */
export const oauth2AuthStrategySchema = z.object({
  strategy: z.literal("oauth2"),
  provider: authProviderIdSchema,
  scopes: z
    .array(z.string().min(1))
    .min(1)
    .refine((scopes) => new Set(scopes).size === scopes.length, {
      message: "scopes must be unique",
    }),
});
export type OAuth2AuthStrategy = z.infer<typeof oauth2AuthStrategySchema>;

/**
 * The user uploads key material (an App Store Connect API key) and the host
 * signs short-lived tokens with it (ADR 0014). A connector only names the
 * provider: the credential fields, token claims and lifetime are trusted host
 * code. The host hands the connector `credentials: { accessToken }` (a fresh
 * token per call, see SignedKeyCredentials) and never the key. Unknown fields
 * are rejected, so a connector cannot smuggle claims or key settings in.
 * Since SDK 0.2.2.
 */
export const signedKeyAuthStrategySchema = z.strictObject({
  strategy: z.literal("signed-key"),
  provider: authProviderIdSchema,
});
export type SignedKeyAuthStrategy = z.infer<typeof signedKeyAuthStrategySchema>;

/**
 * What an "oauth2" or "signed-key" connector finds in
 * `ConnectionContext.credentials`: a short-lived bearer token minted by the
 * host for this one call. Refresh tokens and private keys stay with the host.
 */
export interface AccessTokenCredentials {
  accessToken: string;
}

export const authStrategySchema = z.union([
  credentialAuthStrategySchema,
  oauth2AuthStrategySchema,
  signedKeyAuthStrategySchema,
]);
export type AuthStrategy = z.infer<typeof authStrategySchema>;

export const metricKindSchema = z.enum(["gauge", "delta", "counter"]);
export type MetricKind = z.infer<typeof metricKindSchema>;

export const aggregationSchema = z.enum(["sum", "avg", "min", "max", "last"]);
/**
 * Time resolution of a metric's observations. "day" and "hour" values cover
 * a bucket and are stamped at the bucket start in UTC (a daily value for the
 * provider's reporting date D is stamped D T00:00:00Z); "instant" values are
 * point-in-time readings.
 */
export const granularitySchema = z.enum(["day", "hour", "instant"]);
export type Granularity = z.infer<typeof granularitySchema>;
export type Aggregation = z.infer<typeof aggregationSchema>;

/**
 * Unit of a currency amount whose currency varies per observation (ADR
 * 0014): integer minor units, with the ISO 4217 code in the observation's
 * `currency` dimension (e.g. App Store proceeds per currency of proceeds).
 * Since SDK 0.2.3.
 */
export const CURRENCY_MINOR_UNIT = "currency_minor";
/** The dimension that holds a `currency_minor` value's ISO 4217 code. */
export const CURRENCY_DIMENSION = "currency";

export const metricDefinitionSchema = z
  .object({
    key: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    kind: metricKindSchema,
    /**
     * Unit of the value. Currency amounts are integer minor units named by
     * ISO 4217 code plus "_minor" (e.g. "EUR_minor" for cents), so values stay
     * exact in double precision. When the currency varies per observation, the
     * unit is "currency_minor" and the metric declares a "currency" dimension
     * holding the ISO 4217 code; amounts in different currencies are never
     * added up.
     */
    unit: z.string().min(1),
    granularity: granularitySchema,
    dimensions: z.array(z.string().min(1)),
    aggregations: z.array(aggregationSchema).min(1),
    /**
     * Which way is good: "higher" (default; more clicks, more revenue) or
     * "lower" (a rank such as average position, an error rate). Dashboards
     * colour a change by it.
     */
    better: z.enum(["higher", "lower"]).optional(),
    /**
     * "primary" (default) metrics are shown on their own; a "helper" is an
     * input for derived values (e.g. a position sum divided by impressions).
     * Helpers are stored and queryable like any metric, but tile pickers do
     * not offer them. Presentation only: a runtime that does not know the
     * field ignores it.
     */
    role: z.enum(["primary", "helper"]).optional(),
  })
  .refine(
    (metric) =>
      metric.unit !== CURRENCY_MINOR_UNIT ||
      metric.dimensions.includes(CURRENCY_DIMENSION),
    {
      message: `a "${CURRENCY_MINOR_UNIT}" metric needs a "${CURRENCY_DIMENSION}" dimension`,
      path: ["dimensions"],
    },
  );
export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;

export const rateLimitHintSchema = z.object({
  maxRequests: z.number().int().positive(),
  windowSeconds: z.number().int().positive(),
  scope: z.string().min(1).optional(),
});
export type RateLimitHint = z.infer<typeof rateLimitHintSchema>;

/**
 * What a connector calls the resources its observations name in their
 * "resource" dimension: { singular: "app", plural: "apps" }. Dashboards say
 * "Downloads · All apps" for a tile of all of them. Presentation only: a
 * runtime that does not know the field ignores it. Since SDK 0.2.4.
 */
export const resourceNounSchema = z.object({
  singular: z.string().min(1).max(40),
  plural: z.string().min(1).max(40),
});
export type ResourceNoun = z.infer<typeof resourceNounSchema>;

/** A translated title and description of a configuration or credential field. */
const itemFieldTranslationSchema = z.strictObject({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
});
export const fieldTranslationSchema = z.strictObject({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  /**
   * The item fields of an array-of-objects config field, by item property
   * key (SDK 0.2.21, #874).
   */
  items: z.record(z.string().min(1), itemFieldTranslationSchema).optional(),
});

/**
 * What one locale translates of a manifest (ADR 0016 section 6). Every
 * field is optional and falls back on its own to the English manifest
 * value. Unknown fields are rejected, so a typo does not silently leave
 * text in English. Since SDK 0.2.6.
 */
export const manifestTranslationSchema = z.strictObject({
  name: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  resourceNoun: resourceNounSchema.optional(),
  /** By metric key; every key must be one of the manifest's metrics. */
  metrics: z
    .record(
      z.string().min(1),
      z.strictObject({
        name: z.string().min(1).optional(),
        description: z.string().min(1).optional(),
      }),
    )
    .optional(),
  /** Display names of dimensions the metrics declare ("territory" → "Land"). */
  dimensions: z.record(z.string().min(1), z.string().min(1).max(60)).optional(),
  /** Titles and descriptions of configSchema properties, by property key. */
  config: z.record(z.string().min(1), fieldTranslationSchema).optional(),
  /** Titles and descriptions of "token" credentialsSchema properties. */
  credentials: z.record(z.string().min(1), fieldTranslationSchema).optional(),
  /** The credential setup steps, one for each English step. */
  setupSteps: z.array(z.string().min(1)).min(1).max(8).optional(),
  /** Freshness stream names by stream key (SDK 0.2.13, ADR 0025). */
  freshnessStreams: z
    .record(z.string().min(1), z.string().min(1).max(100))
    .optional(),
});
export type ManifestTranslation = z.infer<typeof manifestTranslationSchema>;

/**
 * A locale as a lowercase language subtag ("de"). English is the manifest
 * itself and has no entry.
 */
export const translationLocaleSchema = z
  .string()
  .regex(/^[a-z]{2,3}$/, {
    message: 'locales are language subtags such as "de"',
  })
  .refine((locale) => locale !== "en", {
    message: "English is the manifest itself; translate into other locales",
  });

export const manifestTranslationsSchema = z.record(
  translationLocaleSchema,
  manifestTranslationSchema,
);
export type ManifestTranslations = z.infer<typeof manifestTranslationsSchema>;

/**
 * Where the catalogue files a connector (the Sources page's category
 * filter). Presentation only. Since SDK 0.2.7.
 */
export const connectorCategorySchema = z.enum([
  "seo",
  "web",
  "apps",
  "ads",
  "revenue",
  "other",
]);
export type ConnectorCategory = z.infer<typeof connectorCategorySchema>;

/**
 * The colour of the connector's icon tile, as "#rrggbb". Presentation only;
 * hosts fall back to a neutral tile without it. Since SDK 0.2.7.
 */
export const brandColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, { message: 'brandColor must be "#rrggbb"' });

/**
 * Whether a string property's default passes its own schema (#891
 * review): a string, within minLength/maxLength (code points of the
 * trimmed value, as the host counts them) and among its enum, if any is
 * nonempty.
 */
function validStringDefault(property: Record<string, unknown>): boolean {
  const value = property.default;
  if (typeof value !== "string") return false;
  const length = [...value.trim()].length;
  if (typeof property.minLength === "number" && length < property.minLength)
    return false;
  if (typeof property.maxLength === "number" && length > property.maxLength)
    return false;
  // An empty enum restricts nothing, as validateConnectionConfig reads
  // it (#937).
  return (
    !Array.isArray(property.enum) ||
    property.enum.length === 0 ||
    property.enum.includes(value)
  );
}

/** A configSchema property's schema, or undefined. */
function configProperty(
  schema: unknown,
  key: string,
): { type?: unknown; items?: unknown } | undefined {
  const properties =
    schema && typeof schema === "object"
      ? (schema as { properties?: unknown }).properties
      : undefined;
  if (!properties || typeof properties !== "object") return undefined;
  if (!Object.hasOwn(properties, key)) return undefined;
  const property = (properties as Record<string, unknown>)[key];
  return property && typeof property === "object"
    ? (property as { type?: unknown; items?: unknown })
    : undefined;
}

function propertyKeys(schema: unknown): Set<string> {
  const properties =
    schema && typeof schema === "object"
      ? (schema as { properties?: unknown }).properties
      : undefined;
  return new Set(
    properties && typeof properties === "object" && !Array.isArray(properties)
      ? Object.keys(properties)
      : [],
  );
}

/**
 * ADR 0025 section 1: stream keys are unique, every named metric and
 * dataset exists and belongs to at most one stream, and a dataset in a
 * periodic stream that declares a reporting zone declares the stream's.
 */
function checkFreshnessStreams(
  manifest: {
    metrics: readonly { key: string }[];
    datasets?: readonly { key: string; reportingTimeZone?: string }[];
    freshnessStreams?: readonly FreshnessStream[];
  },
  context: z.RefinementCtx,
): void {
  const streams = manifest.freshnessStreams;
  if (!streams?.length) return;
  const problem = (message: string, path: PropertyKey[]) =>
    context.addIssue({ code: "custom", message, path });
  const metricKeys = new Set(manifest.metrics.map((metric) => metric.key));
  const datasets = new Map(
    (manifest.datasets ?? []).map((dataset) => [dataset.key, dataset]),
  );
  const keys = new Set<string>();
  const metricOwner = new Map<string, string>();
  const datasetOwner = new Map<string, string>();
  streams.forEach((stream, index) => {
    const path = ["freshnessStreams", index];
    if (keys.has(stream.key))
      problem(`freshness stream keys must be unique ("${stream.key}")`, [
        ...path,
        "key",
      ]);
    keys.add(stream.key);
    for (const metric of stream.metrics ?? []) {
      if (!metricKeys.has(metric))
        problem(
          `freshness stream "${stream.key}" names unknown metric "${metric}"`,
          [...path, "metrics"],
        );
      const owner = metricOwner.get(metric);
      if (owner !== undefined)
        problem(
          `metric "${metric}" belongs to freshness streams "${owner}" and "${stream.key}"`,
          [...path, "metrics"],
        );
      metricOwner.set(metric, stream.key);
    }
    for (const key of stream.datasets ?? []) {
      const dataset = datasets.get(key);
      if (!dataset)
        problem(
          `freshness stream "${stream.key}" names unknown dataset "${key}"`,
          [...path, "datasets"],
        );
      else if (
        stream.kind === "periodic" &&
        stream.timeZone !== undefined &&
        dataset.reportingTimeZone !== undefined &&
        dataset.reportingTimeZone !== stream.timeZone
      )
        problem(
          `dataset "${key}" reports in ${dataset.reportingTimeZone}, freshness stream "${stream.key}" in ${stream.timeZone}`,
          [...path, "datasets"],
        );
      const owner = datasetOwner.get(key);
      if (owner !== undefined)
        problem(
          `dataset "${key}" belongs to freshness streams "${owner}" and "${stream.key}"`,
          [...path, "datasets"],
        );
      datasetOwner.set(key, stream.key);
    }
  });
}

export const connectorManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    sdkVersion: z
      .string()
      .min(1)
      .refine((value) => parseRange(value) !== null, {
        message: "sdkVersion must be a supported semver range",
      }),
    name: z.string().min(1),
    description: z.string().min(1),
    icon: z.string().min(1).optional(),
    /** Catalogue category (SDK 0.2.7); hosts file connectors without one under "other". */
    category: connectorCategorySchema.optional(),
    /** Icon tile colour, "#rrggbb" (SDK 0.2.7). */
    brandColor: brandColorSchema.optional(),
    /** The provider's logo, a static SVG for light backgrounds (SDK 0.2.26, #965); see logo.ts. */
    logo: logoSchema.optional(),
    url: z.url().optional(),
    docsUrl: z.url().optional(),
    authStrategies: z.array(authStrategySchema).min(1),
    configSchema: jsonSchemaSchema,
    datasets: z
      .array(sourceDatasetSchema)
      .max(DATASET_LIMITS.datasets)
      .refine(
        (items) => new Set(items.map((item) => item.key)).size === items.length,
        { message: "Dataset keys must be unique" },
      )
      .optional(),
    /**
     * Keys of declared datasets a connection may turn off (SDK 0.2.28,
     * #964). Optional; without it every dataset is required, as before.
     * Every dataset is on until a person turns it off. A run of a
     * connection with datasets turned off names the ones it reads in
     * `SyncRequest.datasets`, and the connector fetches nothing for the
     * others (see `readsDataset`). Stored rows of a dataset turned off
     * stay readable.
     */
    optionalDatasets: z
      .array(z.string().min(1).max(200))
      .max(DATASET_LIMITS.datasets)
      .refine((keys) => new Set(keys).size === keys.length, {
        message: "optionalDatasets keys must be unique",
      })
      .optional(),
    metrics: z
      .array(metricDefinitionSchema)
      .refine(
        (metrics) =>
          new Set(metrics.map((metric) => metric.key)).size === metrics.length,
        { message: "metric keys must be unique" },
      ),
    minRefreshIntervalSeconds: z.number().int().positive(),
    supportsBackfill: z.boolean(),
    /** How far back a backfill reaches; required when supportsBackfill. */
    backfillDays: z.number().int().positive().max(3650).optional(),
    outboundDomains: z.array(z.string().min(1)),
    /**
     * Config keys whose value names a host the connector may also reach
     * (SDK 0.2.20, #873), such as a self-hosted instance of the provider.
     * The host adds each valid value (see `configuredHost`) to the
     * connection's egress allowlist, for that connection only. Optional;
     * every key must be a property of configSchema.
     *
     * Credentials are bound to these hosts (#884 review, see hosts.ts):
     * the host records the configured hosts in the credential envelope
     * when credentials are entered (`bindCredentialHosts`), the runtime
     * refuses a call whose configuration names other hosts while it
     * carries credentials (`credentialHostsMatch`), and a connection's
     * configured hosts never change (`configuredHostsChanged`): another
     * host is another connection, with credentials entered for it.
     */
    configuredHosts: z.array(z.string().min(1)).max(4).optional(),
    /**
     * Config fields chosen in a picker instead of typed (SDK 0.2.24,
     * #891): a string property of configSchema whose value is the chosen
     * option values separated by spaces. Its choices are listed per
     * resource by `Connector.configOptions`; at most `maxSelected` of
     * them are chosen. Optional; hosts without pickers show the field as
     * text.
     */
    configOptions: z
      .array(
        z.object({
          key: z.string().min(1),
          per: z.literal("resource"),
          maxSelected: z.number().int().positive().max(100),
        }),
      )
      .max(4)
      .refine(
        (items) => new Set(items.map((item) => item.key)).size === items.length,
        { message: "configOptions keys must be unique" },
      )
      .optional(),
    rateLimit: rateLimitHintSchema.optional(),
    resourceNoun: resourceNounSchema.optional(),
    /** Honors SyncRequest.resources as a multi-resource collection scope. */
    supportsResourceSelection: z.boolean().optional(),
    /**
     * `discover` is one cheap listing that is safe before the first sync
     * (SDK 0.2.19, #782): the host may call it before the pages of a
     * connection's first run, to name the resources while a long first
     * backfill runs. Optional, default off: without it the host discovers
     * only after a run has succeeded. Do not set it when discovery makes
     * many requests or learns names from the sync.
     */
    discoversBeforeFirstSync: z.boolean().optional(),
    /**
     * Texts in other languages, by locale (SDK 0.2.6, ADR 0016). Optional;
     * hosts show the English values for anything not translated.
     */
    translations: manifestTranslationsSchema.optional(),
    /**
     * Parts of the data the provider publishes on one cadence, with the
     * metrics and datasets in each (SDK 0.2.13, ADR 0025). Optional; a
     * done SyncResult reports their `freshness`.
     */
    freshnessStreams: z
      .array(freshnessStreamSchema)
      .max(FRESHNESS_LIMITS.streams)
      .optional(),
  })
  .refine(
    (manifest) =>
      !manifest.supportsBackfill || manifest.backfillDays !== undefined,
    {
      message: "backfillDays is required when supportsBackfill is true",
      path: ["backfillDays"],
    },
  )
  .superRefine((manifest, context) => {
    if (manifest.metrics.length === 0 && !manifest.datasets?.length)
      context.addIssue({
        code: "custom",
        message: "A connector must declare metrics or datasets",
      });
    checkFreshnessStreams(manifest, context);
    const datasetKeys = new Set(
      (manifest.datasets ?? []).map((dataset) => dataset.key),
    );
    for (const key of manifest.optionalDatasets ?? [])
      if (!datasetKeys.has(key))
        context.addIssue({
          code: "custom",
          message: `optionalDatasets names "${key}", which is not a declared dataset`,
          path: ["optionalDatasets"],
        });
    const configProperties = propertyKeys(manifest.configSchema);
    for (const entry of manifest.configuredHosts ?? []) {
      const path = configuredHostPath(entry);
      const property = configProperty(manifest.configSchema, path.key);
      const named =
        path.item === undefined
          ? configProperties.has(path.key)
          : property?.type === "array" &&
            propertyKeys(property.items).has(path.item);
      if (!named)
        context.addIssue({
          code: "custom",
          message:
            path.item === undefined
              ? `configuredHosts names "${entry}", which is not a property of configSchema`
              : `configuredHosts names "${entry}", which is not an item property of an array in configSchema`,
          path: ["configuredHosts"],
        });
    }
    const required = new Set(
      Array.isArray(
        (manifest.configSchema as { required?: unknown } | undefined)?.required,
      )
        ? ((manifest.configSchema as { required: unknown[] }).required.filter(
            (key): key is string => typeof key === "string",
          ) as string[])
        : [],
    );
    for (const entry of manifest.configOptions ?? []) {
      const property = configProperty(manifest.configSchema, entry.key);
      if (property?.type !== "string")
        context.addIssue({
          code: "custom",
          message: `configOptions names "${entry.key}", which is not a string property of configSchema`,
          path: ["configOptions"],
        });
      // A picker is filled only after the check passed, so a field the
      // connection cannot be created without needs a default (#891 review).
      else if (
        required.has(entry.key) &&
        !validStringDefault(property as Record<string, unknown>)
      )
        context.addIssue({
          code: "custom",
          message: `configOptions names "${entry.key}", a required property without a valid default`,
          path: ["configOptions"],
        });
    }
    if (!manifest.translations) {
      return;
    }
    // Translations may only name what the manifest has.
    const metricKeys = new Set(manifest.metrics.map((metric) => metric.key));
    const dimensions = new Set(
      manifest.metrics.flatMap((metric) => metric.dimensions),
    );
    const configKeys = propertyKeys(manifest.configSchema);
    const tokenStrategies = manifest.authStrategies.flatMap((strategy) =>
      strategy.strategy === "token" ? [strategy] : [],
    );
    const credentialKeys = new Set(
      tokenStrategies.flatMap((strategy) => [
        ...propertyKeys(strategy.credentialsSchema),
      ]),
    );
    const stepCounts = new Set(
      tokenStrategies.flatMap((strategy) =>
        strategy.setup ? [strategy.setup.steps.length] : [],
      ),
    );
    const unknownKeys = (
      locale: string,
      field: string,
      keys: readonly string[],
      known: ReadonlySet<string>,
      what: string,
    ) => {
      for (const key of keys) {
        if (!known.has(key)) {
          context.addIssue({
            code: "custom",
            message: `translations.${locale}.${field} names unknown ${what} "${key}"`,
            path: ["translations", locale, field, key],
          });
        }
      }
    };
    for (const [locale, translation] of Object.entries(manifest.translations)) {
      unknownKeys(
        locale,
        "metrics",
        Object.keys(translation.metrics ?? {}),
        metricKeys,
        "metric",
      );
      unknownKeys(
        locale,
        "dimensions",
        Object.keys(translation.dimensions ?? {}),
        dimensions,
        "dimension",
      );
      unknownKeys(
        locale,
        "config",
        Object.keys(translation.config ?? {}),
        configKeys,
        "config field",
      );
      for (const [key, field] of Object.entries(translation.config ?? {})) {
        if (!field.items) continue;
        const property = configProperty(manifest.configSchema, key);
        unknownKeys(
          locale,
          `config.${key}.items`,
          Object.keys(field.items),
          property?.type === "array"
            ? propertyKeys(property.items)
            : new Set<string>(),
          "config item field",
        );
      }
      unknownKeys(
        locale,
        "freshnessStreams",
        Object.keys(translation.freshnessStreams ?? {}),
        new Set((manifest.freshnessStreams ?? []).map((stream) => stream.key)),
        "freshness stream",
      );
      unknownKeys(
        locale,
        "credentials",
        Object.keys(translation.credentials ?? {}),
        credentialKeys,
        "credential field",
      );
      const steps = translation.setupSteps;
      if (steps && !(stepCounts.size === 1 && stepCounts.has(steps.length))) {
        context.addIssue({
          code: "custom",
          message: `translations.${locale}.setupSteps needs one step for each English setup step`,
          path: ["translations", locale, "setupSteps"],
        });
      }
    }
  });
export type ConnectorManifest = z.infer<typeof connectorManifestSchema>;
