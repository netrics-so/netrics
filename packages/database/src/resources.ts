import { and, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  DEFAULT_LOCALE,
  localizedResourceNoun,
  normalizeDomains,
  type ConnectorTranslations,
} from "@netrics/domain";

import type { Transaction } from "./context.js";
import * as schema from "./schema.js";

// A connection's resources (#194): the apps, projects or properties its
// observations carry in their `resource` dimension, with the names the
// connector's discover reported. Runs as netrics_app inside withWorkspace;
// every statement also names the workspace (tenant isolation twice).

/** The dimension that names an observation's resource (all connectors). */
const RESOURCE_DIMENSION = "resource";
/** Most resources one listing returns. */
const MAX_RESOURCES = 500;

/**
 * Discover may also name the values of other dimensions (#374): an Apple
 * Ads campaign is a `connection_resources` row of kind `campaign`, the
 * label of the `campaign` dimension. A row whose kind is a dimension of
 * one of its connector's metrics (other than `resource`) labels that
 * dimension and is not a resource: it is no tile's resource choice and
 * names no `resource` value. `r` is the connection_resources row, the
 * connector id an SQL expression.
 */
function labelsResourceDimension(connectorId: ReturnType<typeof sql>) {
  return sql`not exists (
    select 1 from metric_definitions m
    where m.connector_id = ${connectorId}
      and r.kind <> ${RESOURCE_DIMENSION}
      and m.dimensions ? r.kind
  )`;
}

/** `discovered_at` of names no daily discovery has confirmed yet. */
const NEVER_DISCOVERED = new Date(0);

/**
 * Whether the connection's connector honors a stored resource selection
 * (its manifest's `supportsResourceSelection`, as migrate stores it).
 */
function honorsSelection(connectorId: SQL) {
  return sql`exists (
    select 1 from connectors k
    where k.id = ${connectorId}
      and k.manifest -> 'supportsResourceSelection' = 'true'::jsonb
  )`;
}

/**
 * Whether a connection collects nothing (#782): its connector honors
 * selections and an explicit empty one is stored. `config` and
 * `connectorId` are SQL expressions of the connections row.
 */
export function collectsNoResources(config: SQL, connectorId: SQL): SQL {
  return sql`(
    jsonb_typeof(${config} -> 'resourceSelection') = 'array'
    and jsonb_array_length(${config} -> 'resourceSelection') = 0
    and ${honorsSelection(connectorId)}
  )`;
}

/**
 * Whether the connection's stored selection includes a resource: the one
 * rule every reader of `config.resourceSelection` in SQL uses (#782), the
 * same as the sync engine's `selectedResourcesOf`. No selection stored
 * (also every connection from before selections existed) includes all
 * resources; a list includes its members; an explicit empty list includes
 * none for a connector that honors selections, and all for one that does
 * not. `config` and `connectorId` are SQL expressions of the connections
 * row, `resourceId` of the resource.
 */
export function resourceIsSelected(
  config: SQL,
  connectorId: SQL,
  resourceId: SQL,
): SQL {
  return sql`(
    jsonb_typeof(${config} -> 'resourceSelection') is distinct from 'array'
    or ${config} -> 'resourceSelection' ? ${resourceId}
    or (
      jsonb_array_length(${config} -> 'resourceSelection') = 0
      and not ${honorsSelection(connectorId)}
    )
  )`;
}

export interface DiscoveredResourceName {
  id: string;
  name: string;
  kind: string;
  /**
   * The web domains discover reported (#987), normalized here
   * (normalizeDomains). Absent: unknown, the stored ones stay; empty: none.
   */
  domains?: readonly string[];
}

/**
 * Records the names discover reported. Known resources get the new name,
 * unless discover only repeated the ID; resources missing from this discovery keep their last name, since their
 * observations stay. A row is keyed by its kind too (#394): an app, a
 * campaign and an ad group with one provider ID keep their own names.
 *
 * Domains (#987) are replaced by those a discovery reports, and kept when
 * it reports none (the field absent).
 *
 * `provisional` (#782) records names learned outside the sync engine's
 * daily discovery (before the first sync finishes, or when the selection
 * changes): they do not count as that discovery, so the engine's next
 * successful run still refreshes names and icons.
 */
export async function upsertConnectionResources(
  tx: Transaction,
  input: {
    workspaceId: string;
    connectionId: string;
    resources: readonly DiscoveredResourceName[];
    now: Date;
    provisional?: boolean;
  },
): Promise<void> {
  // One row per kind and id: a statement may not update the same key twice.
  const unique = new Map(
    input.resources.map((resource) => [
      `${resource.kind}\u0000${resource.id}`,
      resource,
    ]),
  );
  if (unique.size === 0) {
    return;
  }
  const resources = [...unique.values()];
  // Provider/account size is not a SQL parameter-count limit. Keep each
  // statement bounded while the caller's transaction remains atomic.
  for (let offset = 0; offset < resources.length; offset += 1000) {
    const chunk = resources.slice(offset, offset + 1000);
    // Only a listing that names domains writes the column (#987): one
    // that names none leaves it untouched.
    const withDomains = chunk.some((resource) => resource.domains);
    const discoveredAt = (
      input.provisional ? NEVER_DISCOVERED : input.now
    ).toISOString();
    const rows = chunk.map(
      (resource) =>
        sql`(${input.connectionId}::uuid, ${input.workspaceId}::uuid, ${resource.id}, ${resource.name}, ${resource.kind}, ${discoveredAt}::timestamptz${
          withDomains
            ? sql`, ${
                resource.domains
                  ? sql`array(select jsonb_array_elements_text(${JSON.stringify(
                      normalizeDomains(resource.domains),
                    )}::jsonb))`
                  : sql`null::text[]`
              }`
            : sql``
        })`,
    );
    await tx.execute(sql`
      insert into connection_resources
        (connection_id, workspace_id, resource_id, name, kind, discovered_at${
          withDomains ? sql`, domains` : sql``
        })
      values ${sql.join(rows, sql`, `)}
      on conflict (connection_id, resource_id, kind) do update set
        -- A discover that could only report the ID (#623: Google Play
        -- without the Reporting API) keeps the name an earlier one stored.
        name = case when excluded.name = excluded.resource_id
          then connection_resources.name else excluded.name end,
        discovered_at = ${
          input.provisional
            ? sql`connection_resources.discovered_at`
            : sql`excluded.discovered_at`
        }${
          // A resource the listing names no domains of (a provisional
          // listing, a connector without them) keeps those an earlier
          // discovery stored (#987).
          withDomains
            ? sql`, domains = coalesce(excluded.domains, connection_resources.domains)`
            : sql``
        }`);
  }
}

/**
 * When the connection's resource names were last discovered, if ever.
 * Provisional names alone answer the epoch: known, but due for discovery.
 */
export async function connectionResourcesDiscoveredAt(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<Date | null> {
  const rows = await tx.execute(sql`
    select max(discovered_at) as discovered_at
    from connection_resources
    where workspace_id = ${workspaceId} and connection_id = ${connectionId}`);
  const value = rows[0]?.discovered_at as string | Date | null | undefined;
  return value ? new Date(value) : null;
}

export interface MetricResource {
  /** The `resource` dimension value. */
  id: string;
  /** From discover; null when the connector has not named it (yet). */
  name: string | null;
}

/**
 * The resources a tile of this metric can show: those with observations of
 * the metric, and the named resources of the connection (only the selected
 * ones, when the connection syncs a selection). Named first, by name.
 */
export async function listMetricResources(
  tx: Transaction,
  query: { workspaceId: string; connectionId: string; metricKey: string },
): Promise<MetricResource[]> {
  const rows = await tx.execute(sql`
    with connection as (
      select c.id, c.connector_id, c.config
      from connections c
      where c.workspace_id = ${query.workspaceId}
        and c.id = ${query.connectionId}
    ),
    seen as (
      select distinct o.dimensions ->> ${RESOURCE_DIMENSION} as id
      from observations o
      join connection c on c.id = o.connection_id
      join metric_definitions m
        on m.id = o.metric_definition_id and m.connector_id = c.connector_id
      where o.workspace_id = ${query.workspaceId}
        and o.connection_id = ${query.connectionId}
        and m.key = ${query.metricKey}
        and o.dimensions ? ${RESOURCE_DIMENSION}
    ),
    named as (
      select r.resource_id as id
      from connection_resources r
      join connection c on c.id = r.connection_id
      where r.workspace_id = ${query.workspaceId}
        and r.connection_id = ${query.connectionId}
        and ${labelsResourceDimension(sql`c.connector_id`)}
        and ${resourceIsSelected(
          sql`c.config`,
          sql`c.connector_id`,
          sql`r.resource_id`,
        )}
    )
    select ids.id, r.name
    from (select id from seen union select id from named) ids
    cross join connection c
    left join connection_resources r
      on r.workspace_id = ${query.workspaceId}
      and r.connection_id = ${query.connectionId}
      and r.resource_id = ids.id
      and ${labelsResourceDimension(sql`c.connector_id`)}
    order by r.name nulls last, ids.id
    limit ${MAX_RESOURCES}`);
  return rows.map((row) => ({
    id: row.id as string,
    name: (row.name as string | null) ?? null,
  }));
}

/**
 * Whether the connection knows this resource: it has observations of it,
 * discover named it, or the connection syncs a selection that includes it.
 */
export async function connectionHasResource(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  resourceId: string,
): Promise<boolean> {
  const rows = await tx.execute(sql`
    select exists (
      select 1 from connection_resources r
      join connections c
        on c.workspace_id = ${workspaceId} and c.id = r.connection_id
      where r.workspace_id = ${workspaceId}
        and r.connection_id = ${connectionId}
        and r.resource_id = ${resourceId}
        and ${labelsResourceDimension(sql`c.connector_id`)}
    ) or exists (
      select 1 from connections
      where workspace_id = ${workspaceId}
        and id = ${connectionId}
        and jsonb_typeof(config -> 'resourceSelection') = 'array'
        and config -> 'resourceSelection' ? ${resourceId}
    ) or exists (
      select 1 from observations
      where workspace_id = ${workspaceId}
        and connection_id = ${connectionId}
        and dimensions @> ${JSON.stringify({ [RESOURCE_DIMENSION]: resourceId })}::jsonb
    ) as known`);
  return rows[0]?.known === true;
}

/**
 * Names of the given resources, keyed by `resourceNameKey`. Resources
 * without a discovered name are missing from the map.
 */
export async function findResourceNames(
  tx: Transaction,
  workspaceId: string,
  resources: readonly { connectionId: string; resourceId: string }[],
): Promise<Map<string, string>> {
  if (resources.length === 0) {
    return new Map();
  }
  const connectionIds = [...new Set(resources.map((r) => r.connectionId))];
  const resourceIds = [...new Set(resources.map((r) => r.resourceId))];
  // Each list is one parameter (#854): a stored selection has no length
  // limit, and a parameter per ID would meet the protocol's 65,535.
  const rows = await tx.execute(sql`
    select r.connection_id, r.resource_id, r.name
    from connection_resources r
    join connections c
      on c.workspace_id = ${workspaceId} and c.id = r.connection_id
    where r.workspace_id = ${workspaceId}
      and r.connection_id in (
        select value::uuid
        from jsonb_array_elements_text(${JSON.stringify(connectionIds)}::jsonb)
      )
      and r.resource_id in (
        select value
        from jsonb_array_elements_text(${JSON.stringify(resourceIds)}::jsonb)
      )
      and ${labelsResourceDimension(sql`c.connector_id`)}`);
  return new Map(
    rows.map((row) => [
      resourceNameKey(row.connection_id as string, row.resource_id as string),
      row.name as string,
    ]),
  );
}

/**
 * Names of values of a dimension other than `resource` that discover
 * reported as resources of that kind (#374: an Apple Ads campaign's name
 * for the `campaign` dimension, #394: an ad group's for `ad_group`), by
 * value. Only rows of that kind count, so an app or a campaign with the
 * same ID never names an ad group. Values without a name are missing from
 * the map.
 */
export async function findDimensionValueNames(
  tx: Transaction,
  query: {
    workspaceId: string;
    connectionId: string;
    dimension: string;
    values: readonly string[];
  },
): Promise<Map<string, string>> {
  if (query.values.length === 0 || query.dimension === RESOURCE_DIMENSION) {
    return new Map();
  }
  const rows = await tx
    .select({
      resourceId: schema.connectionResources.resourceId,
      name: schema.connectionResources.name,
    })
    .from(schema.connectionResources)
    .where(
      and(
        eq(schema.connectionResources.workspaceId, query.workspaceId),
        eq(schema.connectionResources.connectionId, query.connectionId),
        eq(schema.connectionResources.kind, query.dimension),
        inArray(schema.connectionResources.resourceId, [
          ...new Set(query.values),
        ]),
      ),
    );
  return new Map(rows.map((row) => [row.resourceId, row.name]));
}

/**
 * What the connection's connector calls its resources (its manifest's
 * `resourceNoun`, SDK 0.2.4), in `locale` when the connector translates it
 * (SDK 0.2.6, #257), or null when it does not say (#208).
 */
export async function findConnectionResourceNoun(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  locale: string = DEFAULT_LOCALE,
): Promise<{ singular: string; plural: string } | null> {
  const rows = await tx.execute(sql`
    select k.manifest -> 'resourceNoun' as resource_noun,
           k.manifest -> 'translations' as translations
    from connections c
    join connectors k on k.id = c.connector_id
    where c.workspace_id = ${workspaceId} and c.id = ${connectionId}`);
  const row = rows[0];
  if (!row) {
    return null;
  }
  const stored = row.resource_noun as {
    singular?: unknown;
    plural?: unknown;
  } | null;
  const english =
    stored &&
    typeof stored.singular === "string" &&
    stored.singular !== "" &&
    typeof stored.plural === "string" &&
    stored.plural !== ""
      ? { singular: stored.singular, plural: stored.plural }
      : undefined;
  return localizedResourceNoun(
    {
      resourceNoun: english,
      translations: (row.translations ?? null) as ConnectorTranslations | null,
    },
    locale,
  );
}

/** The key of a resource in `findResourceNames`' result. */
export function resourceNameKey(
  connectionId: string,
  resourceId: string,
): string {
  return `${connectionId}|${resourceId}`;
}

/** Territories hinted per resource at most. */
const MAX_TERRITORY_HINTS = 3;

/**
 * The territories (ISO 3166-1 alpha-2) each resource has the largest
 * values for over the last 90 days, in any metric with a "territory"
 * dimension, largest first (#226: where a store lookup tries next). Groups
 * such as "Others" are left out.
 */
export async function resourceTopTerritories(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  resourceIds: readonly string[],
  now: Date,
): Promise<Map<string, string[]>> {
  if (resourceIds.length === 0) {
    return new Map();
  }
  const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const rows = await tx.execute(sql`
    select resource, territory from (
      select resource, territory,
             row_number() over (
               partition by resource order by total desc, territory
             ) as rank
      from (
        select o.dimensions ->> ${RESOURCE_DIMENSION} as resource,
               o.dimensions ->> 'territory' as territory,
               sum(o.value) as total
        from observations o
        where o.workspace_id = ${workspaceId}
          and o.connection_id = ${connectionId}
          and o.source_timestamp >= ${since.toISOString()}
          and o.dimensions ->> ${RESOURCE_DIMENSION} in (${sql.join(
            resourceIds.map((id) => sql`${id}`),
            sql`, `,
          )})
          and o.dimensions ->> 'territory' ~ '^[A-Z]{2}$'
        group by 1, 2
      ) totals
    ) ranked
    where rank <= ${MAX_TERRITORY_HINTS}
    order by resource, rank`);
  const result = new Map<string, string[]>();
  for (const row of rows) {
    const resource = row.resource as string;
    result.set(resource, [
      ...(result.get(resource) ?? []),
      row.territory as string,
    ]);
  }
  return result;
}

export interface NamedResource {
  connectionId: string;
  resourceId: string;
  name: string;
  kind: string;
}

/**
 * The discovered resources of the given connections (only the selected
 * ones, when a connection syncs a selection), by connection and name.
 */
export async function listNamedResources(
  tx: Transaction,
  workspaceId: string,
  connectionIds: readonly string[],
): Promise<NamedResource[]> {
  if (connectionIds.length === 0) {
    return [];
  }
  const rows = await tx.execute(sql`
    select r.connection_id, r.resource_id, r.name, r.kind
    from connection_resources r
    join connections c
      on c.workspace_id = ${workspaceId} and c.id = r.connection_id
    where r.workspace_id = ${workspaceId}
      and r.connection_id in (${sql.join(
        connectionIds.map((id) => sql`${id}`),
        sql`, `,
      )})
      and ${labelsResourceDimension(sql`c.connector_id`)}
      and ${resourceIsSelected(
        sql`c.config`,
        sql`c.connector_id`,
        sql`r.resource_id`,
      )}
    order by r.connection_id, r.name, r.resource_id
    limit ${MAX_RESOURCES}`);
  return rows.map((row) => ({
    connectionId: row.connection_id as string,
    resourceId: row.resource_id as string,
    name: row.name as string,
    kind: row.kind as string,
  }));
}
