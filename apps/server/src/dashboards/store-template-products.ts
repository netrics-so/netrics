import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  STORE_PRODUCT_ID_MAX,
  storeTemplateResultSchema,
  type StoreProductPricing,
  sourceDatasetSchema,
  type StoreTemplateLinksRequest,
  type StoreTemplateProducts,
  type StoreTemplateProductsRequest,
} from "@netrics/contracts";
import {
  connectionHasResource,
  resourceIsSelected,
  insertAuditEvent,
  listResourceIcons,
  lockWorkspaceIngestion,
  resolveDataPolicy,
  resourceNameKey,
  schema,
  withWorkspace,
  type Database,
  type ImageRow,
  type Transaction,
  notDraftConnection,
} from "@netrics/database";
import {
  DEFAULT_DATA_POLICY,
  exceedsDataPolicy,
  type DataPolicy,
} from "@netrics/domain";
import {
  createDataLoader,
  createDataService,
  currentGeneration,
  DataServiceError,
  readableRecords,
} from "../data/service.js";
import { presentImage } from "../images/service.js";
import { deriveInstallCompletion } from "./store-template-legacy.js";
import { STORE_TEMPLATE_ID } from "./store-template.js";
import {
  STORE_SOURCE_DATASETS,
  type StoreIconFetcher,
} from "./store-template-service.js";
import {
  appSlideKey,
  type StoreAppIdentity,
  type StoreConnectorId,
} from "./store-portfolio.js";

/**
 * Product identity of a store-template install (#708): per product its
 * icon, paid or free, and linked website, for the App Portfolio template's
 * app slides (#709).
 *
 * Where it lives: the products are those of the install's products and
 * mapping tables (manual datasets the customer edits), plus every app no
 * product claims (its product id is its app key, as in the preparations).
 * The owner's settings are rows of `data_template_products`, keyed by that
 * product id; a product without a row has the defaults (auto, no website),
 * so installs made before it need nothing. The settings are not fields of
 * the products table: an app without a product has no row there, the table
 * is edited freely in Data & measures (a website link there could not be
 * checked against the workspace), and adding fields would change the
 * schema of every install's table.
 *
 * Derived on read, never stored: the icon (the stored resource icon, which
 * the daily icon refresh replaces in place) and auto paid or free (proceeds
 * in the last 90 days in the synced source rows), so both follow the data
 * without a job of their own.
 */

/** The window auto paid or free looks at. */
export const PROCEEDS_WINDOW_DAYS = 90;

type Actor = { workspaceId: string; callerId: string };
type ProductApp = StoreTemplateProducts["products"][number]["apps"][number];

function reject(code: string, status: 400 | 404 | 409 | 413 = 400): never {
  throw new DataServiceError(code, status);
}

/** A decimal text as numeric; null (not an error) for anything else. */
const decimal = (text: ReturnType<typeof sql>) =>
  sql`(case when ${text} ~ '^-?[0-9]+([.][0-9]+)?$' then (${text})::numeric end)`;

/**
 * Sources whose data is gone or not there yet read as no rows: the identity
 * then shows no proceeds and no report-only apps for them, as the
 * dashboards show no data. Row-limit and other failures still fail.
 */
const NO_DATA = new Set([
  "data_source_expired",
  "data_source_history_unavailable",
  "data_source_not_found",
]);

/**
 * What the install's tables and synced reports say, read through the data
 * reader (createDataLoader) that dashboards and queries use, so the same
 * guarantees hold: the resolved policy's row budget (413
 * data_source_row_limit), its retention ceiling on collected records, and
 * stored expiry of generations and records.
 *
 * - `products`, `mapping`: the rows of the install's Products and mapping
 *   tables.
 * - `dataApps`: the apps the synced source rows name (STORE_SOURCE_DATASETS).
 * - `proceeds`: app keys with proceeds since `since` (YYYY-MM-DD): App Store
 *   sales rows whose units and developer proceeds per unit are both
 *   positive or both negative (a positive product), Play earnings rows with
 *   a positive amount (charges; fees and refunds are negative).
 */
export async function readInstallData(
  tx: Transaction,
  workspaceId: string,
  input: {
    productDatasetId: string;
    mappingDatasetId: string;
    connectionIds: string[];
    since: string;
    now: Date;
    policy: DataPolicy;
    /** The tables' rows when the caller just wrote them (an install). */
    tables?: {
      products: Record<string, unknown>[];
      mapping: Record<string, unknown>[];
    };
  },
) {
  // The policy's query timeout, as dashboard data reads set it.
  await tx.execute(
    sql`select set_config('statement_timeout', ${String(input.policy.queryTimeoutMs ?? 0)}, true)`,
  );
  const loader = createDataLoader(tx, workspaceId, input.now, {
    policy: input.policy,
    allowPendingResults: true,
  });
  const rows = async (datasetId: string) => {
    try {
      return (await loader.load(datasetId)).rows;
    } catch (error) {
      if (error instanceof DataServiceError && NO_DATA.has(error.code))
        return [];
      throw error;
    }
  };
  const products =
    input.tables?.products ?? (await rows(input.productDatasetId));
  const mapping = input.tables?.mapping ?? (await rows(input.mappingDatasetId));
  const keys = [...new Set(Object.values(STORE_SOURCE_DATASETS).flat())];
  const sources = input.connectionIds.length
    ? await tx
        .select({
          id: schema.dataDatasets.id,
          connectionId: schema.dataDatasets.connectionId,
          key: schema.dataDatasets.key,
        })
        .from(schema.dataDatasets)
        .where(
          and(
            eq(schema.dataDatasets.workspaceId, workspaceId),
            eq(schema.dataDatasets.kind, "source"),
            inArray(schema.dataDatasets.connectionId, input.connectionIds),
            inArray(schema.dataDatasets.key, keys),
          ),
        )
        .orderBy(
          asc(schema.dataDatasets.connectionId),
          asc(schema.dataDatasets.key),
        )
    : [];
  // The synced reports can be large (a year of App Store sales of a few
  // apps is ~200,000 rows): one bounded aggregate per dataset instead of
  // loading the rows. The data loader has no filter or column pushdown, so
  // the aggregate shares its generation choice (currentGeneration) and
  // record eligibility (readableRecords: stored expiry, retention ceiling)
  // and the policy's row budget applies to the apps it returns.
  const dataApps: { connectionId: string; appId: string }[] = [],
    proceeds = new Set<string>();
  const appId = sql<string>`${schema.dataRecords.values}->>'app_id'`,
    value = (field: string) => sql`${schema.dataRecords.values}->>${field}`;
  for (const source of sources) {
    const generation = await currentGeneration(tx, workspaceId, source.id);
    // None yet, or expired: no rows, as dashboards show none.
    if (
      !generation ||
      (generation.expiresAt && generation.expiresAt <= input.now)
    )
      continue;
    const paid =
      source.key === "sales_rows"
        ? sql`${value("day")} >= ${input.since}
            and sign(${decimal(value("units"))})
              * sign(${decimal(value("developer_proceeds_per_unit"))}) > 0`
        : source.key === "earning_rows"
          ? sql`${value("transaction_day")} >= ${input.since}
              and ${decimal(value("merchant_amount"))} > 0`
          : sql`false`;
    const query = tx
      .select({
        appId,
        proceeds: sql<boolean>`coalesce(bool_or(${paid}), false)`,
      })
      .from(schema.dataRecords)
      .where(
        and(
          readableRecords(workspaceId, generation.id, input.now, input.policy),
          sql`coalesce(${appId}, '') <> ''`,
        ),
      )
      .groupBy(appId)
      .orderBy(appId);
    const apps = await (input.policy.queryRows === null
      ? query
      : query.limit(input.policy.queryRows + 1));
    if (exceedsDataPolicy(apps.length, input.policy.queryRows))
      reject("data_source_row_limit", 413);
    for (const app of apps) {
      const key = source.connectionId! + ":" + app.appId;
      dataApps.push({ connectionId: source.connectionId!, appId: app.appId });
      if (app.proceeds) proceeds.add(key);
    }
  }
  return { products, mapping, dataApps, proceeds };
}

/** An app of an install's connections, as the products resolve it. */
type CatalogApp = ProductApp;

/**
 * The products of an install, resolved exactly as the template's
 * preparations resolve every row (buildStorePreparation): an app's product
 * is its mapping row's product_id, else its own app key; the product's name
 * is its Products row's product_name, else its first app's resource name,
 * else that app's id. The apps are the connections' catalog plus every app
 * the mapping names (its name then is its id, as in the data without a
 * resource name). A product without apps is not listed: no data row has
 * it. Products keep the Products table's order, then their first app's.
 * store-template-products-parity.test.ts runs both on the same tables.
 */
export function resolveStoreProducts(input: {
  products: Record<string, unknown>[];
  mapping: Record<string, unknown>[];
  /** The install's connections and their connectors. */
  connectors: Map<string, StoreConnectorId>;
  /** The connections' apps (complete catalog). */
  apps: CatalogApp[];
  /**
   * The apps of the synced source rows: Play names packages in earnings
   * reports that discovery never listed, and the preparations build a
   * product for each (named by its id, as no resource name exists).
   */
  dataApps?: { connectionId: string; appId: string }[];
}): { productId: string; name: string; apps: ProductApp[] }[] {
  // coalesce semantics: only null falls back; an empty string is a value
  // (an empty product id or name stays empty, as in the prepared rows).
  const names = new Map<string, string | null>();
  for (const row of input.products) {
    const id = row.product_id,
      name = row.product_name;
    if (typeof id === "string" && !names.has(id))
      names.set(id, typeof name === "string" ? name : null);
  }
  const mapped = mappedProducts(input.mapping);
  const apps = new Map<string, ProductApp>();
  for (const app of input.apps)
    if (input.connectors.has(app.connectionId) && app.appId !== "__unmapped")
      if (!apps.has(app.connectionId + ":" + app.appId))
        apps.set(app.connectionId + ":" + app.appId, app);
  for (const app of input.dataApps ?? []) {
    const key = app.connectionId + ":" + app.appId,
      connectorId = input.connectors.get(app.connectionId);
    if (!connectorId || !app.appId || app.appId === "__unmapped") continue;
    if (!apps.has(key))
      apps.set(key, {
        connectionId: app.connectionId,
        appId: app.appId,
        name: app.appId,
        connectorId,
      });
  }
  for (const key of mapped.keys()) {
    const cut = key.indexOf(":"),
      connectionId = key.slice(0, cut),
      appId = key.slice(cut + 1),
      connectorId = input.connectors.get(connectionId);
    if (cut < 0 || !connectorId || !appId || appId === "__unmapped") continue;
    if (!apps.has(key))
      apps.set(key, { connectionId, appId, name: appId, connectorId });
  }
  const grouped = new Map<string, ProductApp[]>();
  for (const [key, app] of apps) {
    const productId = mapped.get(key) ?? key;
    grouped.set(productId, [...(grouped.get(productId) ?? []), app]);
  }
  const order = [
    ...[...names.keys()].filter((id) => grouped.has(id)),
    ...[...grouped.keys()].filter((id) => !names.has(id)),
  ];
  return order.map((productId) => {
    const productApps = grouped.get(productId)!;
    return {
      productId,
      name: names.get(productId) ?? productApps[0]!.name,
      apps: productApps,
    };
  });
}

/**
 * Every discovered resource of the connections (only the selected ones
 * when a connection syncs a selection), not the 500 that
 * listNamedResources returns: an app left out would vanish from the
 * products and its settings be refused. Bounded by the workspace's query
 * row limit, which answers 413 data_source_row_limit instead of a cut list.
 */
async function resourceCatalog(
  tx: Transaction,
  workspaceId: string,
  connectionIds: string[],
  queryRows: number | null,
): Promise<
  {
    connectionId: string;
    resourceId: string;
    name: string;
    domains: string[];
  }[]
> {
  if (!connectionIds.length) return [];
  const rows = await tx.execute(sql`
    select distinct on (r.connection_id, r.resource_id)
      r.connection_id, r.resource_id, r.name, r.domains
    from connection_resources r
    join connections c
      on c.workspace_id = ${workspaceId} and c.id = r.connection_id
    where r.workspace_id = ${workspaceId}
      and r.connection_id in (${sql.join(
        connectionIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      and not exists (
        select 1 from metric_definitions m
        where m.connector_id = c.connector_id
          and r.kind <> 'resource' and m.dimensions ? r.kind
      )
      and ${resourceIsSelected(
        sql`c.config`,
        sql`c.connector_id`,
        sql`r.resource_id`,
      )}
    order by r.connection_id, r.resource_id, r.name
    ${queryRows === null ? sql`` : sql`limit ${queryRows + 1}`}`);
  if (exceedsDataPolicy(rows.length, queryRows))
    reject("data_source_row_limit", 413);
  return rows
    .map((row) => ({
      connectionId: row.connection_id as string,
      resourceId: row.resource_id as string,
      name: row.name as string,
      domains: (row.domains as string[] | null) ?? [],
    }))
    .sort(
      (a, b) =>
        a.connectionId.localeCompare(b.connectionId) ||
        a.name.localeCompare(b.name) ||
        a.resourceId.localeCompare(b.resourceId),
    );
}

/**
 * What the products of an install are read from, when not the stored
 * install: its tables and connections while it is being installed, or
 * the connections a scope change chooses.
 */
export interface StoreProductSources {
  result: { productDatasetId: string; mappingDatasetId: string };
  connections: { id: string; connectorId: StoreConnectorId }[];
  /** The Products and mapping rows, when the caller just wrote them. */
  tables?: {
    products: Record<string, unknown>[];
    mapping: Record<string, unknown>[];
  };
}

/** The install's product identities (see the module comment). */
export async function readStoreProducts(
  tx: Transaction,
  workspaceId: string,
  requestId: string,
  now: Date,
  /** The deployment's data policy (NETRICS_DATA_POLICY). */
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
  sources?: StoreProductSources,
): Promise<StoreTemplateProducts> {
  let result: StoreProductSources["result"],
    inputConnections: StoreProductSources["connections"];
  if (sources) {
    ({ result, connections: inputConnections } = sources);
  } else {
    const [install] = await tx
      .select({ result: schema.dataTemplateInstalls.result })
      .from(schema.dataTemplateInstalls)
      .where(
        and(
          eq(schema.dataTemplateInstalls.workspaceId, workspaceId),
          eq(schema.dataTemplateInstalls.requestId, requestId),
          // The App Portfolio's products only: another template's install
          // (a Developer Portfolio, #913) is not found here.
          eq(schema.dataTemplateInstalls.templateId, STORE_TEMPLATE_ID),
        ),
      );
    if (!install) reject("store_template_not_found", 404);
    const completion = await deriveInstallCompletion(
      tx,
      workspaceId,
      requestId,
    );
    if (!completion.ok) reject("store_template_baseline_unavailable", 409);
    result = storeTemplateResultSchema.parse(install.result);
    inputConnections = completion.inputs.connections;
  }
  const connections = new Map(
    inputConnections.map((connection) => [
      connection.id,
      connection.connectorId,
    ]),
  );
  const connectionIds = [...connections.keys()];
  const policy = (await resolveDataPolicy(tx, workspaceId, defaults)).policy;
  const resources = await resourceCatalog(
    tx,
    workspaceId,
    connectionIds,
    policy.queryRows,
  );
  const icons = await listResourceIcons(tx, workspaceId);
  const settings = await tx
    .select()
    .from(schema.dataTemplateProducts)
    .where(
      and(
        eq(schema.dataTemplateProducts.workspaceId, workspaceId),
        eq(schema.dataTemplateProducts.requestId, requestId),
      ),
    );
  // The tables' rows with the snapshot they belong to (#783): a link made
  // on what is shown names exactly these snapshots, whatever is committed
  // between the reads.
  const tables = sources?.tables
    ? null
    : await Promise.all(
        [result.productDatasetId, result.mappingDatasetId].map((datasetId) =>
          readManualTable(tx, workspaceId, datasetId, now, policy, true),
        ),
      );
  const {
    products: productRows,
    mapping: mappingRows,
    dataApps,
    proceeds,
  } = await readInstallData(tx, workspaceId, {
    ...(sources?.tables
      ? { tables: sources.tables }
      : { tables: { products: tables![0]!.rows, mapping: tables![1]!.rows } }),
    productDatasetId: result.productDatasetId,
    mappingDatasetId: result.mappingDatasetId,
    connectionIds,
    since: new Date(now.getTime() - PROCEEDS_WINDOW_DAYS * 86_400_000)
      .toISOString()
      .slice(0, 10),
    now,
    policy,
  });
  const products = resolveStoreProducts({
    products: productRows,
    mapping: mappingRows,
    connectors: connections,
    apps: resources.map((resource) => ({
      connectionId: resource.connectionId,
      appId: resource.resourceId,
      name: resource.name,
      connectorId: connections.get(resource.connectionId)!,
    })),
    dataApps,
  });
  const discovered = new Set(
    resources.map(
      (resource) => resource.connectionId + ":" + resource.resourceId,
    ),
  );
  const iconOf = new Map<string, ImageRow>();
  for (const icon of icons) {
    const key = resourceNameKey(icon.connectionId!, icon.resourceId!);
    if (!iconOf.has(key)) iconOf.set(key, icon);
  }
  const settingOf = new Map(settings.map((row) => [row.productId, row]));
  // The apps' and websites' domains (#987), for suggestions by domain.
  const domains: Record<string, string[]> = {};
  for (const resource of resources)
    if (resource.domains.length)
      domains[`${resource.connectionId}:${resource.resourceId}`] =
        resource.domains;
  const websites = await websiteChoices(
    tx,
    workspaceId,
    policy.queryRows,
    domains,
  );
  const projectName = new Map(
    websites.flatMap((website) =>
      website.projects.map((project) => [
        resourceNameKey(website.connectionId, project.id),
        project.name,
      ]),
    ),
  );
  return {
    requestId,
    products: products.map((product) => {
      const productId = product.productId;
      // App Store first: its icon is the app's own artwork (ADR 0015).
      const ordered = [
        ...product.apps.filter(
          (app) => app.connectorId === "app-store-connect",
        ),
        ...product.apps.filter((app) => app.connectorId === "google-play"),
      ];
      const iconApp = ordered.find((app) =>
        iconOf.has(resourceNameKey(app.connectionId, app.appId)),
      );
      // The icon service fetches icons of discovered resources only; an
      // app only the reports or the mapping name offers none.
      const iconSource = ordered.find((app) =>
        discovered.has(app.connectionId + ":" + app.appId),
      );
      const setting = settingOf.get(productId);
      const pricing = (setting?.pricing ?? "auto") as StoreProductPricing;
      const hadProceeds = product.apps.some((app) =>
        proceeds.has(app.connectionId + ":" + app.appId),
      );
      return {
        productId,
        name: product.name,
        apps: product.apps,
        icon: iconApp
          ? presentImage(
              iconOf.get(resourceNameKey(iconApp.connectionId, iconApp.appId))!,
            )
          : null,
        iconSource: iconSource
          ? {
              connectionId: iconSource.connectionId,
              resourceId: iconSource.appId,
            }
          : null,
        pricing,
        hadProceeds,
        paid: pricing === "auto" ? hadProceeds : pricing === "paid",
        notEditable:
          productId === ""
            ? ("store_product_id_empty" as const)
            : productId.length > STORE_PRODUCT_ID_MAX
              ? ("store_product_id_too_long" as const)
              : null,
        website:
          setting?.websiteConnectionId && setting.websiteResourceId
            ? {
                connectionId: setting.websiteConnectionId,
                projectId: setting.websiteResourceId,
                name:
                  projectName.get(
                    resourceNameKey(
                      setting.websiteConnectionId,
                      setting.websiteResourceId,
                    ),
                  ) ?? null,
              }
            : null,
      };
    }),
    websites,
    tables: {
      products: tables?.[0]!.generationId ?? null,
      mapping: tables?.[1]!.generationId ?? null,
    },
    domains,
    slides: Object.fromEntries(
      products.map((product) => [
        product.productId,
        appSlideKey(product.productId),
      ]),
    ),
  };
}

/**
 * A manual table's newest snapshot, the one a save must be made on
 * (saveManual's generationId check).
 */
async function latestGeneration(
  tx: Transaction,
  workspaceId: string,
  datasetId: string,
) {
  const [generation] = await tx
    .select()
    .from(schema.dataGenerations)
    .where(
      and(
        eq(schema.dataGenerations.workspaceId, workspaceId),
        eq(schema.dataGenerations.datasetId, datasetId),
      ),
    )
    .orderBy(desc(schema.dataGenerations.sequence))
    .limit(1);
  return generation;
}

/**
 * A manual table as an edit reads it (#783): its newest snapshot, the
 * schema it was written with, and every row with all its values. Rows past
 * the workspace's retention are not readable, and a snapshot missing some
 * is refused (409 data_source_expired) rather than written back shorter,
 * as the reference-table editor does.
 */
export async function readManualTable(
  tx: Transaction,
  workspaceId: string,
  datasetId: string,
  at: Date,
  policy: DataPolicy,
  /**
   * Read as the data loader does (#783): an expired snapshot reads as no
   * rows and rows past retention are left out, never refused. For reading;
   * an edit reads strictly.
   */
  partial = false,
) {
  const generation = await latestGeneration(tx, workspaceId, datasetId);
  const [version] = await tx
    .select({ definition: schema.dataSchemaVersions.definition })
    .from(schema.dataSchemaVersions)
    .where(
      and(
        eq(schema.dataSchemaVersions.workspaceId, workspaceId),
        eq(schema.dataSchemaVersions.datasetId, datasetId),
        ...(generation
          ? [eq(schema.dataSchemaVersions.version, generation.schemaVersion)]
          : []),
      ),
    )
    .orderBy(desc(schema.dataSchemaVersions.version))
    .limit(1);
  if (!version) reject("data_schema_not_found", 409);
  if (!generation)
    return {
      generationId: null,
      definition: sourceDatasetSchema.parse(version.definition),
      rows: [] as Record<string, unknown>[],
    };
  if (generation.expiresAt && generation.expiresAt <= at) {
    if (!partial) reject("data_source_expired", 409);
    return {
      generationId: generation.id,
      definition: sourceDatasetSchema.parse(version.definition),
      rows: [] as Record<string, unknown>[],
    };
  }
  if (exceedsDataPolicy(generation.rowCount, policy.queryRows))
    reject("data_source_row_limit", 413);
  const rows = await tx
    .select({ values: schema.dataRecords.values })
    .from(schema.dataRecords)
    .where(readableRecords(workspaceId, generation.id, at, policy))
    .orderBy(asc(schema.dataRecords.recordKey));
  if (!partial && rows.length !== generation.rowCount)
    reject("data_source_expired", 409);
  return {
    generationId: generation.id,
    definition: sourceDatasetSchema.parse(version.definition),
    rows: rows.map((row) => ({ ...(row.values as Record<string, unknown>) })),
  };
}

/**
 * The workspace's Vercel connections and all their (selected) projects.
 * A selected project no discovery has named yet (#782: the first sync is
 * still running, or waits for the provider's limit) is offered by its ID,
 * so apps can be linked before any sync has succeeded.
 */
async function websiteChoices(
  tx: Transaction,
  workspaceId: string,
  queryRows: number | null,
  /** Filled with each project's domains (#987), by resource key. */
  domains?: Record<string, string[]>,
) {
  const vercel = await tx
    .select({
      id: schema.connections.id,
      name: schema.connections.name,
      config: schema.connections.config,
    })
    .from(schema.connections)
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        notDraftConnection(),
        eq(schema.connections.connectorId, "vercel"),
      ),
    )
    .orderBy(asc(schema.connections.name), asc(schema.connections.id));
  const projects = await resourceCatalog(
    tx,
    workspaceId,
    vercel.map((connection) => connection.id),
    queryRows,
  );
  if (domains)
    for (const project of projects)
      if (project.domains.length)
        domains[`${project.connectionId}:${project.resourceId}`] =
          project.domains;
  return vercel.map((connection) => {
    const named = new Map(
      projects
        .filter((project) => project.connectionId === connection.id)
        .map((project) => [
          project.resourceId,
          { id: project.resourceId, name: project.name },
        ]),
    );
    const selection = (connection.config as Record<string, unknown>)
      .resourceSelection;
    const unnamed = (Array.isArray(selection) ? selection : [])
      .filter(
        (id): id is string =>
          typeof id === "string" && id !== "" && !named.has(id),
      )
      .sort()
      .map((id) => ({ id, name: id }));
    return {
      connectionId: connection.id,
      name: connection.name,
      projects: [...named.values(), ...unnamed],
    };
  });
}

export function createStoreProductService(deps: {
  db: Database;
  now?: () => Date;
  /** The deployment's data policy (NETRICS_DATA_POLICY). */
  policy?: DataPolicy;
  /** Fetches missing app icons (the install's fetch); none: no fetch. */
  fetchIcons?: StoreIconFetcher;
}) {
  const now = deps.now ?? (() => new Date()),
    policy = deps.policy ?? DEFAULT_DATA_POLICY;
  const read = (actor: Actor, requestId: string) =>
    withWorkspace(
      deps.db,
      { workspaceId: actor.workspaceId, userId: actor.callerId },
      (tx) =>
        readStoreProducts(tx, actor.workspaceId, requestId, now(), policy),
    );
  return {
    read,
    /**
     * Links the install's apps into products (#783), as a change of its
     * products and mapping tables (the reference tables Data & measures
     * edits), made on the snapshots the owner reviewed (`tables`):
     *
     * - only the rows the change concerns are written: the mapping rows of
     *   the apps it links and of the products it unlinks, the Products rows
     *   of the products it makes and of those it leaves without any mapping
     *   row; every other row stays, of connections out of the install's
     *   scope too, and a written row keeps its other columns;
     * - a table changed since its reviewed snapshot refuses the change
     *   (409 store_links_stale), unless the tables already hold it (a
     *   repeated request answers as the first did);
     * - a new product takes the pricing and website of its first app's
     *   current product.
     *
     * The slides follow through the template update the changed apps offer
     * (#709).
     */
    link(
      actor: Actor,
      requestId: string,
      input: Omit<StoreTemplateLinksRequest, "rename"> &
        Partial<Pick<StoreTemplateLinksRequest, "rename">>,
    ): Promise<StoreTemplateProducts> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const at = now();
          // The install's lock: one link at a time per install, and never
          // halfway through an update's apply.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${actor.workspaceId + ":" + requestId}))`,
          );
          // The workspace ingestion lock every manual-table write takes
          // (Data & measures included), before anything is read: no edit
          // commits between the generation check and the write.
          await lockWorkspaceIngestion(tx, actor.workspaceId);
          const current = await readStoreProducts(
            tx,
            actor.workspaceId,
            requestId,
            at,
            policy,
          );
          const completion = await deriveInstallCompletion(
            tx,
            actor.workspaceId,
            requestId,
          );
          if (!completion.ok)
            reject("store_template_baseline_unavailable", 409);
          // A dashboard fixed to one app filters by its product id, which
          // linking would change under it; installs made before versions
          // (no stored inputs) included.
          if (
            completion.inputs.fixedProduct ||
            (await liveDashboardFixed(tx, actor.workspaceId, requestId))
          )
            reject("store_links_fixed_app", 409);
          const [install] = await tx
            .select({ result: schema.dataTemplateInstalls.result })
            .from(schema.dataTemplateInstalls)
            .where(
              and(
                eq(schema.dataTemplateInstalls.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateInstalls.requestId, requestId),
              ),
            );
          const result = storeTemplateResultSchema.parse(install!.result);
          const known = new Set(
            current.products.flatMap((product) =>
              product.apps.map((app) => appKeyOf(app)),
            ),
          );
          const seen = new Set<string>();
          for (const product of input.link)
            for (const app of product.apps) {
              const key = appKeyOf(app);
              if (!known.has(key)) reject("store_product_unknown");
              if (seen.has(key)) reject("store_mapping_duplicate");
              seen.add(key);
            }
          if (
            new Set(input.link.map((p) => p.productId)).size < input.link.length
          )
            reject("store_mapping_duplicate");
          // A renamed product is one of the install's, or made here (#879).
          const listed = new Set([
            ...current.products.map((product) => product.productId),
            ...input.link.map((product) => product.productId),
          ]);
          const renamed = new Set<string>();
          for (const product of input.rename ?? []) {
            if (!listed.has(product.productId)) reject("store_product_unknown");
            if (renamed.has(product.productId))
              reject("store_mapping_duplicate");
            renamed.add(product.productId);
          }
          // The workspace's own retention and row limits, as the products
          // were read with.
          const resolved = (
            await resolveDataPolicy(tx, actor.workspaceId, policy)
          ).policy;
          const [products, mapping] = await Promise.all([
            readManualTable(
              tx,
              actor.workspaceId,
              result.productDatasetId,
              at,
              resolved,
            ),
            readManualTable(
              tx,
              actor.workspaceId,
              result.mappingDatasetId,
              at,
              resolved,
            ),
          ]);
          const change = applyLinks(products.rows, mapping.rows, input, known);
          if (!change.changed)
            // Already as asked: a repeated request.
            return readStoreProducts(
              tx,
              actor.workspaceId,
              requestId,
              at,
              policy,
            );
          if (
            input.tables.products !== products.generationId ||
            input.tables.mapping !== mapping.generationId ||
            change.conflict
          )
            reject("store_links_stale", 409);
          const data = createDataService(tx, now, policy, undefined, {
            batch: true,
          });
          for (const [datasetId, table, rows] of [
            [result.productDatasetId, products, change.products],
            [result.mappingDatasetId, mapping, change.mapping],
          ] as const)
            if (rows !== table.rows)
              await data.saveManual(
                actor,
                {
                  definition: table.definition,
                  // A new row has no value for the owner's own columns:
                  // empty where the column may be (a required one fails).
                  records: rows.map((values) => ({
                    values: Object.fromEntries([
                      ...table.definition.fields
                        .filter(
                          (field) => field.nullable && !(field.id in values),
                        )
                        .map((field) => [field.id, null]),
                      ...Object.entries(values),
                    ]),
                  })),
                  generationId: table.generationId,
                },
                datasetId,
              );
          // A new product starts with the settings of its first app's
          // current product that has some.
          const settings = await tx
            .select()
            .from(schema.dataTemplateProducts)
            .where(
              and(
                eq(schema.dataTemplateProducts.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateProducts.requestId, requestId),
              ),
            );
          const settingOf = new Map(
            settings.map((row) => [row.productId, row]),
          );
          const carried = input.link.flatMap((product) => {
            if (settingOf.has(product.productId)) return [];
            // The first app's product, defaults included (no row).
            const from = settingOf.get(
              change.productBefore(appKeyOf(product.apps[0]!)),
            );
            return from
              ? [
                  {
                    workspaceId: actor.workspaceId,
                    requestId,
                    productId: product.productId,
                    pricing: from.pricing,
                    websiteConnectionId: from.websiteConnectionId,
                    websiteResourceId: from.websiteResourceId,
                    updatedAt: at,
                  },
                ]
              : [];
          });
          if (carried.length)
            await tx.insert(schema.dataTemplateProducts).values(carried);
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action: "data.store_products_linked",
            target: requestId,
            metadata: {
              linked: input.link.map((product) => product.productId),
              unlinked: input.unlink.length,
              renamed: input.rename?.length ?? 0,
              apps: seen.size,
            },
          });
          return readStoreProducts(
            tx,
            actor.workspaceId,
            requestId,
            at,
            policy,
          );
        },
      );
    },
    /**
     * Fetches the icons the products lack and can fetch (#740), the same
     * validated fetch an install and an update run (best effort, failures
     * logged there), outside a transaction; answers the products after.
     */
    async retryIcons(
      actor: Actor,
      requestId: string,
    ): Promise<StoreTemplateProducts> {
      const sources = missingIconSources(
        (await read(actor, requestId)).products,
      );
      if (sources.length && deps.fetchIcons)
        await deps.fetchIcons(actor, sources);
      return read(actor, requestId);
    },
    /**
     * Sets the listed products' pricing and website. A product back at the
     * defaults loses its row. The website's connection must be a Vercel
     * connection of the actor's workspace that knows the project; the
     * composite foreign key holds the workspace binding in the database too.
     */
    update(
      actor: Actor,
      requestId: string,
      input: StoreTemplateProductsRequest,
    ): Promise<StoreTemplateProducts> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const at = now();
          const current = await readStoreProducts(
            tx,
            actor.workspaceId,
            requestId,
            at,
            policy,
          );
          // Past the settings key's size: a clear 400, not a failed write.
          if (
            input.products.some(
              (product) => product.productId.length > STORE_PRODUCT_ID_MAX,
            )
          )
            reject("store_product_id_too_long");
          const known = new Set(
            current.products.map((product) => product.productId),
          );
          const seen = new Set<string>();
          for (const product of input.products) {
            if (!known.has(product.productId) || seen.has(product.productId))
              reject("store_product_unknown");
            seen.add(product.productId);
          }
          const websiteIds = [
            ...new Set(
              input.products.flatMap((product) =>
                product.website ? [product.website.connectionId] : [],
              ),
            ),
          ];
          const vercel = websiteIds.length
            ? await tx
                .select({ id: schema.connections.id })
                .from(schema.connections)
                .where(
                  and(
                    eq(schema.connections.workspaceId, actor.workspaceId),
                    notDraftConnection(),
                    eq(schema.connections.connectorId, "vercel"),
                    inArray(schema.connections.id, websiteIds),
                  ),
                )
            : [];
          if (vercel.length !== websiteIds.length)
            reject("store_website_invalid");
          for (const product of input.products)
            if (
              product.website &&
              !(await connectionHasResource(
                tx,
                actor.workspaceId,
                product.website.connectionId,
                product.website.projectId,
              ))
            )
              reject("store_website_invalid");
          const defaults = input.products.filter(
            (product) => product.pricing === "auto" && !product.website,
          );
          if (defaults.length)
            await tx.delete(schema.dataTemplateProducts).where(
              and(
                eq(schema.dataTemplateProducts.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateProducts.requestId, requestId),
                inArray(
                  schema.dataTemplateProducts.productId,
                  defaults.map((product) => product.productId),
                ),
              ),
            );
          const rows = input.products
            .filter((product) => product.pricing !== "auto" || product.website)
            .map((product) => ({
              workspaceId: actor.workspaceId,
              requestId,
              productId: product.productId,
              pricing: product.pricing,
              websiteConnectionId: product.website?.connectionId ?? null,
              websiteResourceId: product.website?.projectId ?? null,
              updatedAt: at,
            }));
          if (rows.length)
            await tx
              .insert(schema.dataTemplateProducts)
              .values(rows)
              .onConflictDoUpdate({
                target: [
                  schema.dataTemplateProducts.workspaceId,
                  schema.dataTemplateProducts.requestId,
                  schema.dataTemplateProducts.productId,
                ],
                set: {
                  pricing: sql`excluded.pricing`,
                  websiteConnectionId: sql`excluded.website_connection_id`,
                  websiteResourceId: sql`excluded.website_resource_id`,
                  updatedAt: sql`excluded.updated_at`,
                },
              });
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action: "data.store_products_changed",
            target: requestId,
            metadata: { products: input.products.length },
          });
          return readStoreProducts(
            tx,
            actor.workspaceId,
            requestId,
            at,
            policy,
          );
        },
      );
    },
  };
}

/**
 * The apps of an install as template version 4 builds their slides
 * (#709), in slide order (by name, then product id): each product with an
 * app its connection lists (an app only the reports or the mapping name
 * has nothing to show on a slide of its own). Its App Store app is the
 * first listed App Store app of the product (the mapping groups listings
 * into products), its website one that is still listed; both are what the
 * slide's connection widgets read.
 */
export function storeAppIdentities(
  products: StoreTemplateProducts["products"],
): StoreAppIdentity[] {
  return products
    .filter((product) => product.iconSource !== null && product.productId)
    .map((product) => {
      const source = product.iconSource!;
      // iconSource is the first listed app, App Store first: an App Store
      // app when the product has a listed one.
      const sourceApp = product.apps.find(
        (app) =>
          app.connectionId === source.connectionId &&
          app.appId === source.resourceId,
      );
      return {
        productId: product.productId,
        // A slide needs a name: an empty product name (valid in the
        // editable Products table) falls back to its first app's name, then
        // its id. The product itself keeps its name.
        name: product.name.trim()
          ? product.name
          : (product.apps.find((app) => app.name.trim())?.name ??
            product.apps[0]?.appId ??
            product.productId),
        paid: product.paid,
        icon: product.icon?.id ?? null,
        appStore:
          sourceApp?.connectorId === "app-store-connect"
            ? { connectionId: source.connectionId, appId: source.resourceId }
            : null,
        stores: [...new Set(product.apps.map((app) => app.connectorId))].sort(),
        website:
          product.website && product.website.name !== null
            ? {
                connectionId: product.website.connectionId,
                projectId: product.website.projectId,
              }
            : null,
      };
    })
    .sort((a, b) => {
      const left = a.name.toLowerCase(),
        right = b.name.toLowerCase();
      return left < right
        ? -1
        : left > right
          ? 1
          : a.productId < b.productId
            ? -1
            : a.productId > b.productId
              ? 1
              : 0;
    });
}

/** An app whose icon can be fetched, for a product without one. */
export type StoreIconSource = { connectionId: string; resourceId: string };

/** The icons the products lack and can fetch (their icon source). */
export function missingIconSources(
  products: StoreTemplateProducts["products"],
): StoreIconSource[] {
  return products.flatMap((product) =>
    product.icon === null && product.iconSource ? [product.iconSource] : [],
  );
}

/**
 * The icons the products of an install about to be made lack and can
 * fetch: its connections' listed apps, grouped as the request groups them
 * (App Store app first, as the product identity resolves icons).
 */
export async function installIconSources(
  tx: Transaction,
  workspaceId: string,
  input: {
    connections: string[];
    groups: { id: string; apps: { connectionId: string; appId: string }[] }[];
  },
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
): Promise<StoreIconSource[]> {
  if (!input.connections.length) return [];
  const rows = await tx
    .select({
      id: schema.connections.id,
      connectorId: schema.connections.connectorId,
    })
    .from(schema.connections)
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        notDraftConnection(),
        inArray(schema.connections.id, input.connections),
      ),
    );
  const connectors = new Map<string, StoreConnectorId>();
  for (const row of rows)
    if (
      row.connectorId === "app-store-connect" ||
      row.connectorId === "google-play"
    )
      connectors.set(row.id, row.connectorId);
  const policy = (await resolveDataPolicy(tx, workspaceId, defaults)).policy;
  const resources = await resourceCatalog(
    tx,
    workspaceId,
    [...connectors.keys()],
    policy.queryRows,
  );
  const stored = new Set(
    (await listResourceIcons(tx, workspaceId)).map((icon) =>
      resourceNameKey(icon.connectionId!, icon.resourceId!),
    ),
  );
  const products = resolveStoreProducts({
    products: [],
    mapping: input.groups.flatMap((group) =>
      group.apps.map((app) => ({
        app_key: app.connectionId + ":" + app.appId,
        product_id: "product:" + group.id,
      })),
    ),
    connectors,
    apps: resources.map((resource) => ({
      connectionId: resource.connectionId,
      appId: resource.resourceId,
      name: resource.name,
      connectorId: connectors.get(resource.connectionId)!,
    })),
  });
  const listed = new Set(
    resources.map((r) => resourceNameKey(r.connectionId, r.resourceId)),
  );
  const sources: StoreIconSource[] = [];
  for (const product of products) {
    const ordered = [
      ...product.apps.filter((app) => app.connectorId === "app-store-connect"),
      ...product.apps.filter((app) => app.connectorId === "google-play"),
    ].filter((app) => listed.has(resourceNameKey(app.connectionId, app.appId)));
    if (
      ordered.length &&
      !ordered.some((app) =>
        stored.has(resourceNameKey(app.connectionId, app.appId)),
      )
    )
      sources.push({
        connectionId: ordered[0]!.connectionId,
        resourceId: ordered[0]!.appId,
      });
  }
  return sources;
}

type TableRow = Record<string, unknown>;
const appKeyOf = (app: { connectionId: string; appId: string }) =>
  app.connectionId + ":" + app.appId;
const text = (value: unknown) => (typeof value === "string" ? value : null);

/**
 * Each app key's product as the preparations and resolveStoreProducts read
 * the mapping table: its first row's product id. An app without a row is
 * its own product (its key), which callers apply.
 */
export function mappedProducts(
  rows: readonly Record<string, unknown>[],
): Map<string, string> {
  const products = new Map<string, string>();
  for (const row of rows) {
    const key = row.app_key,
      product = row.product_id;
    if (
      typeof key === "string" &&
      typeof product === "string" &&
      !products.has(key)
    )
      products.set(key, product);
  }
  return products;
}

/**
 * A link change applied to the rows of an install's products and mapping
 * tables (#783), pure. Only the rows it concerns change: the mapping rows
 * of the apps it links (merged into the app's first row, other columns
 * kept) and of the apps it unlinks, and the Products row of each product it
 * makes (merged likewise). No Products row is ever deleted: one no app
 * resolves to is listed nowhere (resolveStoreProducts, the preparations).
 * `changed` is false when the tables already hold the change (a repeated
 * request); `conflict` when the change no longer fits them (a new product
 * id taken; an unlinked product whose apps in scope are not exactly the
 * ones the owner saw). A table it leaves alone is answered as the same
 * array. `productBefore` is an app's product before the change.
 */
export function applyLinks(
  productRows: readonly TableRow[],
  mappingRows: readonly TableRow[],
  input: Pick<StoreTemplateLinksRequest, "link" | "unlink"> &
    Partial<Pick<StoreTemplateLinksRequest, "rename">>,
  /**
   * The install's in-scope app keys: a product's members are its apps
   * among them, the ones the owner saw. Rows of other apps stay.
   */
  scope: ReadonlySet<string>,
): {
  changed: boolean;
  conflict: boolean;
  products: readonly TableRow[];
  mapping: readonly TableRow[];
  productBefore: (appKey: string) => string;
} {
  const productOf = mappedProducts(mappingRows);
  const productBefore = (key: string) => productOf.get(key) ?? key;
  const referenced = (rows: readonly TableRow[]) =>
    new Set(
      rows.flatMap((row) => {
        const product = text(row.product_id);
        return product === null ? [] : [product];
      }),
    );
  const before = referenced(mappingRows);
  const named = new Map<string, TableRow>();
  for (const row of productRows) {
    const product = text(row.product_id);
    if (product !== null && !named.has(product)) named.set(product, row);
  }
  /**
   * A product's apps in scope now, as the owner sees them (the resolver's
   * rule: an app without a mapping row is its own product).
   */
  const members = (productId: string) =>
    new Set([...scope].filter((key) => productBefore(key) === productId));
  /** Whether an app in scope still has a mapping row to the product. */
  const mapped = (productId: string) =>
    [...scope].some((key) => productOf.get(key) === productId);
  const renames = input.rename ?? [];
  const done =
    input.link.every(
      (product) =>
        product.apps.every(
          (app) => productOf.get(appKeyOf(app)) === product.productId,
        ) &&
        [...productOf.values()].filter((id) => id === product.productId)
          .length === product.apps.length &&
        named.get(product.productId)?.product_name === product.name,
    ) &&
    input.unlink.every((product) => !mapped(product.productId)) &&
    renames.every(
      (product) => named.get(product.productId)?.product_name === product.name,
    );
  if (done)
    return {
      changed: false,
      conflict: false,
      products: productRows,
      mapping: mappingRows,
      productBefore,
    };
  const conflict =
    input.link.some(
      (product) =>
        before.has(product.productId) || named.has(product.productId),
    ) ||
    // The apps the owner saw, exactly: one added since (another tab
    // brought a connection back) or gone is a change to review again.
    input.unlink.some((product) => {
      const now = members(product.productId),
        seen = new Set(product.apps.map(appKeyOf));
      return now.size !== seen.size || [...seen].some((key) => !now.has(key));
    }) ||
    // A product renamed since the owner saw its name (#879).
    renames.some((product) => {
      const now = text(named.get(product.productId)?.product_name);
      return now !== null && now !== product.from && now !== product.name;
    });
  const linked = new Map(
    input.link.flatMap((product) =>
      product.apps.map((app) => [appKeyOf(app), product.productId] as const),
    ),
  );
  const unlinked = new Set(
    input.unlink.flatMap((product) =>
      product.apps.map((app) => `${product.productId}\u0000${appKeyOf(app)}`),
    ),
  );
  const firstRow = new Map<string, TableRow>();
  const mapping: TableRow[] = [];
  for (const row of mappingRows) {
    const key = text(row.app_key),
      product = text(row.product_id);
    if (key !== null && linked.has(key)) {
      if (!firstRow.has(key)) firstRow.set(key, row);
      continue;
    }
    if (
      product !== null &&
      key !== null &&
      unlinked.has(`${product}\u0000${key}`)
    )
      continue;
    mapping.push(row);
  }
  for (const [key, product] of linked)
    mapping.push({ ...firstRow.get(key), app_key: key, product_id: product });
  const made = new Map(
    input.link.map((product) => [product.productId, product.name]),
  );
  // Only the rows of the products it makes are written; none is deleted.
  const products: TableRow[] = productRows.filter((row) => {
    const product = text(row.product_id);
    return product === null || !made.has(product);
  });
  for (const [product, name] of made)
    products.push({
      ...named.get(product),
      product_id: product,
      product_name: name,
    });
  // A renamed product's row, merged in place (#879); added when it has none.
  for (const rename of renames) {
    if (made.has(rename.productId)) continue;
    const index = products.findIndex(
      (row) => text(row.product_id) === rename.productId,
    );
    if (index < 0)
      products.push({
        product_id: rename.productId,
        product_name: rename.name,
      });
    else products[index] = { ...products[index], product_name: rename.name };
  }
  const same = (a: readonly TableRow[], b: readonly TableRow[]) =>
    JSON.stringify(a) === JSON.stringify(b);
  return {
    changed: true,
    conflict,
    products: same(products, productRows) ? productRows : products,
    mapping: same(mapping, mappingRows) ? mappingRows : mapping,
    productBefore,
  };
}

/**
 * Whether the dashboard the install tracks (the one on the screens) filters
 * to one product (#783): its app filter has a fixed value. A scope change to
 * all apps clears the install's fixed product at once, while this dashboard
 * keeps its filter until the updated copy is swapped in, and again after a
 * swap back.
 */
async function liveDashboardFixed(
  tx: Transaction,
  workspaceId: string,
  requestId: string,
): Promise<boolean> {
  const rows = await tx
    .select({ dataFilters: schema.dashboards.dataFilters })
    .from(schema.dataTemplateRecords)
    .innerJoin(
      schema.dashboards,
      and(
        eq(
          schema.dashboards.workspaceId,
          schema.dataTemplateRecords.workspaceId,
        ),
        eq(schema.dashboards.id, schema.dataTemplateRecords.recordId),
      ),
    )
    .where(
      and(
        eq(schema.dataTemplateRecords.workspaceId, workspaceId),
        eq(schema.dataTemplateRecords.requestId, requestId),
        eq(schema.dataTemplateRecords.kind, "dashboard"),
        isNull(schema.dataTemplateRecords.detachedAt),
      ),
    );
  return rows.some((row) =>
    (Array.isArray(row.dataFilters) ? row.dataFilters : []).some(
      (filter: unknown) => {
        const fixed = (filter as { id?: unknown; fixedValue?: unknown })
          .fixedValue as { kind?: unknown; values?: unknown[] } | undefined;
        return (
          (filter as { id?: unknown }).id === "app" &&
          fixed?.kind === "values" &&
          (fixed.values?.length ?? 0) > 0
        );
      },
    ),
  );
}
