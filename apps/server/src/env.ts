import { isIP } from "node:net";

import { z } from "zod";

import {
  CUSTOM_API_IMAGE_QUOTA_DEFAULT_BYTES,
  CUSTOM_API_IMAGE_QUOTA_DEFAULT_COUNT,
  IMAGE_QUOTA_DEFAULT_BYTES,
  IMAGE_QUOTA_DEFAULT_COUNT,
  localeSchema,
  processRoleSchema,
  dataPolicyOverrideSchema,
  parseDataPolicyDefaults,
  type Terms,
} from "@netrics/contracts";
import { parsePrivateHostEntries } from "@netrics/connector-runtime";
import { DEFAULT_BACKFILLS_PER_APP } from "@netrics/database";

import { BUNDLE_CONNECTORS, PREVIEW_CONNECTORS } from "./preview-connectors.js";
import { Secret } from "./secret.js";

// Obviously insecure fixed fallback so local development and tests work with
// zero configuration; production MUST set BETTER_AUTH_SECRET (enforced below).
const DEV_BETTER_AUTH_SECRET = "netrics-dev-only-insecure-secret-000000";

// Obviously insecure fixed fallback (base64 of a fixed 32-byte ASCII string)
// so local development and tests work with zero configuration; production
// MUST set APP_ENCRYPTION_KEY (enforced below). Generate a real one with
// `openssl rand -base64 32`.
const DEV_APP_ENCRYPTION_KEY = "bmV0cmljcy1kZXYtb25seS1pbnNlY3VyZS1rZXkhITE=";

function base64Key(name: string) {
  return z
    .base64()
    .refine((value) => Buffer.from(value, "base64").length === 32, {
      message: `${name} must decode to exactly 32 bytes`,
    });
}

// Proxy hops whose X-Forwarded-For the API believes (Fastify trustProxy /
// proxy-addr): IPs, CIDR ranges, or the proxy-addr names loopback, linklocal
// and uniquelocal. The default trusts private networks, where the web app
// and platform proxies (Docker Compose, Railway) reach the API from. "none"
// trusts no hop: the socket address is the client.
const PROXY_ADDR_NAMES = new Set(["loopback", "linklocal", "uniquelocal"]);
const DEFAULT_TRUSTED_PROXIES = "loopback,linklocal,uniquelocal";

function isTrustedProxyEntry(entry: string): boolean {
  if (PROXY_ADDR_NAMES.has(entry)) {
    return true;
  }
  const [address = "", prefix, ...rest] = entry.split("/");
  const family = isIP(address);
  if (family === 0 || rest.length > 0) {
    return false;
  }
  if (prefix === undefined) {
    return true;
  }
  const bits = Number(prefix);
  return /^\d+$/.test(prefix) && bits <= (family === 4 ? 32 : 128);
}

const trustedProxies = z
  .string()
  .default(DEFAULT_TRUSTED_PROXIES)
  .transform((value) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .transform((entries) =>
    entries.length === 1 && entries[0] === "none" ? [] : entries,
  )
  .pipe(
    z.array(
      z.string().refine(isTrustedProxyEntry, {
        message:
          "NETRICS_TRUSTED_PROXIES entries must be IPs, CIDR ranges, loopback, linklocal or uniquelocal (or the single value none)",
      }),
    ),
  );

// Retired keys (comma-separated, same format) that may still protect stored
// credentials during a rotation; see README "Rotating the encryption key".
const previousKeys = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((key) => key.trim())
      .filter((key) => key.length > 0),
  )
  .pipe(z.array(base64Key("APP_ENCRYPTION_KEYS_PREVIOUS entries")));

// Shared secret marking requests from the web frontend (ADR 0013, #156; see
// src/client-address.ts). Comma-separated, at most two values so the secret
// can rotate without downtime. Messages never echo a value.
const PROXY_SECRET_MIN_LENGTH = 32;
const proxySecrets = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .pipe(
    z
      .array(
        z.string().min(PROXY_SECRET_MIN_LENGTH, {
          message: `NETRICS_PROXY_SECRET values must be at least ${PROXY_SECRET_MIN_LENGTH} characters`,
        }),
      )
      .max(2, {
        message:
          "NETRICS_PROXY_SECRET takes at most two comma-separated values (current, previous)",
      }),
  );

// Preview connectors the operator turns on in production (#378):
// comma-separated connector IDs. An ID that is no connector of the bundle
// (a typo) fails startup instead of being ignored. A bundle connector that
// is not (or no longer) a preview is already registered everywhere: it is
// ignored and reported in `ignored`, which the processes log as a warning,
// so a release that finishes a preview never stops an instance that still
// names it. Unset: none. Outside production every preview connector is
// registered anyway.
/** The shortest custom API sync interval in minutes (#962); api, worker, migrate. */
const customApiMinRefreshMinutes = z.coerce
  .number()
  .int()
  .min(1)
  .max(1440)
  .default(15);

const previewConnectors = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .superRefine((ids, ctx) => {
    // Connector IDs are not secrets; naming the bad entry helps fix a typo.
    for (const id of ids) {
      if (!BUNDLE_CONNECTORS.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: `"${id}" is not a connector of this release (preview connectors: ${[...PREVIEW_CONNECTORS].join(", ") || "none"})`,
        });
      }
    }
  })
  .transform(
    (ids): { enabled: ReadonlySet<string>; ignored: readonly string[] } => ({
      enabled: new Set(ids.filter((id) => PREVIEW_CONNECTORS.has(id))),
      ignored: [...new Set(ids.filter((id) => !PREVIEW_CONNECTORS.has(id)))],
    }),
  );

/** Instance limits for custom API definitions (milestone 13). */
export interface CustomApiInstanceConfig {
  maxDefinitions: number;
  maxStreams: number;
  maxConnections: number;
  minRefreshMinutes: number;
}

/** An instance's OAuth app at one provider (ADR 0012). */
export interface OAuthClientConfig {
  clientId: string;
  clientSecret: Secret;
}

// Client id and secret variables per provider, set both or neither.
const OAUTH_CLIENT_ENV = [
  ["NETRICS_OAUTH_GOOGLE_CLIENT_ID", "NETRICS_OAUTH_GOOGLE_CLIENT_SECRET"],
] as const;

/**
 * A terms or privacy address: https, at most 2,048 printable ASCII
 * characters, no space. It travels back verbatim in the sign-up header
 * (TERMS_ACCEPTED_HEADER: the two addresses joined by one space, which a
 * browser can only send as ASCII), so it must be exactly what a page can
 * send. Messages name the variable, never the value.
 */
function termsAddress(name: string) {
  return z
    .string()
    .max(2048, { message: `${name} must be at most 2,048 characters` })
    .refine((value) => /^[\x21-\x7e]+$/.test(value), {
      message: `${name} must be an https:// address without spaces or non-ASCII characters`,
    })
    .refine(
      (value) => {
        try {
          return new URL(value).protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: `${name} must be an https:// address` },
    );
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    HOST: z.string().min(1).default("0.0.0.0"),
    DATABASE_URL: z
      .url()
      .default("postgres://netrics_app:netrics_app@localhost:5433/netrics"),
    // Scheduler-role connection (claiming jobs, planning due syncs, worker
    // heartbeats). Used by NETRICS_ROLE=worker and =scheduler. Dev default
    // matches the migration-created dev role; required in production.
    DATABASE_SCHEDULER_URL: z.url().optional(),
    // Role used by apps/server:migrate. Falls back to DATABASE_URL; set it to
    // the owner/migration role (RLS applies to netrics_app).
    DATABASE_MIGRATION_URL: z.url().optional(),
    // Scheduler: how often to plan due syncs.
    SCHEDULER_POLL_MS: z.coerce.number().int().min(50).default(5000),
    // Worker: idle sleep between claim attempts and max parallel jobs.
    WORKER_POLL_MS: z.coerce.number().int().min(10).default(1000),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(4),
    // Worker: backfills of one connector's OAuth connections that run at a
    // time across all workspaces, which share the OAuth app's quota (#635);
    // 0 removes the cap.
    WORKER_BACKFILLS_PER_APP: z.coerce
      .number()
      .int()
      .min(0)
      .max(1000)
      .default(DEFAULT_BACKFILLS_PER_APP),
    // better-auth session signing secret (>= 32 chars).
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    // Instance master key for credential envelopes (base64, 32 bytes decoded).
    APP_ENCRYPTION_KEY: base64Key("APP_ENCRYPTION_KEY").optional(),
    APP_ENCRYPTION_KEYS_PREVIOUS: previousKeys,
    // Public base URL of the auth endpoints as browsers reach them. Required
    // (https) for the api role in production; localhost default otherwise.
    BETTER_AUTH_URL: z.url().optional(),
    // Browser origin allowed to call the API with credentials (CORS +
    // better-auth trustedOrigins). Same production rule as BETTER_AUTH_URL.
    WEB_ORIGIN: z.url().optional(),
    // Where TVs send people to approve a pairing code (ADR 0010). The hosted
    // service uses its short domain (https://netrics.tv; the QR code then
    // opens netrics.tv/<CODE>); default <WEB_ORIGIN>/devices/approve.
    // Reported to TVs exactly as configured.
    NETRICS_PAIRING_URL: z.url().optional(),
    // Outbound email for verification and password reset, e.g.
    // smtps://user:pass@smtp.example.com:465. Without it, production refuses
    // to send auth emails instead of logging their secret links.
    SMTP_URL: z
      .url()
      .refine((value) => /^smtps?:\/\//.test(value), {
        message: "SMTP_URL must start with smtp:// or smtps://",
      })
      .optional(),
    // Who may create accounts. "closed": only the first account, created with
    // the one-time setup token (see src/setup.ts). "open": anyone (hosted
    // service, local development). Default: closed in production.
    NETRICS_SIGNUP: z.enum(["open", "closed"]).optional(),
    // The installation's terms and privacy policy (milestone 18): both or
    // neither. With both, sign-up asks for them to be accepted and the
    // account records the two addresses; the setup status reports them.
    NETRICS_TERMS_URL: termsAddress("NETRICS_TERMS_URL").optional(),
    NETRICS_PRIVACY_URL: termsAddress("NETRICS_PRIVACY_URL").optional(),
    // Optional fixed setup token (>= 24 chars) instead of a generated one
    // that is printed to the log, e.g. set by an install script.
    NETRICS_SETUP_TOKEN: z.string().min(24).optional(),
    // Sender address for auth emails; required with SMTP_URL.
    MAIL_FROM: z.string().min(3).optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    NETRICS_TRUSTED_PROXIES: trustedProxies,
    // Unset by default (self-hosting with one origin needs none).
    NETRICS_PROXY_SECRET: proxySecrets,
    // Per-client-IP limits on sign-in, sign-up and password reset (see
    // src/auth/rate-limit.ts). Default: on in production, off otherwise so
    // local development and tests are not throttled.
    NETRICS_AUTH_RATE_LIMIT: z.enum(["on", "off"]).optional(),
    NETRICS_ROLE: processRoleSchema.default("api"),
    // Local-debugging escape hatch for the privileged-role startup guard.
    // Refused in production.
    NETRICS_ALLOW_PRIVILEGED_DB: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    // The instance's Google OAuth app (ADR 0012), both or neither. Without
    // them Google connectors are listed as unavailable. The redirect URI to
    // register is <WEB_ORIGIN>/oauth/google/callback.
    NETRICS_OAUTH_GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    NETRICS_OAUTH_GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    // Display currency (#191): "ecb" lets the scheduler fetch the ECB euro
    // reference rates daily (egress to www.ecb.europa.eu only) and offers
    // converted amounts; "off" fetches nothing and keeps every amount per
    // currency. Read at runtime by the scheduler and the API alike.
    NETRICS_EXCHANGE_RATES: z.enum(["ecb", "off"]).default("ecb"),
    NETRICS_PREVIEW_CONNECTORS: previewConnectors,
    NETRICS_DATA_POLICY: z
      .string()
      .default("{}")
      .transform((value, ctx) => {
        try {
          return parseDataPolicyDefaults(
            dataPolicyOverrideSchema.parse(JSON.parse(value.trim() || "{}")),
          );
        } catch {
          ctx.addIssue({
            code: "custom",
            message:
              "NETRICS_DATA_POLICY must be a valid data policy JSON object",
          });
          return z.NEVER;
        }
      }),
    // The instance's default language (ADR 0016): "en" or "de"; unset is
    // English. Read at runtime; the web app reads the same variable.
    NETRICS_DEFAULT_LOCALE: localeSchema.optional(),
    // Workspace image quota (ADR 0015, section 5): images and total size in
    // MiB per workspace. Read at runtime; existing images above a lowered
    // quota stay, only new uploads are refused.
    NETRICS_IMAGE_QUOTA_COUNT: z.coerce
      .number()
      .int()
      .min(0)
      .max(100_000)
      .default(IMAGE_QUOTA_DEFAULT_COUNT),
    NETRICS_IMAGE_QUOTA_MIB: z.coerce
      .number()
      .int()
      .min(0)
      .max(100_000)
      .default(IMAGE_QUOTA_DEFAULT_BYTES / 1_048_576),
    // Custom API item images (milestone 13): their own workspace quota,
    // apart from uploads and resource icons. Images beyond it are skipped
    // and counted on the stream; existing ones stay.
    NETRICS_CUSTOM_API_IMAGE_QUOTA_COUNT: z.coerce
      .number()
      .int()
      .min(0)
      .max(100_000)
      .default(CUSTOM_API_IMAGE_QUOTA_DEFAULT_COUNT),
    NETRICS_CUSTOM_API_IMAGE_QUOTA_MIB: z.coerce
      .number()
      .int()
      .min(0)
      .max(100_000)
      .default(CUSTOM_API_IMAGE_QUOTA_DEFAULT_BYTES / 1_048_576),
    // Custom API limits (milestone 13): definitions per workspace (not
    // archived), streams per definition (never above the schema's 20),
    // custom-api connections per workspace, and the shortest refresh
    // interval a custom API connection may run at.
    NETRICS_CUSTOM_API_MAX_DEFINITIONS: z.coerce
      .number()
      .int()
      .min(1)
      .default(50),
    NETRICS_CUSTOM_API_MAX_STREAMS: z.coerce
      .number()
      .int()
      .min(1)
      .max(20)
      .default(20),
    NETRICS_CUSTOM_API_MAX_CONNECTIONS: z.coerce
      .number()
      .int()
      .min(1)
      .default(100),
    NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: customApiMinRefreshMinutes,
    // Self-hosting only: hosts or ranges custom API definitions may reach on
    // private networks (comma-separated, e.g.
    // `intranet.example,*.corp.example,10.20.0.0/16`). Metadata and
    // link-local addresses stay refused. The hosted service never sets it.
    NETRICS_CUSTOM_API_PRIVATE_HOSTS: z
      .string()
      .default("")
      .transform((value, ctx) => {
        try {
          return parsePrivateHostEntries(value.split(","));
        } catch (error) {
          ctx.addIssue({ code: "custom", message: (error as Error).message });
          return z.NEVER;
        }
      }),
    // Self-hosting only (#892): hosts or ranges the hosts a bundled
    // connector's configuration names (`configuredHosts`, a self-hosted
    // PostHog) may resolve to on private networks. Same entries as
    // NETRICS_CUSTOM_API_PRIVATE_HOSTS, applied to those configured hosts
    // only. The hosted service never sets it.
    NETRICS_CONNECTOR_PRIVATE_HOSTS: z
      .string()
      .default("")
      .transform((value, ctx) => {
        try {
          return parsePrivateHostEntries(value.split(","));
        } catch (error) {
          ctx.addIssue({ code: "custom", message: (error as Error).message });
          return z.NEVER;
        }
      }),
    APP_VERSION: z.string().min(1).default("0.0.0-dev"),
    GIT_SHA: z.string().min(1).default("dev"),
  })
  .superRefine((env, ctx) => {
    const production = env.NODE_ENV === "production";
    for (const [idKey, secretKey] of OAUTH_CLIENT_ENV) {
      const hasId = env[idKey] !== undefined;
      const hasSecret = env[secretKey] !== undefined;
      if (hasId !== hasSecret) {
        // Names the missing variable only; never echoes a value.
        const [missing, present] = hasId
          ? [secretKey, idKey]
          : [idKey, secretKey];
        ctx.addIssue({
          code: "custom",
          path: [missing],
          message: `${missing} is required when ${present} is set (set both or neither)`,
        });
      }
    }
    if (production && env.NETRICS_ROLE === "api") {
      for (const key of ["BETTER_AUTH_URL", "WEB_ORIGIN"] as const) {
        const value = env[key];
        if (!value || new URL(value).protocol !== "https:") {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} must be set to an https:// URL when NODE_ENV=production`,
          });
        }
      }
    }
    if (production && env.BETTER_AUTH_SECRET === DEV_BETTER_AUTH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET is the public development value",
      });
    }
    if (production && env.APP_ENCRYPTION_KEY === DEV_APP_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ENCRYPTION_KEY"],
        message: "APP_ENCRYPTION_KEY is the public development value",
      });
    }
    if (
      (env.NETRICS_TERMS_URL === undefined) !==
      (env.NETRICS_PRIVACY_URL === undefined)
    ) {
      const missing =
        env.NETRICS_TERMS_URL === undefined
          ? "NETRICS_TERMS_URL"
          : "NETRICS_PRIVACY_URL";
      ctx.addIssue({
        code: "custom",
        path: [missing],
        message:
          "NETRICS_TERMS_URL and NETRICS_PRIVACY_URL go together (set both or neither)",
      });
    }
    if (env.SMTP_URL && !env.MAIL_FROM) {
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_FROM"],
        message: "MAIL_FROM is required when SMTP_URL is set",
      });
    }
    if (production && env.NETRICS_ALLOW_PRIVILEGED_DB) {
      ctx.addIssue({
        code: "custom",
        path: ["NETRICS_ALLOW_PRIVILEGED_DB"],
        message:
          "NETRICS_ALLOW_PRIVILEGED_DB is not allowed when NODE_ENV=production",
      });
    }
    if (
      env.NODE_ENV === "production" &&
      env.NETRICS_ROLE === "api" &&
      !env.BETTER_AUTH_SECRET
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message:
          "BETTER_AUTH_SECRET (>= 32 chars) is required when NODE_ENV=production",
      });
    }
    // The scheduler only plans and claims; it never decrypts credentials.
    if (
      env.NODE_ENV === "production" &&
      env.NETRICS_ROLE !== "scheduler" &&
      !env.APP_ENCRYPTION_KEY
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ENCRYPTION_KEY"],
        message:
          "APP_ENCRYPTION_KEY (base64, 32 bytes) is required when NODE_ENV=production",
      });
    }
    if (
      env.NODE_ENV === "production" &&
      env.NETRICS_ROLE !== "api" &&
      !env.DATABASE_SCHEDULER_URL
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_SCHEDULER_URL"],
        message:
          "DATABASE_SCHEDULER_URL is required for worker/scheduler roles when NODE_ENV=production",
      });
    }
  })
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    host: env.HOST,
    databaseUrl: env.DATABASE_URL,
    databaseSchedulerUrl:
      env.DATABASE_SCHEDULER_URL ??
      "postgres://netrics_scheduler:netrics_scheduler@localhost:5433/netrics",
    databaseMigrationUrl: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL,
    schedulerPollMs: env.SCHEDULER_POLL_MS,
    workerPollMs: env.WORKER_POLL_MS,
    workerConcurrency: env.WORKER_CONCURRENCY,
    workerBackfillsPerApp: env.WORKER_BACKFILLS_PER_APP,
    betterAuthSecret: env.BETTER_AUTH_SECRET ?? DEV_BETTER_AUTH_SECRET,
    appEncryptionKey: env.APP_ENCRYPTION_KEY ?? DEV_APP_ENCRYPTION_KEY,
    appEncryptionKeysPrevious: env.APP_ENCRYPTION_KEYS_PREVIOUS,
    signup:
      env.NETRICS_SIGNUP ?? (env.NODE_ENV === "production" ? "closed" : "open"),
    setupToken: env.NETRICS_SETUP_TOKEN ?? null,
    betterAuthUrl: env.BETTER_AUTH_URL ?? "http://localhost:3001",
    webOrigin: env.WEB_ORIGIN ?? "http://localhost:3000",
    pairingUrl:
      env.NETRICS_PAIRING_URL ??
      new URL(
        "/devices/approve",
        env.WEB_ORIGIN ?? "http://localhost:3000",
      ).toString(),
    terms:
      env.NETRICS_TERMS_URL !== undefined &&
      env.NETRICS_PRIVACY_URL !== undefined
        ? ({
            termsUrl: env.NETRICS_TERMS_URL,
            privacyUrl: env.NETRICS_PRIVACY_URL,
          } satisfies Terms)
        : null,
    smtp:
      env.SMTP_URL && env.MAIL_FROM
        ? { url: env.SMTP_URL, from: env.MAIL_FROM }
        : null,
    logLevel: env.LOG_LEVEL,
    trustedProxies: env.NETRICS_TRUSTED_PROXIES,
    proxySecrets: env.NETRICS_PROXY_SECRET.map((value) => new Secret(value)),
    authRateLimit:
      (env.NETRICS_AUTH_RATE_LIMIT ??
        (env.NODE_ENV === "production" ? "on" : "off")) === "on",
    role: env.NETRICS_ROLE,
    allowPrivilegedDb: env.NETRICS_ALLOW_PRIVILEGED_DB,
    // OAuth clients by provider id; null when the provider is unconfigured.
    oauthClients: {
      google:
        env.NETRICS_OAUTH_GOOGLE_CLIENT_ID &&
        env.NETRICS_OAUTH_GOOGLE_CLIENT_SECRET
          ? {
              clientId: env.NETRICS_OAUTH_GOOGLE_CLIENT_ID,
              clientSecret: new Secret(env.NETRICS_OAUTH_GOOGLE_CLIENT_SECRET),
            }
          : null,
    } satisfies Record<string, OAuthClientConfig | null>,
    exchangeRates: env.NETRICS_EXCHANGE_RATES === "ecb",
    previewConnectors: env.NETRICS_PREVIEW_CONNECTORS.enabled,
    previewConnectorsIgnored: env.NETRICS_PREVIEW_CONNECTORS.ignored,
    dataPolicy: env.NETRICS_DATA_POLICY,
    defaultLocale: env.NETRICS_DEFAULT_LOCALE ?? null,
    imageQuota: {
      maxCount: env.NETRICS_IMAGE_QUOTA_COUNT,
      maxBytes: env.NETRICS_IMAGE_QUOTA_MIB * 1_048_576,
    },
    customApiImageQuota: {
      maxCount: env.NETRICS_CUSTOM_API_IMAGE_QUOTA_COUNT,
      maxBytes: env.NETRICS_CUSTOM_API_IMAGE_QUOTA_MIB * 1_048_576,
    },
    customApiPrivateHosts: env.NETRICS_CUSTOM_API_PRIVATE_HOSTS,
    connectorPrivateHosts: env.NETRICS_CONNECTOR_PRIVATE_HOSTS,
    customApi: {
      maxDefinitions: env.NETRICS_CUSTOM_API_MAX_DEFINITIONS,
      maxStreams: env.NETRICS_CUSTOM_API_MAX_STREAMS,
      maxConnections: env.NETRICS_CUSTOM_API_MAX_CONNECTIONS,
      minRefreshMinutes: env.NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES,
    } satisfies CustomApiInstanceConfig,
    version: env.APP_VERSION,
    commit: env.GIT_SHA,
  }));

export type Config = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/**
 * Empty values count as unset: deployment tools (Compose `${VAR:-}`, env
 * templates) pass optional settings as empty strings.
 */
function withoutEmptyValues(
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== "",
    ),
  );
}

function formatIssues(error: z.ZodError): string {
  const details = error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
  return `Invalid environment configuration. Fix the following variables:\n${details}`;
}

// Role passwords are secrets for long-lived login roles; require real length
// in production.
const rolePasswordSchema = z.string().min(1);

/**
 * Configuration for `migrate` only. It needs the owner connection and the
 * role passwords to provision — not the runtime secrets of api/worker.
 */
const migrationEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_MIGRATION_URL: z.url().optional(),
    DATABASE_URL: z.url().optional(),
    NETRICS_APP_DB_PASSWORD: rolePasswordSchema.optional(),
    NETRICS_SCHEDULER_DB_PASSWORD: rolePasswordSchema.optional(),
    // migrate syncs the connector catalog, so it reads the same opt-in.
    NETRICS_PREVIEW_CONNECTORS: previewConnectors,
    // ... and reconciles the custom API connections' sync intervals with
    // the instance minimum (#962); the api and the worker read it too.
    NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: customApiMinRefreshMinutes,
    APP_VERSION: z.string().min(1).default("0.0.0-dev"),
    GIT_SHA: z.string().min(1).default("dev"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") {
      return;
    }
    for (const key of [
      "NETRICS_APP_DB_PASSWORD",
      "NETRICS_SCHEDULER_DB_PASSWORD",
    ] as const) {
      const value = env[key];
      if (value !== undefined && value.length < 24) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} must be at least 24 characters when NODE_ENV=production`,
        });
      }
    }
  })
  .transform((env) => {
    const production = env.NODE_ENV === "production";
    return {
      nodeEnv: env.NODE_ENV,
      databaseMigrationUrl:
        env.DATABASE_MIGRATION_URL ??
        env.DATABASE_URL ??
        "postgres://netrics:netrics@localhost:5433/netrics",
      // Outside production, provision the well-known dev passwords so local
      // setups work with zero configuration.
      rolePasswords: {
        netrics_app:
          env.NETRICS_APP_DB_PASSWORD ??
          (production ? undefined : "netrics_app"),
        netrics_scheduler:
          env.NETRICS_SCHEDULER_DB_PASSWORD ??
          (production ? undefined : "netrics_scheduler"),
      },
      previewConnectors: env.NETRICS_PREVIEW_CONNECTORS.enabled,
      previewConnectorsIgnored: env.NETRICS_PREVIEW_CONNECTORS.ignored,
      customApiMinRefreshMinutes: env.NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES,
      version: env.APP_VERSION,
      commit: env.GIT_SHA,
    };
  });

export type MigrationConfig = z.infer<typeof migrationEnvSchema>;

/** The credential keyring settings alone (operator CLI re-encryption). */
const keyringEnvSchema = z.object({
  APP_ENCRYPTION_KEY: base64Key("APP_ENCRYPTION_KEY"),
  APP_ENCRYPTION_KEYS_PREVIOUS: previousKeys,
});

export function loadKeyringConfig(
  env: Record<string, string | undefined> = process.env,
): { appEncryptionKey: string; appEncryptionKeysPrevious: string[] } {
  const result = keyringEnvSchema.safeParse(withoutEmptyValues(env));
  if (!result.success) {
    throw new ConfigError(formatIssues(result.error));
  }
  return {
    appEncryptionKey: result.data.APP_ENCRYPTION_KEY,
    appEncryptionKeysPrevious: result.data.APP_ENCRYPTION_KEYS_PREVIOUS,
  };
}

export function loadMigrationConfig(
  env: Record<string, string | undefined> = process.env,
): MigrationConfig {
  const result = migrationEnvSchema.safeParse(withoutEmptyValues(env));
  if (!result.success) {
    throw new ConfigError(formatIssues(result.error));
  }
  return result.data;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): Config {
  const result = envSchema.safeParse(withoutEmptyValues(env));
  if (!result.success) {
    throw new ConfigError(formatIssues(result.error));
  }
  return result.data;
}
