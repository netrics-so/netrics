import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// drizzle-orm has no built-in bytea column; postgres.js maps it to Buffer.
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const schemaInfo = pgTable("schema_info", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// users is installation-level: no tenant RLS (see migration 0001).
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authUserId: text("auth_user_id").unique(),
    email: text("email").notNull().unique(),
    displayName: text("display_name").notNull(),
    // May use the installation admin API (/v1/admin/*). The first-run setup
    // account is one; installation-level, never granted by a workspace role.
    isInstanceAdmin: boolean("is_instance_admin").notNull().default(false),
    // The user's language (ADR 0016); null follows the instance default and
    // the browser. The API validates against SUPPORTED_LOCALES; the check
    // only guards the shape, so adding a language needs no migration.
    locale: text("locale"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Terms acceptance (milestone 18): when the account accepted the
    // installation's terms and privacy policy, and their two addresses as
    // accepted, copied from the login record (auth.user) when the row is
    // provisioned. Null for accounts made before, by first setup, or on an
    // installation without terms. Not exposed by /v1/me.
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    termsUrl: text("terms_url"),
    privacyUrl: text("privacy_url"),
  },
  (table) => [
    check(
      "users_locale_format",
      sql`${table.locale} is null or ${table.locale} ~ '^[a-z]{2,3}$'`,
    ),
  ],
);

// Bearer tokens for non-session principals (ADR 0009): installation service
// accounts ("service") and, later, paired screens ("device"). Only the
// SHA-256 of the token is stored. Installation-level; the application role
// has no grant on this table and resolves tokens only through
// resolve_principal_token().
export const principalTokens = pgTable(
  "principal_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    scopes: text("scopes").array().notNull(),
    // Devices belong to one workspace; service accounts to none.
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    // The device a "device" token belongs to (ADR 0011).
    deviceId: uuid("device_id").references(() => devices.id, {
      onDelete: "cascade",
    }),
    // Device refresh rotation (ADR 0011): the refresh token a token pair was
    // issued for, and when a refresh token was exchanged for a new pair.
    parentId: uuid("parent_id"),
    // An access token issued by a rotation: the refresh token issued with
    // it (#992), so a pair can be revoked as one when a sibling pair wins.
    refreshId: uuid("refresh_id"),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "principal_tokens_kind_valid",
      sql`${table.kind} in ('service', 'device')`,
    ),
    check(
      "principal_tokens_device_workspace",
      sql`(${table.kind} = 'device') = (${table.workspaceId} is not null)`,
    ),
    check(
      "principal_tokens_device_id",
      sql`(${table.kind} = 'device') = (${table.deviceId} is not null)`,
    ),
    index("principal_tokens_device_idx").on(table.deviceId),
    index("principal_tokens_parent_idx").on(table.parentId),
  ],
);

// Installation-level, single row: the one-time token that authorizes creating
// the first account while public sign-up is closed (see apps/server/src/setup.ts).
// Only the SHA-256 of the token is stored.
export const installationSetup = pgTable(
  "installation_setup",
  {
    id: smallint("id").primaryKey().default(1),
    tokenHash: text("token_hash").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    ownerUserId: uuid("owner_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [check("installation_setup_singleton", sql`${table.id} = 1`)],
);

// Installation-level (no tenant RLS, no workspace_id): one row per
// confirmation mail sent to an unproven address (`send`) and per address
// change (`change`), counted per account and per client address to bound
// the mails (milestone 18, address confirmation). Rows are inserted, read
// and deleted, never updated (migration 0113 revokes UPDATE).
export const emailConfirmationSends = pgTable(
  "email_confirmation_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    clientAddress: text("client_address").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "email_confirmation_sends_kind",
      sql`${table.kind} in ('send', 'change')`,
    ),
    index("email_confirmation_sends_user_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("email_confirmation_sends_client_idx").on(
      table.clientAddress,
      table.createdAt,
    ),
  ],
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    // IANA zone for "today" and daily buckets (#48); validated by the API.
    timeZone: text("time_zone").notNull().default("UTC"),
    // Amounts of "currency_minor" metrics converted into this ISO 4217 code
    // with ECB reference rates (#191); null shows them per currency (exact).
    displayCurrency: text("display_currency"),
    // The language of the workspace's screens (kiosk, Apple TV; ADR 0016);
    // null follows the instance default.
    screenLocale: text("screen_locale"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Set when an owner deleted the workspace (#839): from then on it has no
    // members, invitations or live screens, and a `workspace.purge` job
    // removes its data and finally this row (migration 0094).
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "workspaces_screen_locale_format",
      sql`${table.screenLocale} is null or ${table.screenLocale} ~ '^[a-z]{2,3}$'`,
    ),
    // enqueue_workspace_purges scans the few deleted workspaces.
    index("workspaces_deleted_idx")
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    activeProjectId: uuid("active_project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique().on(table.workspaceId, table.userId),
    check(
      "memberships_role_valid",
      sql`${table.role} in ('owner', 'admin', 'editor', 'viewer')`,
    ),
  ],
);

// Workspace invitations. Membership is granted only when the invited person
// accepts with the token, which proves access to the invited mailbox (or,
// with delivery "manual", that the inviting admin handed it over). Only the
// SHA-256 of the token is stored. Rows are never deleted: revoked/accepted
// invitations stay as history.
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // Stored lowercase; compared case-insensitively with account emails.
    email: text("email").notNull(),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    // "email": the link was mailed to the invitee; "manual": shown to the
    // inviting admin to hand over (no email transport configured).
    delivery: text("delivery").notNull(),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedByUserId: uuid("accepted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "invitations_role_valid",
      sql`${table.role} in ('owner', 'admin', 'editor', 'viewer')`,
    ),
    check(
      "invitations_delivery_valid",
      sql`${table.delivery} in ('email', 'manual')`,
    ),
    check(
      "invitations_email_lowercase",
      sql`${table.email} = lower(${table.email})`,
    ),
    // At most one open invitation per address and workspace.
    uniqueIndex("invitations_open_email")
      .on(table.workspaceId, table.email)
      .where(sql`${table.acceptedAt} is null and ${table.revokedAt} is null`),
  ],
);

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  // Archived projects are hidden from navigation and pickers; their items
  // keep working on published dashboards and paired screens (#572).
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// audit_events is append-only: netrics_app gets SELECT/INSERT only, and the
// RLS policies (migration 0001) grant no UPDATE/DELETE path. Events older
// than AUDIT_EVENT_RETENTION_MONTHS are deleted by the scheduler through the
// owner-role prune_security_records (migration 0029).
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    action: text("action").notNull(),
    target: text("target").notNull().default(""),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("audit_events_created_at_idx").on(table.createdAt)],
);

// Installation-level connector catalog (synced from the bundle at boot): no
// tenant RLS.
export const connectors = pgTable("connectors", {
  id: text("id").primaryKey(),
  version: text("version").notNull(),
  manifest: jsonb("manifest").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ECB euro reference rates (#191): installation-level reference data, no
// tenant RLS. netrics_app only reads; the scheduler's rate job writes.
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    currency: text("currency").notNull(),
    // Units of the currency per euro, exact (numeric, never a float).
    unitsPerEur: numeric("units_per_eur").notNull(),
    source: text("source").notNull().default("ecb"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "exchange_rates_pk",
      columns: [table.source, table.rateDate, table.currency],
    }),
    check(
      "exchange_rates_currency_valid",
      sql`${table.currency} ~ '^[A-Z]{3}$'`,
    ),
    check("exchange_rates_rate_positive", sql`${table.unitsPerEur} > 0`),
  ],
);

// Installation-level metric catalog: no tenant RLS.
export const metricDefinitions = pgTable(
  "metric_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => connectors.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    kind: text("kind").notNull(),
    unit: text("unit").notNull(),
    // Time resolution (see the connector SDK): "day"/"hour" values are
    // stamped at the UTC bucket start, "instant" values are point readings.
    granularity: text("granularity").notNull(),
    dimensions: jsonb("dimensions").notNull(),
    aggregations: jsonb("aggregations").notNull(),
    // Which way is good for the metric: "higher" or "lower" (#136).
    better: text("better").notNull().default("higher"),
    // "primary" or "helper": helpers feed derived values and are not offered
    // for tiles (#166).
    role: text("role").notNull().default("primary"),
  },
  (table) => [
    unique().on(table.connectorId, table.key),
    check(
      "metric_definitions_better_valid",
      sql`${table.better} in ('higher', 'lower')`,
    ),
    check(
      "metric_definitions_role_valid",
      sql`${table.role} in ('primary', 'helper')`,
    ),
    check(
      "metric_definitions_kind_valid",
      sql`${table.kind} in ('gauge', 'delta', 'counter')`,
    ),
    check(
      "metric_definitions_granularity_valid",
      sql`${table.granularity} in ('day', 'hour', 'instant')`,
    ),
  ],
);

// Custom API definitions (milestone 13, #803): a workspace's own API
// description, stored as immutable versions. The definition row carries the
// current version number and a copy of its name for lists; definitions are
// archived, never deleted by the app.
//
// A draft (#1188) is the builder's unfinished input: status 'draft',
// current_version 0, no version rows, the input in `draft`
// ({ step, state }), never archived. It has no version a connection could
// pin. Finishing it inserts version 1 and makes it 'ready'. Drafts are
// the only rows netrics_app may delete (a restrictive RLS policy).
export const customApiDefinitions = pgTable(
  "custom_api_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    status: text("status").notNull().default("ready"),
    draft: jsonb("draft"),
    currentVersion: integer("current_version").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("custom_api_definitions_id_workspace_unique").on(
      table.id,
      table.workspaceId,
    ),
    index("custom_api_definitions_workspace_archived_idx").on(
      table.workspaceId,
      table.archivedAt,
    ),
    check(
      "custom_api_definitions_status_shape",
      sql`case ${table.status} when 'ready' then ${table.currentVersion} > 0 and ${table.draft} is null when 'draft' then ${table.currentVersion} = 0 and coalesce(jsonb_typeof(${table.draft}) = 'object', false) and ${table.archivedAt} is null else false end`,
    ),
  ],
);

// One immutable version of a definition (netrics_app: SELECT and INSERT
// only). `document` is the validated definition (no secrets);
// `dataset_versions` maps each stream key to its dataset schema version.
export const customApiDefinitionVersions = pgTable(
  "custom_api_definition_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    definitionId: uuid("definition_id").notNull(),
    version: integer("version").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    document: jsonb("document").notNull(),
    documentSha256: text("document_sha256").notNull(),
    datasetVersions: jsonb("dataset_versions").notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "custom_api_definition_versions_definition_fk",
      columns: [table.definitionId, table.workspaceId],
      foreignColumns: [
        customApiDefinitions.id,
        customApiDefinitions.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("custom_api_definition_versions_definition_version_unique").on(
      table.definitionId,
      table.version,
    ),
    unique("custom_api_definition_versions_id_workspace_unique").on(
      table.id,
      table.workspaceId,
    ),
    check(
      "custom_api_definition_versions_version_positive",
      sql`${table.version} > 0`,
    ),
    check(
      "custom_api_definition_versions_document_object",
      sql`jsonb_typeof(${table.document}) = 'object'`,
    ),
    check(
      "custom_api_definition_versions_dataset_versions_object",
      sql`jsonb_typeof(${table.datasetVersions}) = 'object'`,
    ),
    check(
      "custom_api_definition_versions_sha256",
      sql`${table.documentSha256} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    connectorId: text("connector_id")
      .notNull()
      .references(() => connectors.id),
    name: text("name").notNull(),
    config: jsonb("config").notNull().default({}),
    // AES-256-GCM envelope (apps/server/src/credentials.ts). Only code paths
    // that decrypt may read this; never select it into API responses.
    credentialsEncrypted: bytea("credentials_encrypted"),
    // Created by an OAuth callback and not finished yet (ADR 0012): it holds
    // the grant but not the connector config (e.g. the property), so it is
    // not scheduled and the web app shows "Finish setup".
    setupPending: boolean("setup_pending").notNull().default(false),
    // Dataset retention chosen for this connection (#492): dataset key →
    // days, or null to keep until deleted. Datasets without an entry follow
    // `retentionFallback`: "preset" (personal data 90 days, otherwise the
    // connector's declared default) or "connector" (the declared default;
    // connections that existed before per-connection retention). The
    // workspace maximum still caps every value.
    retentionChoice: jsonb("retention_choice").notNull().default({}),
    retentionFallback: text("retention_fallback").notNull().default("preset"),
    // preset: nobody chose yet; chosen: a person saved it; migrated: recorded
    // from the previous effective retention by migration 0061.
    retentionBasis: text("retention_basis").notNull().default("preset"),
    retentionChosenBy: uuid("retention_chosen_by").references(() => users.id, {
      onDelete: "set null",
    }),
    retentionChosenAt: timestamp("retention_chosen_at", {
      withTimezone: true,
    }),
    // The custom API definition version and environment a custom-api
    // connection runs (milestone 13); both null for bundled connectors.
    customApiDefinitionVersionId: uuid("custom_api_definition_version_id"),
    customApiEnvironmentId: text("custom_api_environment_id"),
    // The sync interval a person chose for this connection (#962), in
    // seconds; null follows the connector's default (a custom API's
    // definition). The effective value is denormalized onto
    // connection_state.poll_interval_seconds, which the scheduler reads.
    syncIntervalSeconds: integer("sync_interval_seconds"),
    // Datasets of the connector a person turned off for this connection
    // (#964), by dataset key (a custom API's stream key). Only datasets
    // the manifest declares optional count; a sync does not fetch them,
    // and their stored rows stay readable. Empty: every dataset is synced.
    disabledDatasets: text("disabled_datasets")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // 'draft': a custom API builder's test connection (milestone 13, #806):
    // never scheduled, hidden from every connection path, no pin, deleted by
    // prune_draft_connections 24 hours after it was last touched.
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // Target of composite foreign keys that pin rows to the connection's
  // workspace (dashboard_tiles).
  (table) => [
    unique("connections_id_workspace_unique").on(table.id, table.workspaceId),
    check(
      "connections_retention_choice_object",
      sql`jsonb_typeof(${table.retentionChoice}) = 'object'`,
    ),
    check(
      "connections_retention_fallback_valid",
      sql`${table.retentionFallback} in ('preset','connector')`,
    ),
    check(
      "connections_retention_basis_valid",
      sql`${table.retentionBasis} in ('preset','chosen','migrated')`,
    ),
    // NO ACTION: the app never deletes versions; a workspace deletion that
    // cascades to both is checked at the end of the statement.
    foreignKey({
      name: "connections_custom_api_version_fk",
      columns: [table.customApiDefinitionVersionId, table.workspaceId],
      foreignColumns: [
        customApiDefinitionVersions.id,
        customApiDefinitionVersions.workspaceId,
      ],
    }),
    // A draft has no pin; promotion sets both columns in the same UPDATE as
    // status = 'active'.
    check(
      "connections_custom_api_pin",
      sql`case when ${table.status} = 'draft' then ${table.customApiDefinitionVersionId} is null and ${table.customApiEnvironmentId} is null else (${table.connectorId} = 'custom-api') = (${table.customApiDefinitionVersionId} is not null) and (${table.customApiDefinitionVersionId} is null) = (${table.customApiEnvironmentId} is null) end`,
    ),
    check(
      "connections_sync_interval_positive",
      sql`${table.syncIntervalSeconds} is null or ${table.syncIntervalSeconds} > 0`,
    ),
    check(
      "connections_status_valid",
      sql`${table.status} in ('active','draft')`,
    ),
    check(
      "connections_draft_custom_api",
      sql`${table.status} <> 'draft' or ${table.connectorId} = 'custom-api'`,
    ),
    index("connections_custom_api_version_idx").on(
      table.workspaceId,
      table.customApiDefinitionVersionId,
    ),
    index("connections_draft_updated_idx")
      .on(table.updatedAt)
      .where(sql`${table.status} = 'draft'`),
  ],
);

// Test requests of the custom API builder per workspace in a fixed one-minute
// window (milestone 13, #806), counted here so the limit holds across API
// replicas.
export const customApiTestRate = pgTable(
  "custom_api_test_rate",
  {
    workspaceId: uuid("workspace_id")
      .primaryKey()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    check("custom_api_test_rate_count_nonnegative", sql`${table.count} >= 0`),
  ],
);

export const connectionState = pgTable(
  "connection_state",
  {
    connectionId: uuid("connection_id")
      .primaryKey()
      .references(() => connections.id, { onDelete: "cascade" }),
    // Denormalized from connections so RLS can scope without a join.
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    nextDueAt: timestamp("next_due_at", { withTimezone: true }),
    // Denormalized from the connector manifest's minRefreshIntervalSeconds by
    // the API at connection-creation time, or the connection's own interval
    // (connections.sync_interval_seconds, #962): the scheduler plans due
    // syncs from connection_state alone (it has no grant on connections, so manifest
    // lookups are impossible by design). See migration 0006.
    pollIntervalSeconds: integer("poll_interval_seconds")
      .notNull()
      .default(300),
    // The connector's opaque cursor: stored and handed back unchanged, never
    // read by the host (#758).
    cursor: text("cursor"),
    // The cursor is a page checkpoint of a run that has not finished (#928):
    // set with every page that commits before the last, cleared when a run
    // succeeds. A run that starts from it resumes a page, never a run's
    // first one, so the connector may not skip it.
    cursorMidRun: boolean("cursor_mid_run").notNull().default(false),
    // Where the next incremental window starts (#758): the done result's
    // nextFrom, else the end of the last succeeded window. Null before the
    // first success; the last success stands in then.
    nextFrom: timestamp("next_from", { withTimezone: true }),
    // The connection.backfill job whose window the cursor continues (#153).
    // A backfill job starts at its window start unless this is its own id,
    // so a new backfill reads the whole window while a retried or reclaimed
    // one resumes from its checkpoint. No foreign key: job rows are pruned.
    backfillJobId: uuid("backfill_job_id"),
    authState: text("auth_state").notNull().default("ok"),
    // Why the connection needs reauthorization (ADR 0012); set only with
    // auth_state needs_reauthorization.
    authReason: text("auth_reason"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    // Failed syncs in a row (#1193): a sync is one job with its automatic
    // retries, so only its first failed attempt counts; a requested sync
    // (Sync now, Try again) counts again even when it runs the waiting
    // retry. consecutive_failures counts every attempt. Both are 0 after a
    // success.
    failedSyncs: integer("failed_syncs").notNull().default(0),
    // The job whose failure failed_syncs counted last; null once a sync is
    // requested or succeeds. No foreign key: job rows are pruned.
    failedSyncJobId: uuid("failed_sync_job_id"),
    // The provider's request limit is used up until then (#781): the sync
    // engine runs no job of the connection before it. Not a failure: the
    // auth state and consecutive failures stay as they were. Cleared by the
    // next successful run; a past value means nothing.
    rateLimitedUntil: timestamp("rate_limited_until", { withTimezone: true }),
    // Builder drafts only (#828): a test request of the draft runs until
    // then, in whichever API process took it; a second test of the same
    // draft is refused meanwhile. Cleared when the test ends; a past value
    // (a process that died mid-test) means nothing.
    customApiTestUntil: timestamp("custom_api_test_until", {
      withTimezone: true,
    }),
    // The connector's datasets ({key: schema version}) that the last
    // succeeded backfill read over the whole window (#617). A dataset the
    // connector declares but this map lacks, or has at another version, was
    // only filled by incremental runs: its history is incomplete. Null for
    // connections from before #617; the sync engine derives it once.
    backfilledDatasets: jsonb("backfilled_datasets").$type<
      Record<string, number>
    >(),
    // The datasets the backfill job in backfill_job_id reads (#617), taken
    // when it starts and narrowed to what every worker that resumed it
    // declared: what its success records, never more than it read.
    backfillJobDatasets: jsonb("backfill_job_datasets").$type<
      Record<string, number>
    >(),
    // The datasets an automatic backfill was last queued for (#617), when,
    // and how often for this set: a failed one is retried once after a day,
    // not on every sync.
    backfillRequestedDatasets: jsonb("backfill_requested_datasets").$type<
      Record<string, number>
    >(),
    backfillRequestedAt: timestamp("backfill_requested_at", {
      withTimezone: true,
    }),
    backfillRequestCount: integer("backfill_request_count")
      .notNull()
      .default(0),
    // Datasets turned on again (#964) whose missed history a backfill has
    // not read yet: queued for after the next incremental run whether or
    // not rows are stored (an empty dataset, or rows retention removed),
    // cleared once a succeeded backfill records the dataset.
    datasetCatchUp: text("dataset_catch_up")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Refreshes a sync must not continue (#1023), by dataset key: an
    // earlier page came while the dataset was off, or was removed. Their
    // later pages are skipped; a gap in any other refresh fails as ever.
    interruptedRefreshes: jsonb("interrupted_refreshes")
      .$type<Record<string, string[]>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Where the connection's read history starts (#378): the start of the
    // window the last backfill read completely, set when a backfill
    // succeeds and cleared when one fails. Null: no complete history is
    // known, so an empty window is never taken for a zero.
    historyFrom: timestamp("history_from", { withTimezone: true }),
    // When an attempt of the connection's latest backfill failed (#787):
    // set with every failed backfill run, cleared when a backfill succeeds.
    // While no backfill waits or runs it says that the last one ended
    // without reading its window (its retries used up): the history is
    // incomplete until one succeeds. Kept apart from history_from, which is
    // also null when the start is only unknown, and from the jobs and sync
    // runs, which the history retention prunes.
    backfillFailedAt: timestamp("backfill_failed_at", { withTimezone: true }),
    // When a member last asked to reload the history (#617): rate limit.
    historyReloadRequestedAt: timestamp("history_reload_requested_at", {
      withTimezone: true,
    }),
  },
  (table) => [
    check(
      "connection_state_auth_state_valid",
      sql`${table.authState} in ('ok', 'auth_failed', 'needs_reauthorization', 'outage')`,
    ),
    check(
      "connection_state_auth_reason_valid",
      sql`${table.authReason} in ('invalid_grant', 'scope_missing')`,
    ),
    check(
      "connection_state_auth_reason_state",
      sql`${table.authReason} is null or ${table.authState} = 'needs_reauthorization'`,
    ),
  ],
);

// What a connection's provider calls its resources (#194): the names of the
// apps, projects or properties that observations carry in their `resource`
// dimension, from the connector's discover. Refreshed by the sync engine at
// most daily; a resource that disappears keeps its last name, since its
// history stays. Only names are kept, never credentials or metadata.
//
// A row may also name the value of another dimension (#374, #394: an Apple
// Ads campaign or ad group, kind = the dimension). Provider IDs of different
// kinds can be equal (an app, a campaign and an ad group with one ID), so
// the kind is part of the key: each keeps its own name.
export const connectionResources = pgTable(
  "connection_resources",
  {
    connectionId: uuid("connection_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    resourceId: text("resource_id").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    discoveredAt: timestamp("discovered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // The web domains discover reported for the resource (#987), normalized
    // (normalizeDomains); null until a discovery reports them, and for
    // connectors that know none. Only suggestions read them.
    domains: text("domains").array(),
  },
  (table) => [
    primaryKey({
      columns: [table.connectionId, table.resourceId, table.kind],
    }),
    foreignKey({
      name: "connection_resources_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("connection_resources_workspace_idx").on(table.workspaceId),
  ],
);

// How far a connection's data reaches per freshness stream (ADR 0025 §4,
// #702): one row per connection × stream × resource ('' for the connection
// entry), written with a succeeded run's final commit. data_through is the
// provider's last complete day in time_zone and never moves back; the
// expected times drive the next sync (§5). No personal data; the rows go
// with the connection.
export const connectionFreshness = pgTable(
  "connection_freshness",
  {
    workspaceId: uuid("workspace_id").notNull(),
    connectionId: uuid("connection_id").notNull(),
    stream: text("stream").notNull(),
    resource: text("resource").notNull().default(""),
    dataThrough: date("data_through", { mode: "string" }),
    timeZone: text("time_zone"),
    expectedFrom: timestamp("expected_from", { withTimezone: true }),
    nextExpectedAt: timestamp("next_expected_at", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    advancedAt: timestamp("advanced_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({
      columns: [table.connectionId, table.stream, table.resource],
    }),
    foreignKey({
      name: "connection_freshness_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("connection_freshness_workspace_idx").on(table.workspaceId),
    check(
      "connection_freshness_stream_length",
      sql`char_length(${table.stream}) between 1 and 64`,
    ),
    check(
      "connection_freshness_resource_length",
      sql`char_length(${table.resource}) <= 200`,
    ),
    check(
      "connection_freshness_zone_with_date",
      sql`(${table.dataThrough} is null) = (${table.timeZone} is null)`,
    ),
    check(
      "connection_freshness_expected_order",
      sql`${table.expectedFrom} is null or (${table.nextExpectedAt} is not null and ${table.expectedFrom} <= ${table.nextExpectedAt})`,
    ),
  ],
);

// Recent customer reviews with their text (ADR 0019 §11, #334), for the
// latest-review widget. The nickname is personal data and the text user
// content: lengths are capped in the database, the hourly maintenance keeps
// the newest 50 per app and none older than 90 days (prune_app_reviews),
// and the rows go with the connection, its workspace or its reviews key.
// Keyed by connection and provider id, so a second review source (Google
// Play) uses the same table.
export const appReviews = pgTable(
  "app_reviews",
  {
    connectionId: uuid("connection_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    providerReviewId: text("provider_review_id").notNull(),
    resourceId: text("resource_id").notNull(),
    rating: smallint("rating").notNull(),
    title: text("title"),
    body: text("body"),
    author: text("author"),
    territory: text("territory"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    ingestedAt: timestamp("ingested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.connectionId, table.providerReviewId] }),
    foreignKey({
      name: "app_reviews_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("app_reviews_workspace_idx").on(table.workspaceId),
    index("app_reviews_resource_created_idx").on(
      table.connectionId,
      table.resourceId,
      table.createdAt.desc(),
    ),
    index("app_reviews_created_at_idx").on(table.createdAt),
    check("app_reviews_rating", sql`${table.rating} between 1 and 5`),
    check("app_reviews_title_length", sql`char_length(${table.title}) <= 300`),
    check("app_reviews_body_length", sql`char_length(${table.body}) <= 4000`),
    check(
      "app_reviews_author_length",
      sql`char_length(${table.author}) <= 100`,
    ),
    check("app_reviews_territory", sql`${table.territory} ~ '^[A-Z]{2}$'`),
  ],
);

// (connection_id, source_identity) is the idempotency key: re-ingesting the
// same source observation is a no-op (ON CONFLICT DO NOTHING).
// One value of one series at one time (ADR 0008). The key (connection,
// metric, series, timestamp) includes the timestamp so the table can be
// range-partitioned by time; series_key is derived by the database from the
// canonical jsonb text of the dimensions, so no code path can compute it
// differently. Re-ingesting a key with a different value is a revision and
// updates the row; an identical value is a no-op.
export const observations = pgTable(
  "observations",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    metricDefinitionId: uuid("metric_definition_id")
      .notNull()
      .references(() => metricDefinitions.id),
    dimensions: jsonb("dimensions").notNull().default({}),
    seriesKey: text("series_key")
      .notNull()
      .generatedAlwaysAs(sql`md5(dimensions::text)`),
    sourceTimestamp: timestamp("source_timestamp", {
      withTimezone: true,
    }).notNull(),
    value: doublePrecision("value").notNull(),
    ingestedAt: timestamp("ingested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "observations_pkey",
      columns: [
        table.connectionId,
        table.metricDefinitionId,
        table.seriesKey,
        table.sourceTimestamp,
      ],
    }),
    index("observations_workspace_metric_time_idx").on(
      table.workspaceId,
      table.metricDefinitionId,
      table.sourceTimestamp,
    ),
  ],
);

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    requestedFrom: timestamp("requested_from", {
      withTimezone: true,
    }).notNull(),
    requestedTo: timestamp("requested_to", { withTimezone: true }).notNull(),
    cursorBefore: text("cursor_before"),
    cursorAfter: text("cursor_after"),
    attempt: integer("attempt").notNull(),
    status: text("status").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    errorClass: text("error_class"),
    // Already redacted by the writer; must never carry credential material.
    errorMessage: text("error_message"),
    // The stable reason of the failure, when it has a known one (#795):
    // clients translate by it; the message stays the English fallback. A
    // fixed word such as "apple_ads.invalid_client", never provider text.
    errorCode: text("error_code"),
    observationsWritten: integer("observations_written").notNull().default(0),
  },
  (table) => [
    check(
      "sync_runs_mode_valid",
      sql`${table.mode} in ('backfill', 'incremental')`,
    ),
    check(
      "sync_runs_status_valid",
      sql`${table.status} in ('running', 'succeeded', 'failed', 'continued')`,
    ),
    check(
      "sync_runs_error_class_valid",
      sql`${table.errorClass} in ('auth', 'transient', 'contract', 'budget', 'rate_limited')`,
    ),
    check(
      "sync_runs_error_code_valid",
      sql`${table.errorCode} ~ '^[a-z0-9]+([._][a-z0-9]+)*$' and length(${table.errorCode}) <= 64`,
    ),
    index("sync_runs_connection_started_idx").on(
      table.connectionId,
      table.startedAt.desc(),
    ),
    // The workspace-wide run list and its 24-hour summary (stage 2).
    index("sync_runs_workspace_started_idx").on(
      table.workspaceId,
      table.startedAt.desc(),
    ),
  ],
);

// Installation-level ops data (no tenant RLS): which worker/scheduler
// processes are alive. netrics_app is read-only (admin UI); only the
// scheduler role writes (migration 0006).
export const workerHeartbeats = pgTable(
  "worker_heartbeats",
  {
    workerId: text("worker_id").primaryKey(),
    role: text("role").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb("metadata").notNull().default({}),
  },
  (table) => [
    check(
      "worker_heartbeats_role_valid",
      sql`${table.role} in ('worker', 'scheduler')`,
    ),
  ],
);

// Durable job queue (ADR 0006). RLS: netrics_app is tenant-scoped (enqueue +
// retry within its workspace), netrics_scheduler claims across all workspaces.
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    // Deleting a connection keeps its (cancelled) jobs as history, detached;
    // retention prunes them later (migration 0016).
    connectionId: uuid("connection_id").references(() => connections.id, {
      onDelete: "set null",
    }),
    payload: jsonb("payload").notNull().default({}),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(8),
    status: text("status").notNull().default("pending"),
    lockedBy: text("locked_by"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique().on(table.idempotencyKey),
    check(
      "jobs_status_valid",
      sql`${table.status} in ('pending', 'running', 'continuing', 'succeeded', 'failed', 'dead')`,
    ),
    index("jobs_claim_idx")
      .on(table.status, table.runAt)
      .where(sql`${table.status} in ('pending', 'continuing')`),
    // At most one waiting sync per connection: scheduler ticks and manual
    // "sync now" requests coalesce instead of piling up behind an outage.
    uniqueIndex("jobs_one_pending_sync")
      .on(table.connectionId)
      .where(
        sql`${table.kind} = 'connection.sync' and ${table.status} = 'pending'`,
      ),
    // At most one waiting backfill per connection: a newly requested one
    // supersedes the waiting one (#153).
    uniqueIndex("jobs_one_pending_backfill")
      .on(table.connectionId)
      .where(
        sql`${table.kind} = 'connection.backfill' and ${table.status} = 'pending'`,
      ),
    // claim_jobs skips a connection that already has a running job
    // (migration 0011).
    index("jobs_running_connection")
      .on(table.connectionId)
      .where(sql`${table.status} = 'running'`),
    // prune_history deletes finished jobs by age (migration 0016).
    index("jobs_finished_created_idx")
      .on(table.createdAt)
      .where(sql`${table.status} in ('succeeded', 'failed', 'dead')`),
    // At most one live purge per deleted workspace (#839). Purge jobs carry
    // no workspace_id (the row would go with the workspace's cascade); the
    // workspace is named in the payload.
    uniqueIndex("jobs_one_live_workspace_purge")
      .on(sql`(${table.payload} ->> 'purge_workspace_id')`)
      .where(
        sql`${table.kind} = 'workspace.purge' and ${table.status} in ('pending', 'running', 'continuing')`,
      ),
  ],
);

// Custom dashboard themes (ADR 0015, section 6): a copy of a built-in
// (`base`) with edited tokens, validated by the contracts. Workspace table
// under RLS; names are unique per workspace regardless of case.
export const workspaceThemes = pgTable(
  "workspace_themes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The built-in theme key it was copied from. */
    base: text("base").notNull(),
    tokens: jsonb("tokens").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("workspace_themes_id_workspace_unique").on(
      table.id,
      table.workspaceId,
    ),
    uniqueIndex("workspace_themes_name_unique").on(
      table.workspaceId,
      sql`lower(${table.name})`,
    ),
    check("workspace_themes_version_positive", sql`${table.version} >= 1`),
    check(
      "workspace_themes_tokens_object",
      sql`jsonb_typeof(${table.tokens}) = 'object'`,
    ),
  ],
);

// Tile dashboards (#49). A dashboard is saved as a whole: its name and
// ordered tiles change together, guarded by `version` (optimistic
// concurrency). Composite foreign keys keep every tile in the workspace of
// its dashboard and of its connection, independent of application code.
// Workspace images (ADR 0015, section 5; #217): raster images stored in the
// database, metadata already stripped. `content` is already compressed, so
// the migration sets its storage to EXTERNAL (no TOAST compression). List
// queries never select it. `id, workspace_id` is unique so dashboards,
// slides and widgets can reference an image of their own workspace.
export const workspaceImages = pgTable(
  "workspace_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sha256: text("sha256").notNull(),
    content: bytea("content").notNull(),
    origin: text("origin").notNull().default("upload"),
    // Provenance of a resource icon; no foreign key, so an icon outlives
    // its connection as an ordinary image.
    connectionId: uuid("connection_id"),
    resourceId: text("resource_id"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("workspace_images_id_workspace_unique").on(
      table.id,
      table.workspaceId,
    ),
    index("workspace_images_workspace_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
    check(
      "workspace_images_content_type_valid",
      sql`${table.contentType} in ('image/png', 'image/jpeg', 'image/webp')`,
    ),
    check(
      "workspace_images_bytes_valid",
      sql`${table.bytes} > 0 and ${table.bytes} <= case when ${table.origin} = 'custom_api' then 2097152 else 1048576 end and ${table.bytes} = octet_length(${table.content})`,
    ),
    check(
      "workspace_images_dimensions_valid",
      sql`${table.width} between 1 and 4096 and ${table.height} between 1 and 4096 and ${table.width}::bigint * ${table.height} <= 16777216`,
    ),
    check(
      "workspace_images_sha256_valid",
      sql`${table.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "workspace_images_origin_valid",
      sql`(${table.origin} = 'upload' and ${table.connectionId} is null and ${table.resourceId} is null) or (${table.origin} = 'resource_icon' and ${table.connectionId} is not null and ${table.resourceId} is not null) or (${table.origin} = 'custom_api' and ${table.connectionId} is null and ${table.resourceId} is null)`,
    ),
    // Custom API item images are reused by content hash (milestone 13).
    index("workspace_images_custom_api_sha_idx")
      .on(table.workspaceId, table.sha256)
      .where(sql`${table.origin} = 'custom_api'`),
    check(
      "workspace_images_name_valid",
      sql`char_length(${table.name}) <= 100`,
    ),
  ],
);

// Custom API item images (milestone 13, ADR 0027): which stored image an
// item image URL resolved to, keyed by workspace and the SHA-256 of the exact
// URL, never by record or connection. `last_seen_at` moves on every sync that
// still lists the URL among a stream's newest items; the scheduler deletes
// rows unseen for the grace period, then the images no row refers to.
export const customApiItemImages = pgTable(
  "custom_api_item_images",
  {
    workspaceId: uuid("workspace_id").notNull(),
    urlSha256: text("url_sha256").notNull(),
    imageId: uuid("image_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "custom_api_item_images_pk",
      columns: [table.workspaceId, table.urlSha256],
    }),
    foreignKey({
      name: "custom_api_item_images_image_fk",
      columns: [table.imageId, table.workspaceId],
      foreignColumns: [workspaceImages.id, workspaceImages.workspaceId],
    }).onDelete("cascade"),
    // The scheduler's prune runs across workspaces by last_seen_at.
    index("custom_api_item_images_seen_idx").on(table.lastSeenAt),
    index("custom_api_item_images_image_idx").on(table.imageId),
    check(
      "custom_api_item_images_url_sha256_valid",
      sql`${table.urlSha256} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

// The outcome of the last image step per custom API stream: how many of
// its newest items' images were stored, already known or skipped, and why.
export const customApiStreamImages = pgTable(
  "custom_api_stream_images",
  {
    workspaceId: uuid("workspace_id").notNull(),
    connectionId: uuid("connection_id").notNull(),
    streamKey: text("stream_key").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    stored: integer("stored").notNull(),
    unchanged: integer("unchanged").notNull(),
    skipped: integer("skipped").notNull(),
    skippedReasons: jsonb("skipped_reasons").notNull().default({}),
  },
  (table) => [
    primaryKey({
      name: "custom_api_stream_images_pk",
      columns: [table.connectionId, table.streamKey],
    }),
    foreignKey({
      name: "custom_api_stream_images_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("custom_api_stream_images_workspace_idx").on(table.workspaceId),
    check(
      "custom_api_stream_images_counts_valid",
      sql`${table.stored} >= 0 and ${table.unchanged} >= 0 and ${table.skipped} >= 0`,
    ),
  ],
);

/**
 * The last run's records per stream of a custom API connection (#834
 * review): how many records were skipped and, by field path, which
 * non-empty field was empty or could not be read. Paths only, never values;
 * at most CUSTOM_API_SKIPPED_FIELDS paths.
 */
export const customApiStreamRecords = pgTable(
  "custom_api_stream_records",
  {
    workspaceId: uuid("workspace_id").notNull(),
    connectionId: uuid("connection_id").notNull(),
    streamKey: text("stream_key").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    skipped: integer("skipped").notNull(),
    skippedFields: jsonb("skipped_fields")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
  },
  (table) => [
    primaryKey({
      name: "custom_api_stream_records_pk",
      columns: [table.connectionId, table.streamKey],
    }),
    foreignKey({
      name: "custom_api_stream_records_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("custom_api_stream_records_workspace_idx").on(table.workspaceId),
    check("custom_api_stream_records_counts_valid", sql`${table.skipped} >= 0`),
  ],
);

export const dashboards = pgTable(
  "dashboards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    // Studio settings (ADR 0015 section 1): the header band above the
    // grid, and how screens rotate through the slides.
    dataFilters: jsonb("data_filters").notNull().default([]),
    showHeader: boolean("show_header").notNull().default(true),
    /** False: screens show only the first enabled slide. */
    autoAdvance: boolean("auto_advance").notNull().default(true),
    defaultSlideSeconds: integer("default_slide_seconds").notNull().default(20),
    transition: text("transition").notNull().default("fade"),
    // The theme (ADR 0015, section 6): a built-in key or a custom theme,
    // exactly one of the two.
    themeBuiltin: text("theme_builtin").default("netrics_dark"),
    themeId: uuid("theme_id"),
    /** `#rrggbb`; overrides the theme accent (a brand dashboard). */
    accentColor: text("accent_color"),
    /** Shown in the header before the name (#217). */
    logoImageId: uuid("logo_image_id"),
    /**
     * The format the widgets' x, y, w, h are designed in (ADR 0017 section
     * 4); every other format is auto or a custom layout.
     */
    primaryFormat: text("primary_format").notNull().default("16x9"),
    /**
     * Replaced by an updated copy of a store template (11E): hidden from
     * lists and pickers, and no screen can be assigned to it; screens on it
     * keep showing it. Only a swap or swap-back sets or clears it.
     */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("dashboards_id_workspace_unique").on(table.id, table.workspaceId),
    index("dashboards_workspace_idx").on(table.workspaceId),
    check("dashboards_version_positive", sql`${table.version} >= 1`),
    check(
      "dashboards_default_slide_seconds_valid",
      sql`${table.defaultSlideSeconds} between 5 and 3600`,
    ),
    check(
      "dashboards_transition_valid",
      sql`${table.transition} in ('none', 'fade')`,
    ),
    // NO ACTION, not RESTRICT: deleting a theme in use still fails, but a
    // workspace deletion that cascades to both dashboards and themes is
    // checked at the end of the statement and succeeds.
    foreignKey({
      name: "dashboards_theme_fk",
      columns: [table.themeId, table.workspaceId],
      foreignColumns: [workspaceThemes.id, workspaceThemes.workspaceId],
    }),
    index("dashboards_theme_idx")
      .on(table.themeId)
      .where(sql`${table.themeId} is not null`),
    check(
      "dashboards_one_theme",
      sql`(${table.themeBuiltin} is null) <> (${table.themeId} is null)`,
    ),
    check(
      "dashboards_theme_builtin_format",
      sql`${table.themeBuiltin} ~ '^[a-z][a-z0-9_]{0,39}$'`,
    ),
    check(
      "dashboards_accent_color_format",
      sql`${table.accentColor} ~ '^#[0-9a-f]{6}$'`,
    ),
    // Image references (#217): migration 0035 makes these keys deferred,
    // so deleting a workspace (images and dashboards in one statement)
    // works; deleteImage checks them immediately.
    foreignKey({
      name: "dashboards_logo_image_fk",
      columns: [table.logoImageId, table.workspaceId],
      foreignColumns: [workspaceImages.id, workspaceImages.workspaceId],
    }),
    index("dashboards_logo_image_idx").on(table.logoImageId),
    check(
      "dashboards_primary_format_valid",
      sql`${table.primaryFormat} in ('16x9', '21x9', '4x3', '3x4', '9x16')`,
    ),
  ],
);

// Dashboard Studio (ADR 0015): a dashboard is an ordered list of slides,
// each a 12 × 8 grid of widgets. Composite foreign keys keep every slide in
// the workspace of its dashboard, and every widget on a slide of its own
// dashboard and in the workspace of its connection. Migration 0033 also
// adds the deferrable unique (dashboard_id, position) on slides, which
// drizzle cannot express.
export const dashboardSlides = pgTable(
  "dashboard_slides",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    position: integer("position").notNull(),
    /** Shown in the header and the editor. */
    name: text("name"),
    /** Null: the dashboard's default_slide_seconds. */
    durationSeconds: integer("duration_seconds"),
    /** Screens skip disabled slides. */
    enabled: boolean("enabled").notNull().default(true),
    /** A full-slide image behind the widgets (#217). */
    backgroundImageId: uuid("background_image_id"),
    /** 0–80 %: a theme-background overlay that keeps contrast. */
    backgroundDim: smallint("background_dim").notNull().default(0),
    /**
     * Shown in the header instead of the dashboard's logo (#707); null: the
     * dashboard's.
     */
    logoImageId: uuid("logo_image_id"),
    /**
     * Fixed values for shared dashboard filters, by filter id, that every
     * widget on the slide applies (#707); `{}`: none.
     */
    scope: jsonb("scope")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    foreignKey({
      name: "dashboard_slides_dashboard_fk",
      columns: [table.dashboardId, table.workspaceId],
      foreignColumns: [dashboards.id, dashboards.workspaceId],
    }).onDelete("cascade"),
    unique("dashboard_slides_id_dashboard_workspace_unique").on(
      table.id,
      table.dashboardId,
      table.workspaceId,
    ),
    index("dashboard_slides_workspace_idx").on(table.workspaceId),
    check("dashboard_slides_position_valid", sql`${table.position} >= 0`),
    check(
      "dashboard_slides_name_valid",
      sql`${table.name} is null or char_length(${table.name}) between 1 and 60`,
    ),
    check(
      "dashboard_slides_duration_valid",
      sql`${table.durationSeconds} is null or ${table.durationSeconds} between 5 and 3600`,
    ),
    check(
      "dashboard_slides_background_dim_valid",
      sql`${table.backgroundDim} between 0 and 80`,
    ),
    foreignKey({
      name: "dashboard_slides_background_image_fk",
      columns: [table.backgroundImageId, table.workspaceId],
      foreignColumns: [workspaceImages.id, workspaceImages.workspaceId],
    }),
    index("dashboard_slides_background_image_idx").on(table.backgroundImageId),
    foreignKey({
      name: "dashboard_slides_logo_image_fk",
      columns: [table.logoImageId, table.workspaceId],
      foreignColumns: [workspaceImages.id, workspaceImages.workspaceId],
    }),
    index("dashboard_slides_logo_image_idx").on(table.logoImageId),
    check(
      "dashboard_slides_scope_object",
      sql`jsonb_typeof(${table.scope}) = 'object'`,
    ),
  ],
);

export const dashboardWidgets = pgTable(
  "dashboard_widgets",
  {
    // Stable across saves (ADR 0015 section 3); a migrated tile keeps its id.
    id: uuid("id").primaryKey().defaultRandom(),
    slideId: uuid("slide_id").notNull(),
    dashboardId: uuid("dashboard_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    type: text("type").notNull(),
    modelId: uuid("model_id"),
    modelBinding: jsonb("model_binding"),
    filterExclusions: jsonb("filter_exclusions").notNull().default([]),
    x: smallint("x").notNull(),
    y: smallint("y").notNull(),
    w: smallint("w").notNull(),
    h: smallint("h").notNull(),
    /** Overrides the default label when set. */
    title: text("title"),
    // Data widgets (metric, line, bar), as dashboard_tiles.
    connectionId: uuid("connection_id"),
    metricKey: text("metric_key"),
    aggregation: text("aggregation"),
    period: text("period"),
    dimensions: jsonb("dimensions").notNull().default({}),
    displayCurrency: text("display_currency"),
    /** Text widgets: markdown-lite, never HTML. */
    text: text("text"),
    /** Image widgets (#217). */
    imageId: uuid("image_id"),
    /**
     * Goal widgets (ADR 0019 section 5): the goal shown; null once the goal
     * is deleted (the screens then say "Goal deleted").
     */
    goalId: uuid("goal_id"),
    /** Type-specific style, validated per type by the API contract. */
    options: jsonb("options").notNull().default({}),
    // Compare widgets (ADR 0019 section 10): the second metric, the
    // denominator; the period and display currency are the widget's.
    denominatorConnectionId: uuid("denominator_connection_id"),
    denominatorMetricKey: text("denominator_metric_key"),
    denominatorAggregation: text("denominator_aggregation"),
    denominatorDimensions: jsonb("denominator_dimensions")
      .notNull()
      .default({}),
  },
  (table) => [
    foreignKey({
      name: "dashboard_widgets_slide_fk",
      columns: [table.slideId, table.dashboardId, table.workspaceId],
      foreignColumns: [
        dashboardSlides.id,
        dashboardSlides.dashboardId,
        dashboardSlides.workspaceId,
      ],
    }).onDelete("cascade"),
    // A widget goes with its connection, like a tile.
    foreignKey({
      name: "dashboard_widgets_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    // Custom layouts reference a widget together with its slide (#275).
    unique("dashboard_widgets_id_slide_workspace_unique").on(
      table.id,
      table.slideId,
      table.workspaceId,
    ),
    index("dashboard_widgets_slide_idx").on(table.slideId),
    index("dashboard_widgets_dashboard_idx").on(table.dashboardId),
    index("dashboard_widgets_connection_idx").on(table.connectionId),
    // A compare widget goes with either of its connections.
    foreignKey({
      name: "dashboard_widgets_denominator_connection_fk",
      columns: [table.denominatorConnectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("dashboard_widgets_denominator_connection_idx").on(
      table.denominatorConnectionId,
    ),
    foreignKey({
      name: "dashboard_widgets_image_fk",
      columns: [table.imageId, table.workspaceId],
      foreignColumns: [workspaceImages.id, workspaceImages.workspaceId],
    }),
    index("dashboard_widgets_image_idx").on(table.imageId),
    // A goal of the widget's own workspace. Deleting the goal clears only
    // goal_id: the gauge migration declares ON DELETE SET NULL (goal_id)
    // (PostgreSQL 15+), which drizzle cannot express; the workspace column
    // must stay.
    foreignKey({
      name: "dashboard_widgets_goal_fk",
      columns: [table.goalId, table.workspaceId],
      foreignColumns: [goals.id, goals.workspaceId],
    }).onDelete("set null"),
    index("dashboard_widgets_goal_idx").on(table.goalId),
    check(
      "dashboard_widgets_type_valid",
      sql`${table.type} in ('metric', 'line', 'bar', 'image', 'text', 'clock', 'table', 'status', 'compare', 'countdown', 'gauge', 'review', 'measure', 'items', 'state', 'rows')`,
    ),
    foreignKey({
      name: "dashboard_widgets_model_fk",
      columns: [table.modelId, table.workspaceId],
      foreignColumns: [dataModels.id, dataModels.workspaceId],
    }),
    index("dashboard_widgets_model_idx").on(table.modelId),
    // A measure, latest-items (#810) or state widget (#875) names its model; a compare
    // widget may (its measure binding, #507); no other widget does. A
    // measure widget bound directly to a table (#947) names no model: its
    // binding names the table instead. A rows widget (#948) names its
    // model or, in its binding's source, a table.
    check(
      "dashboard_widgets_model_valid",
      sql`case when ${table.type} = 'measure' then ${table.modelBinding} is not null and (${table.modelId} is not null) <> (${table.modelBinding} -> 'table' is not null) when ${table.type} = 'rows' then ${table.modelBinding} is not null and (${table.modelId} is not null) <> (${table.modelBinding} -> 'source' -> 'table' is not null) when ${table.type} in ('items', 'state') then ${table.modelId} is not null and ${table.modelBinding} is not null when ${table.type} = 'compare' then (${table.modelId} is null) = (${table.modelBinding} is null) else ${table.modelId} is null and ${table.modelBinding} is null end`,
    ),
    // Only goal widgets name a goal (theirs may be null: deleted).
    check(
      "dashboard_widgets_goal_valid",
      sql`${table.goalId} is null or ${table.type} = 'gauge'`,
    ),
    // An image widget names its image; a latest review may name its app's
    // icon (ADR 0019 §12); no other widget does.
    check(
      "dashboard_widgets_image_valid",
      sql`${table.type} = 'review' or (${table.imageId} is not null) = (${table.type} = 'image')`,
    ),
    // The largest grid of any format (ADR 0017 section 8); the service
    // checks the exact grid of the dashboard's primary format.
    check(
      "dashboard_widgets_grid_valid",
      sql`${table.x} >= 0 and ${table.y} >= 0 and ${table.w} >= 1 and ${table.h} >= 1 and ${table.x} + ${table.w} <= 16 and ${table.y} + ${table.h} <= 14`,
    ),
    check(
      "dashboard_widgets_title_valid",
      sql`${table.title} is null or char_length(${table.title}) between 1 and 100`,
    ),
    check(
      "dashboard_widgets_text_valid",
      sql`${table.text} is null or char_length(${table.text}) <= 500`,
    ),
    check(
      "dashboard_widgets_aggregation_valid",
      sql`${table.aggregation} is null or ${table.aggregation} in ('sum', 'avg', 'min', 'max', 'last')`,
    ),
    check(
      "dashboard_widgets_period_valid",
      sql`${table.period} is null or ${table.period} in ('today', 'last_7_days', 'last_30_days', 'this_month', 'last_90_days', 'last_12_months', 'this_week', 'this_quarter', 'this_year')`,
    ),
    // A compare widget has a denominator binding; no other widget does.
    check(
      "dashboard_widgets_denominator_columns",
      sql`case when ${table.type} = 'compare' then ${table.denominatorConnectionId} is not null and ${table.denominatorMetricKey} is not null and ${table.denominatorAggregation} in ('sum', 'avg', 'min', 'max', 'last') else ${table.denominatorConnectionId} is null and ${table.denominatorMetricKey} is null and ${table.denominatorAggregation} is null and ${table.denominatorDimensions} = '{}'::jsonb end`,
    ),
    // Data widgets have a metric binding and no text; a latest review a
    // connection (and an optional resource filter) only; the others
    // neither.
    check(
      "dashboard_widgets_type_columns",
      sql`case when ${table.type} in ('metric', 'line', 'bar', 'table', 'compare') then ${table.connectionId} is not null and ${table.metricKey} is not null and ${table.aggregation} is not null and ${table.period} is not null and ${table.text} is null when ${table.type} = 'review' then ${table.connectionId} is not null and ${table.metricKey} is null and ${table.aggregation} is null and ${table.period} is null and ${table.displayCurrency} is null and ${table.text} is null else ${table.connectionId} is null and ${table.metricKey} is null and ${table.aggregation} is null and ${table.period} is null and ${table.displayCurrency} is null and ${table.dimensions} = '{}'::jsonb and (${table.text} is not null) = (${table.type} = 'text') end`,
    ),
  ],
);

// Custom layouts (ADR 0017 sections 4 and 8): per slide and non-primary
// format, either auto (no rows, computed by reflowSlide) or custom (one
// slide layout row and one placement per widget of the slide). Composite
// foreign keys keep a layout on a slide of its own dashboard and workspace,
// and every placement on a widget of that slide; both go with the slide,
// the widget or the layout (cascade).
export const dashboardSlideLayouts = pgTable(
  "dashboard_slide_layouts",
  {
    slideId: uuid("slide_id").notNull(),
    format: text("format").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    dashboardId: uuid("dashboard_id").notNull(),
    /** Continuation pages included, 1–8. */
    pages: smallint("pages").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "dashboard_slide_layouts_pk",
      columns: [table.slideId, table.format],
    }),
    unique("dashboard_slide_layouts_slide_format_workspace_unique").on(
      table.slideId,
      table.format,
      table.workspaceId,
    ),
    foreignKey({
      name: "dashboard_slide_layouts_slide_fk",
      columns: [table.slideId, table.dashboardId, table.workspaceId],
      foreignColumns: [
        dashboardSlides.id,
        dashboardSlides.dashboardId,
        dashboardSlides.workspaceId,
      ],
    }).onDelete("cascade"),
    index("dashboard_slide_layouts_workspace_idx").on(table.workspaceId),
    index("dashboard_slide_layouts_dashboard_idx").on(table.dashboardId),
    check(
      "dashboard_slide_layouts_format_valid",
      sql`${table.format} in ('16x9', '21x9', '4x3', '3x4', '9x16')`,
    ),
    check(
      "dashboard_slide_layouts_pages_valid",
      sql`${table.pages} between 1 and 8`,
    ),
  ],
);

export const dashboardWidgetLayouts = pgTable(
  "dashboard_widget_layouts",
  {
    widgetId: uuid("widget_id").notNull(),
    format: text("format").notNull(),
    slideId: uuid("slide_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /** 0-based page of the slide in this format. */
    page: smallint("page").notNull(),
    x: smallint("x").notNull(),
    y: smallint("y").notNull(),
    w: smallint("w").notNull(),
    h: smallint("h").notNull(),
    /** Hidden in this format: an explicit choice, never a silent drop. */
    hidden: boolean("hidden").notNull().default(false),
    /** Placed by the server after a primary edit; for the user to review. */
    autoPlaced: boolean("auto_placed").notNull().default(false),
  },
  (table) => [
    primaryKey({
      name: "dashboard_widget_layouts_pk",
      columns: [table.widgetId, table.format],
    }),
    foreignKey({
      name: "dashboard_widget_layouts_widget_fk",
      columns: [table.widgetId, table.slideId, table.workspaceId],
      foreignColumns: [
        dashboardWidgets.id,
        dashboardWidgets.slideId,
        dashboardWidgets.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "dashboard_widget_layouts_layout_fk",
      columns: [table.slideId, table.format, table.workspaceId],
      foreignColumns: [
        dashboardSlideLayouts.slideId,
        dashboardSlideLayouts.format,
        dashboardSlideLayouts.workspaceId,
      ],
    }).onDelete("cascade"),
    index("dashboard_widget_layouts_workspace_idx").on(table.workspaceId),
    index("dashboard_widget_layouts_layout_idx").on(
      table.slideId,
      table.format,
    ),
    check(
      "dashboard_widget_layouts_page_valid",
      sql`${table.page} between 0 and 7`,
    ),
    check(
      "dashboard_widget_layouts_grid_valid",
      sql`${table.x} >= 0 and ${table.y} >= 0 and ${table.w} >= 1 and ${table.h} >= 1 and ${table.x} + ${table.w} <= 16 and ${table.y} + ${table.h} <= 14`,
    ),
  ],
);

export const dashboardTiles = pgTable(
  "dashboard_tiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dashboardId: uuid("dashboard_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    // A tile goes with its connection: without it there is nothing to show.
    connectionId: uuid("connection_id").notNull(),
    metricKey: text("metric_key").notNull(),
    aggregation: text("aggregation").notNull(),
    period: text("period").notNull(),
    dimensions: jsonb("dimensions").notNull().default({}),
    /** Overrides the metric name when set. */
    title: text("title"),
    /**
     * A per-currency amount converted into this ISO 4217 code (#191),
     * overriding the workspace's display currency.
     */
    displayCurrency: text("display_currency"),
    position: integer("position").notNull(),
  },
  (table) => [
    foreignKey({
      name: "dashboard_tiles_dashboard_fk",
      columns: [table.dashboardId, table.workspaceId],
      foreignColumns: [dashboards.id, dashboards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "dashboard_tiles_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    index("dashboard_tiles_dashboard_idx").on(
      table.dashboardId,
      table.position,
    ),
    index("dashboard_tiles_connection_idx").on(table.connectionId),
    check(
      "dashboard_tiles_aggregation_valid",
      sql`${table.aggregation} in ('sum', 'avg', 'min', 'max', 'last')`,
    ),
    check(
      "dashboard_tiles_period_valid",
      sql`${table.period} in ('today', 'last_7_days', 'last_30_days', 'this_month', 'last_90_days', 'last_12_months', 'this_week', 'this_quarter', 'this_year')`,
    ),
    check("dashboard_tiles_position_valid", sql`${table.position} >= 0`),
  ],
);

// A paired screen (ADR 0011). Workspace table under RLS; its credentials are
// principal_tokens rows of kind "device".
/** `devices.screen` as stored: a heartbeat's validated `screen` object. */
export interface DeviceScreenColumn {
  width: number;
  height: number;
  scale: number;
  format?: string;
  mode: string;
}
/** `devices.scope` as stored: a screen's fixed scope (#500). */
export interface DeviceScopeColumn {
  dashboardId: string;
  values: Record<string, unknown>;
}

export const devices = pgTable(
  "devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // What the screen shows. The foreign key (dashboard_id, workspace_id) →
    // dashboards, ON DELETE SET NULL (dashboard_id), is written by hand in
    // migration 0019: drizzle cannot express a column-list SET NULL.
    dashboardId: uuid("dashboard_id"),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    // The latest heartbeat (#57), as the device reported it.
    appVersion: text("app_version"),
    uptimeSeconds: integer("uptime_seconds"),
    lastError: text("last_error"),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    // Screen settings (ADR 0017 section 7, #276): the whole rendering turns
    // by this many degrees (an Apple TV cannot know its TV is mounted on
    // its side), and the display mode a browser kiosk uses.
    rotation: smallint("rotation").notNull().default(0),
    displayMode: text("display_mode").notNull().default("screen"),
    // The screen the device last reported in a heartbeat (validated by the
    // contracts' deviceScreenSchema before it is stored); null until then.
    screen: jsonb("screen").$type<DeviceScreenColumn>(),
    // What the device runs on (ADR 0021, #406): "tvos", "ipados", "ios" or
    // "web", as it reported it at pairing or in a heartbeat; null when it
    // never did (apps before #406). Self-reported: it steers defaults and
    // labels only, never access.
    platform: text("platform"),
    // The screen's fixed scope (#500): the dashboard it was set for and,
    // per shared filter of that dashboard, the values or range the screen
    // may show (validated by the contracts' deviceScopeSchema before it is
    // stored). Null: the dashboard as saved.
    scope: jsonb("scope").$type<DeviceScopeColumn>(),
  },
  (table) => [
    unique("devices_id_workspace_unique").on(table.id, table.workspaceId),
    index("devices_workspace_idx").on(table.workspaceId),
    check(
      "devices_rotation_valid",
      sql`${table.rotation} in (0, 90, 180, 270)`,
    ),
    check(
      "devices_display_mode_valid",
      sql`${table.displayMode} in ('screen', 'scroll')`,
    ),
    check(
      "devices_screen_object",
      sql`${table.screen} is null or jsonb_typeof(${table.screen}) = 'object'`,
    ),
    check(
      "devices_platform_valid",
      sql`${table.platform} is null or ${table.platform} in ('tvos', 'ipados', 'ios', 'web')`,
    ),
    check(
      "devices_scope_shape",
      sql`${table.scope} is null or coalesce(jsonb_typeof(${table.scope} -> 'dashboardId') = 'string' and jsonb_typeof(${table.scope} -> 'values') = 'object', false)`,
    ),
  ],
);

// A pairing in progress (ADR 0011). Installation-level: until approved it
// belongs to no workspace. Only hashes of the code and poll secret are kept.
export const devicePairings = pgTable(
  "device_pairings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeHash: text("code_hash").notNull().unique(),
    pollSecretHash: text("poll_secret_hash").notNull(),
    // Hash of the requesting client's IP, for the creation rate limit.
    clientKey: text("client_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    deviceId: uuid("device_id").references(() => devices.id, {
      onDelete: "cascade",
    }),
    // When the device received its credentials; a pairing is spent after.
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    // The platform the device reported when it started pairing (ADR 0021,
    // #406); copied to the device at approval. Null when it sent none.
    platform: text("platform"),
  },
  (table) => [
    index("device_pairings_client_idx").on(table.clientKey, table.createdAt),
    index("device_pairings_expires_idx").on(table.expiresAt),
    check(
      "device_pairings_approval_complete",
      sql`(${table.approvedAt} is null) = (${table.deviceId} is null)`,
    ),
    check(
      "device_pairings_platform_valid",
      sql`${table.platform} is null or ${table.platform} in ('tvos', 'ipados', 'ios', 'web')`,
    ),
  ],
);

// Failed approval attempts per user, for the brute-force limit (ADR 0011).
export const devicePairingFailures = pgTable(
  "device_pairing_failures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("device_pairing_failures_user_idx").on(table.userId, table.createdAt),
  ],
);

// An OAuth authorization in progress (ADR 0012). Workspace table under RLS;
// the callback, which does not know the workspace yet, finds and consumes a
// row only through consume_oauth_authorization(state_hash). Only the SHA-256
// of the state is stored; the PKCE verifier is sealed in an envelope bound
// to this row (apps/server/src/credentials.ts).
export const oauthAuthorizations = pgTable(
  "oauth_authorizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // Who started it; only this user may complete it.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => connectors.id),
    // The connection to reauthorize; null for a new connection. The foreign
    // key (connection_id, workspace_id) → connections pins it to this
    // workspace and goes with the connection.
    connectionId: uuid("connection_id"),
    // The project a new connection starts in (#589); null for none. Checked
    // at start and again at the callback; a deleted project clears it.
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    purpose: text("purpose").notNull(),
    // Whether the grant may come from a different provider account than the
    // one linked to the connection (reauthorization only).
    allowAccountChange: boolean("allow_account_change")
      .notNull()
      .default(false),
    // Relative path inside the web app to return to (allowlisted by the API).
    returnPath: text("return_path").notNull(),
    stateHash: text("state_hash").notNull().unique(),
    nonce: text("nonce").notNull(),
    codeVerifierEncrypted: bytea("code_verifier_encrypted").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "oauth_authorizations_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    check(
      "oauth_authorizations_purpose_valid",
      sql`${table.purpose} in ('connect', 'reauthorize', 'authorize')`,
    ),
    check(
      "oauth_authorizations_purpose_connection",
      sql`(${table.purpose} in ('reauthorize', 'authorize')) = (${table.connectionId} is not null)`,
    ),
    check(
      "oauth_authorizations_project_connect",
      sql`${table.projectId} is null or ${table.purpose} = 'connect'`,
    ),
    check(
      "oauth_authorizations_account_change",
      sql`not ${table.allowAccountChange} or ${table.purpose} = 'reauthorize'`,
    ),
    check(
      "oauth_authorizations_return_path",
      sql`${table.returnPath} like '/%' and ${table.returnPath} not like '//%'`,
    ),
    index("oauth_authorizations_workspace_idx").on(table.workspaceId),
    index("oauth_authorizations_connection_idx").on(table.connectionId),
    index("oauth_authorizations_expires_idx").on(table.expiresAt),
  ],
);

// The OAuth grant of a connection (ADR 0012), 1:1. The refresh token stays
// in connections.credentials_encrypted; this row holds the linked account,
// the granted scopes and the cached access token in its own envelope (its
// associated data names it an access token, so it cannot be swapped with the
// credentials envelope). Workspace table under RLS.
export const connectionOAuth = pgTable(
  "connection_oauth",
  {
    connectionId: uuid("connection_id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    // The provider's stable account id (OpenID `sub`).
    accountSub: text("account_sub").notNull(),
    // Shown as "Connected as …"; not a secret, but never logged.
    accountEmail: text("account_email"),
    grantedScopes: text("granted_scopes").array().notNull(),
    accessTokenEncrypted: bytea("access_token_encrypted"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "connection_oauth_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    check(
      "connection_oauth_access_token_expiry",
      sql`(${table.accessTokenEncrypted} is null) = (${table.accessTokenExpiresAt} is null)`,
    ),
    // The shared-grant check on disconnect (oauth_release_grant, #133).
    index("connection_oauth_provider_sub_idx").on(
      table.provider,
      table.accountSub,
    ),
    index("connection_oauth_workspace_idx").on(table.workspaceId),
  ],
);

// The cached access token of a signed-key connection whose provider
// exchanges a signed client secret for it (ADR 0020 §2, #369: Apple Ads),
// 1:1 with the connection. The key stays in connections.credentials_encrypted;
// this row holds only the token in its own envelope (its associated data
// names it a signed-key access token), so a refresh never rewrites the key
// envelope. The row also serves as the lock that serializes the exchange
// per connection. Deleted with the connection and whenever its credentials
// change. Workspace table under RLS.
export const connectionSignedKeyTokens = pgTable(
  "connection_signed_key_tokens",
  {
    connectionId: uuid("connection_id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    accessTokenEncrypted: bytea("access_token_encrypted"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "connection_signed_key_tokens_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    check(
      "connection_signed_key_tokens_expiry",
      sql`(${table.accessTokenEncrypted} is null) = (${table.accessTokenExpiresAt} is null)`,
    ),
    index("connection_signed_key_tokens_workspace_idx").on(table.workspaceId),
  ],
);

// Pending generated keys (ADR 0020 §3, #371): the private key of a key
// pair the host generated, for a signed-key provider whose user pastes a
// public key at the provider (Apple Ads). Sealed in an AES-GCM envelope
// bound to this row; bound to the workspace and the user who generated it.
// Creating a connection or replacing its key with the row's id moves the key
// into the connection's envelope and deletes the row. Rows expire after 24
// hours; the scheduler deletes expired ones.
export const signedKeyPendingKeys = pgTable(
  "signed_key_pending_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    privateKeyEncrypted: bytea("private_key_encrypted").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("signed_key_pending_keys_workspace_user_idx").on(
      table.workspaceId,
      table.userId,
    ),
    index("signed_key_pending_keys_expires_idx").on(table.expiresAt),
  ],
);

// Idempotency keys of create requests (#1363, #1370): a client sends
// `Idempotency-Key` (a UUID it made) with POST /v1/workspaces or a project
// create; the key, the route, a fingerprint of the request body (sha256 of
// its canonical JSON) and the created resource's id are written in the
// transaction that creates the resource. A repeat with the same key and
// body answers the first result; another body is refused. One key per user
// and route. A project create's row belongs to its workspace and its user
// (RLS checks both); a workspace create's row has no workspace and belongs
// to the user (RLS checks app.user_id). Rows are inserted and read, never
// changed; the scheduler deletes them after 24 hours
// (prune_idempotency_keys, migration 0116).
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    key: uuid("key").notNull(),
    route: text("route").notNull(),
    fingerprint: text("fingerprint").notNull(),
    resourceId: uuid("resource_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.route, table.key] }),
    check(
      "idempotency_keys_route",
      sql`${table.route} in ('workspaces.create', 'projects.create')`,
    ),
    // A workspace create has no workspace yet; a project create has one.
    check(
      "idempotency_keys_scope",
      sql`(${table.route} = 'workspaces.create') = (${table.workspaceId} is null)`,
    ),
    check(
      "idempotency_keys_fingerprint",
      sql`${table.fingerprint} ~ '^[0-9a-f]{64}$'`,
    ),
    index("idempotency_keys_workspace_idx").on(table.workspaceId),
    index("idempotency_keys_created_idx").on(table.createdAt),
  ],
);

// Goals (ADR 0019 section 4, #335): a named target for one metric in a
// period to date, shared by gauge widgets and later alert rules. The metric
// binding is a widget's; a goal goes with its connection (cascade), like a
// widget. `id, workspace_id` is unique so gauges can reference a goal of
// their own workspace.
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    connectionId: uuid("connection_id").notNull(),
    metricKey: text("metric_key").notNull(),
    aggregation: text("aggregation").notNull(),
    dimensions: jsonb("dimensions").notNull().default({}),
    displayCurrency: text("display_currency"),
    period: text("period").notNull(),
    /** In the unit the metric's values use (minor units, 0–1 for a ratio). */
    target: doublePrecision("target").notNull(),
    version: integer("version").notNull().default(1),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "goals_connection_fk",
      columns: [table.connectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("cascade"),
    unique("goals_id_workspace_unique").on(table.id, table.workspaceId),
    uniqueIndex("goals_name_unique").on(
      table.workspaceId,
      sql`lower(${table.name})`,
    ),
    index("goals_connection_idx").on(table.connectionId),
    check("goals_name_valid", sql`char_length(${table.name}) between 1 and 60`),
    check(
      "goals_aggregation_valid",
      sql`${table.aggregation} in ('sum', 'last')`,
    ),
    check(
      "goals_period_valid",
      sql`${table.period} in ('today', 'this_week', 'this_month', 'this_quarter', 'this_year')`,
    ),
    check(
      "goals_target_valid",
      sql`${table.target} > 0 and ${table.target} <= 1e15`,
    ),
    check(
      "goals_dimensions_object",
      sql`jsonb_typeof(${table.dimensions}) = 'object'`,
    ),
    check("goals_version_positive", sql`${table.version} >= 1`),
  ],
);

// ADR 0022 / #440: immutable source schemas, refresh pages and published data.
export const dataDatasets = pgTable(
  "data_datasets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id"),
    kind: text("kind").notNull().default("source"),
    key: text("key").notNull(),
    name: text("name").notNull(),
    /** Survives retention pruning, distinguishing first import from lost history. */
    hasPublishedData: boolean("has_published_data").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "data_datasets_kind_valid",
      sql`${t.kind} in ('source','manual') and (${t.kind} = 'source') = (${t.connectionId} is not null)`,
    ),
    uniqueIndex("data_datasets_manual_key")
      .on(t.workspaceId, t.key)
      .where(sql`${t.kind} = 'manual'`),
    unique("data_datasets_tenant_key").on(t.id, t.workspaceId),
    unique("data_datasets_connection_key").on(t.connectionId, t.key),
    // Workspace quotas (maxSources) count a workspace's datasets (#604).
    index("data_datasets_workspace_idx").on(t.workspaceId),
    foreignKey({
      columns: [t.connectionId, t.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
      name: "data_datasets_connection_fk",
    }).onDelete("cascade"),
  ],
);

export const dataSchemaVersions = pgTable(
  "data_schema_versions",
  {
    datasetId: uuid("dataset_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    version: integer("version").notNull(),
    definition: jsonb("definition").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.workspaceId, t.version] }),
    foreignKey({
      columns: [t.datasetId, t.workspaceId],
      foreignColumns: [dataDatasets.id, dataDatasets.workspaceId],
      name: "data_schema_versions_dataset_fk",
    }).onDelete("cascade"),
    check("data_schema_versions_positive", sql`${t.version} > 0`),
  ],
);

export const dataRefreshes = pgTable(
  "data_refreshes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datasetId: uuid("dataset_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    refreshKey: text("refresh_key").notNull(),
    replacementWindow: jsonb("replacement_window"),
    sourceCollectedAt: timestamp("source_collected_at", {
      withTimezone: true,
    }).notNull(),
    lastPageKey: text("last_page_key"),
    pageCount: integer("page_count").notNull().default(0),
    rowCount: integer("row_count").notNull().default(0),
    complete: boolean("complete").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("data_refreshes_tenant_key").on(t.id, t.workspaceId),
    unique("data_refreshes_dataset_key").on(t.datasetId, t.refreshKey),
    foreignKey({
      columns: [t.datasetId, t.workspaceId, t.schemaVersion],
      foreignColumns: [
        dataSchemaVersions.datasetId,
        dataSchemaVersions.workspaceId,
        dataSchemaVersions.version,
      ],
      name: "data_refreshes_schema_fk",
    }).onDelete("cascade"),
    check(
      "data_refreshes_counts",
      sql`${t.pageCount} >= 0 and ${t.rowCount} >= 0`,
    ),
    index("data_refreshes_expiry_idx").on(t.expiresAt),
    // Workspace usage (datasetWorkspaceBytes) reads a workspace's refreshes (#604).
    index("data_refreshes_workspace_idx").on(t.workspaceId, t.datasetId),
  ],
);

export const dataPages = pgTable(
  "data_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    refreshId: uuid("refresh_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    pageKey: text("page_key").notNull(),
    sequence: integer("sequence").notNull(),
    digest: text("digest").notNull(),
    payload: jsonb("payload").notNull(),
  },
  (t) => [
    unique("data_pages_refresh_key").on(t.refreshId, t.pageKey),
    unique("data_pages_sequence_key").on(t.refreshId, t.sequence),
    foreignKey({
      columns: [t.refreshId, t.workspaceId],
      foreignColumns: [dataRefreshes.id, dataRefreshes.workspaceId],
      name: "data_pages_refresh_fk",
    }).onDelete("cascade"),
    check(
      "data_pages_payload_limit",
      sql`octet_length(${t.payload}::text) <= 2097152`,
    ),
  ],
);

export const dataGenerations = pgTable(
  "data_generations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datasetId: uuid("dataset_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    refreshKey: text("refresh_key").notNull(),
    sourceStartedAt: timestamp("source_started_at", {
      withTimezone: true,
    }).notNull(),
    sequence: integer("sequence").notNull(),
    rowCount: integer("row_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    // Set by prune once an expired generation has no records left. Records
    // are only written with their generation, so none can appear later, and
    // prune stops looking for them (#531).
    recordsPruned: boolean("records_pruned").notNull().default(false),
  },
  (t) => [
    unique("data_generations_tenant_key").on(t.id, t.workspaceId),
    unique("data_generations_sequence_key").on(t.datasetId, t.sequence),
    unique("data_generations_refresh_key").on(t.datasetId, t.refreshKey),
    foreignKey({
      columns: [t.datasetId, t.workspaceId, t.schemaVersion],
      foreignColumns: [
        dataSchemaVersions.datasetId,
        dataSchemaVersions.workspaceId,
        dataSchemaVersions.version,
      ],
      name: "data_generations_schema_fk",
    }).onDelete("cascade"),
    check(
      "data_generations_counts",
      sql`${t.sequence} > 0 and ${t.rowCount} >= 0`,
    ),
    index("data_generations_expiry_idx").on(t.expiresAt),
    // Workspace usage and data_generation_releasable read a workspace's
    // generations by dataset and sequence (#604).
    index("data_generations_workspace_idx").on(
      t.workspaceId,
      t.datasetId,
      t.sequence,
    ),
  ],
);

export const dataRecords = pgTable(
  "data_records",
  {
    generationId: uuid("generation_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    recordKey: text("record_key").notNull(),
    collectedAt: timestamp("collected_at", { withTimezone: true }).notNull(),
    values: jsonb("values").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.recordKey] }),
    foreignKey({
      columns: [t.generationId, t.workspaceId],
      foreignColumns: [dataGenerations.id, dataGenerations.workspaceId],
      name: "data_records_generation_fk",
    }).onDelete("cascade"),
    check(
      "data_records_value_limit",
      sql`octet_length(${t.values}::text) <= 131072`,
    ),
    index("data_records_expiry_idx").on(t.expiresAt),
  ],
);

export const dataPreparations = pgTable(
  "data_preparations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    graph: jsonb("graph").notNull(),
    version: integer("version").notNull().default(1),
    publishedVersion: integer("published_version"),
    restoredFromVersion: integer("restored_from_version"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("data_preparations_tenant_key").on(t.id, t.workspaceId),
    index("data_preparations_project_idx").on(t.workspaceId, t.projectId),
    check(
      "data_preparations_versions",
      sql`${t.version} > 0 and (${t.publishedVersion} is null or ${t.publishedVersion} > 0)`,
    ),
  ],
);
export const dataPreparationVersions = pgTable(
  "data_preparation_versions",
  {
    preparationId: uuid("preparation_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    version: integer("version").notNull(),
    graph: jsonb("graph").notNull(),
    outputSchemas: jsonb("output_schemas").notNull(),
    dependencies: jsonb("dependencies").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.preparationId, t.workspaceId, t.version] }),
    foreignKey({
      columns: [t.preparationId, t.workspaceId],
      foreignColumns: [dataPreparations.id, dataPreparations.workspaceId],
      name: "data_preparation_versions_parent_fk",
    }).onDelete("cascade"),
    check("data_preparation_versions_positive", sql`${t.version} > 0`),
  ],
);
export const dataModels = pgTable(
  "data_models",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    definition: jsonb("definition").notNull(),
    version: integer("version").notNull().default(1),
    publishedVersion: integer("published_version"),
    restoredFromVersion: integer("restored_from_version"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("data_models_tenant_key").on(t.id, t.workspaceId),
    index("data_models_project_idx").on(t.workspaceId, t.projectId),
    check(
      "data_models_versions",
      sql`${t.version} > 0 and (${t.publishedVersion} is null or ${t.publishedVersion} > 0)`,
    ),
  ],
);
export const dataModelReleases = pgTable(
  "data_model_releases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    modelId: uuid("model_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    version: integer("version").notNull(),
    definition: jsonb("definition").notNull(),
    dependencies: jsonb("dependencies").notNull(),
    schemaBindings: jsonb("schema_bindings").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("data_model_releases_tenant_key").on(t.id, t.workspaceId),
    unique("data_model_releases_version_key").on(
      t.modelId,
      t.workspaceId,
      t.version,
    ),
    foreignKey({
      columns: [t.modelId, t.workspaceId],
      foreignColumns: [dataModels.id, dataModels.workspaceId],
      name: "data_model_releases_parent_fk",
    }).onDelete("cascade"),
    check("data_model_releases_positive", sql`${t.version} > 0`),
  ],
);
export const dataModelQuerySnapshots = pgTable(
  "data_model_query_snapshots",
  {
    releaseId: uuid("release_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    queryKey: text("query_key").notNull(),
    generations: jsonb("generations").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.releaseId, t.queryKey] }),
    foreignKey({
      columns: [t.releaseId, t.workspaceId],
      foreignColumns: [dataModelReleases.id, dataModelReleases.workspaceId],
      name: "data_model_query_snapshots_release_fk",
    }).onDelete("cascade"),
    index("data_model_query_snapshots_expiry_idx").on(t.expiresAt),
    // Retained-generation pin checks (prune and storage accounting).
    index("data_model_query_snapshots_workspace_idx").on(t.workspaceId),
  ],
);

/** Immutable prepared output, identified by definition and complete source vector. */
export const dataPreparedGenerations = pgTable(
  "data_prepared_generations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    preparationId: uuid("preparation_id").notNull(),
    version: integer("version").notNull(),
    inputKey: text("input_key").notNull(),
    generations: jsonb("generations").notNull(),
    outputs: jsonb("outputs").notNull(),
    byteSize: integer("byte_size").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("data_prepared_generations_input_key").on(
      t.preparationId,
      t.workspaceId,
      t.version,
      t.inputKey,
    ),
    foreignKey({
      columns: [t.preparationId, t.workspaceId, t.version],
      foreignColumns: [
        dataPreparationVersions.preparationId,
        dataPreparationVersions.workspaceId,
        dataPreparationVersions.version,
      ],
      name: "data_prepared_generations_version_fk",
    }).onDelete("cascade"),
    check("data_prepared_generations_size_check", sql`${t.byteSize} >= 0`),
    index("data_prepared_generations_expiry_idx").on(t.expiresAt),
    // The prepared-cache quota sums a workspace's entries (#604).
    index("data_prepared_generations_workspace_idx").on(t.workspaceId),
  ],
);

/** Written only by the installation operator, never by workspace membership. */
export const dataWorkspacePolicies = pgTable("data_workspace_policies", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  overrides: jsonb("overrides").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Idempotent template creation; result IDs never authorize a subsequent read. */
export const dataTemplateInstalls = pgTable(
  "data_template_installs",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    requestHash: text("request_hash").notNull(),
    result: jsonb("result").notNull(),
    /** Which template, and which version of it, the install was made from. */
    templateId: text("template_id").notNull().default("store_portfolio"),
    templateVersion: integer("template_version").notNull().default(1),
    /**
     * The install inputs the template builds from; null for an install made
     * before versions existed until it is completed (store-template-legacy).
     */
    inputs: jsonb("inputs"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.requestId] }),
    check(
      "data_template_installs_hash",
      sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "data_template_installs_version_positive",
      sql`${table.templateVersion} > 0`,
    ),
  ],
);

/**
 * One record a template install created, under its template key, with the
 * content it was created from (the "original" of three-way updates).
 * Datasets have no original. Baseline rows of installs made before versions
 * carry `legacy:<id>` keys for preparations until the install is completed.
 */
export const dataTemplateRecords = pgTable(
  "data_template_records",
  {
    workspaceId: uuid("workspace_id").notNull(),
    requestId: uuid("request_id").notNull(),
    key: text("key").notNull(),
    kind: text("kind").notNull(),
    recordId: uuid("record_id").notNull(),
    templateVersion: integer("template_version").notNull(),
    original: jsonb("original"),
    /** Dashboards: widget id → widget template key; customer widgets absent. */
    widgetKeys: jsonb("widget_keys"),
    detachedAt: timestamp("detached_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.requestId, table.key],
    }),
    foreignKey({
      name: "data_template_records_install_fk",
      columns: [table.workspaceId, table.requestId],
      foreignColumns: [
        dataTemplateInstalls.workspaceId,
        dataTemplateInstalls.requestId,
      ],
    }).onDelete("cascade"),
    index("data_template_records_record_idx").on(
      table.workspaceId,
      table.recordId,
    ),
    check(
      "data_template_records_kind_valid",
      sql`${table.kind} in ('preparation','model','dashboard','dataset')`,
    ),
    check(
      "data_template_records_original",
      sql`(${table.kind} = 'dataset') = (${table.original} is null)`,
    ),
  ],
);

/**
 * One update of an install from one template version to another: the
 * customer's decisions, the drafts it wrote and the dashboard copies it made.
 * At most one is open (closedAt null) per install.
 */
export const dataTemplateUpdates = pgTable(
  "data_template_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    requestId: uuid("request_id").notNull(),
    fromVersion: integer("from_version").notNull(),
    toVersion: integer("to_version").notNull(),
    decisions: jsonb("decisions").notNull(),
    /** `{ key, kind, recordId, version }[]` */
    drafts: jsonb("drafts").notNull(),
    /** `{ key, originalId, copyId, swappedAt, swappedBackAt }[]` */
    dashboards: jsonb("dashboards").notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "data_template_updates_install_fk",
      columns: [table.workspaceId, table.requestId],
      foreignColumns: [
        dataTemplateInstalls.workspaceId,
        dataTemplateInstalls.requestId,
      ],
    }).onDelete("cascade"),
    uniqueIndex("data_template_updates_one_open")
      .on(table.workspaceId, table.requestId)
      .where(sql`${table.closedAt} is null`),
    check(
      "data_template_updates_versions",
      sql`${table.fromVersion} > 0 and ${table.toVersion} > 0`,
    ),
  ],
);

/**
 * The owner's settings of one product of a store-template install (#708):
 * paid or free (`auto` derives it from proceeds) and the Vercel Web
 * Analytics project of the app's website. A product without a row has the
 * defaults (auto, no website), so installs made before this table need no
 * rows. The website connection is bound to the install's workspace by the
 * composite foreign key; deleting the connection clears only the website
 * connection (hand-written `ON DELETE SET NULL (website_connection_id)` in
 * migration 0079); a project id left without its connection reads as no
 * website.
 */
export const dataTemplateProducts = pgTable(
  "data_template_products",
  {
    workspaceId: uuid("workspace_id").notNull(),
    requestId: uuid("request_id").notNull(),
    /** The product id of the install's products and mapping tables. */
    productId: text("product_id").notNull(),
    pricing: text("pricing").notNull().default("auto"),
    websiteConnectionId: uuid("website_connection_id"),
    websiteResourceId: text("website_resource_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.requestId, table.productId],
    }),
    foreignKey({
      name: "data_template_products_install_fk",
      columns: [table.workspaceId, table.requestId],
      foreignColumns: [
        dataTemplateInstalls.workspaceId,
        dataTemplateInstalls.requestId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "data_template_products_website_fk",
      columns: [table.websiteConnectionId, table.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
    }).onDelete("set null"),
    index("data_template_products_website_idx")
      .on(table.websiteConnectionId)
      .where(sql`${table.websiteConnectionId} is not null`),
    check(
      "data_template_products_pricing_valid",
      sql`${table.pricing} in ('auto','paid','free')`,
    ),
    check(
      "data_template_products_website_pair",
      sql`${table.websiteConnectionId} is null or ${table.websiteResourceId} is not null`,
    ),
    check(
      "data_template_products_ids_length",
      sql`length(${table.productId}) between 1 and 65600 and (${table.websiteResourceId} is null or length(${table.websiteResourceId}) between 1 and 1024)`,
    ),
  ],
);

/**
 * Disposable immutable parsed provider report, never shared across
 * connections. A row with a null committedAt is a draft (ADR 0024): written
 * page by page within one connector call, never readable, and short-lived.
 */
export const dataConnectorStages = pgTable(
  "data_connector_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").notNull(),
    connectorId: text("connector_id").notNull(),
    key: text("key").notNull(),
    datasetKey: text("dataset_key").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    metadata: jsonb("metadata").notNull(),
    digest: text("digest").notNull(),
    byteSize: integer("byte_size").notNull(),
    sourceCollectedAt: timestamp("source_collected_at", {
      withTimezone: true,
    }).notNull(),
    sourceExpiresAt: timestamp("source_expires_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    committedAt: timestamp("committed_at", { withTimezone: true }),
  },
  (t) => [
    unique("data_connector_stages_tenant_key").on(t.id, t.workspaceId),
    // Drafts never claim a key: a retried call can start a new one while an
    // abandoned draft of the same key waits for expiry.
    uniqueIndex("data_connector_stages_connection_key")
      .on(t.connectionId, t.key)
      .where(sql`${t.committedAt} is not null`),
    foreignKey({
      columns: [t.connectionId, t.workspaceId],
      foreignColumns: [connections.id, connections.workspaceId],
      name: "data_connector_stages_connection_fk",
    }).onDelete("cascade"),
    check(
      "data_connector_stages_size",
      sql`${t.byteSize} between 0 and 134217728`,
    ),
    index("data_connector_stages_expiry_idx").on(t.expiresAt),
    // The staging quota sums a workspace's live stages (#604).
    index("data_connector_stages_workspace_idx").on(t.workspaceId, t.expiresAt),
  ],
);

export const dataConnectorStagePages = pgTable(
  "data_connector_stage_pages",
  {
    stageId: uuid("stage_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    pageKey: text("page_key").notNull(),
    /** Pages written before 0067; new pages are stored in payloadGzip. */
    payload: jsonb("payload"),
    /** The page's JSON text, gzip-compressed (ADR 0024). */
    payloadGzip: bytea("payload_gzip"),
    digest: text("digest").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.stageId, t.pageKey] }),
    foreignKey({
      columns: [t.stageId, t.workspaceId],
      foreignColumns: [dataConnectorStages.id, dataConnectorStages.workspaceId],
      name: "data_connector_stage_pages_stage_fk",
    }).onDelete("cascade"),
    check(
      "data_connector_stage_pages_size",
      sql`octet_length(${t.payload}::text) <= 2097152`,
    ),
    check(
      "data_connector_stage_pages_gzip_size",
      sql`octet_length(${t.payloadGzip}) <= 2097152`,
    ),
    check(
      "data_connector_stage_pages_one_payload",
      sql`(${t.payload} is null) <> (${t.payloadGzip} is null)`,
    ),
  ],
);
