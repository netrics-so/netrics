import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  developerTemplateResultSchema,
  type DeveloperProducts,
  type DeveloperProductsRequest,
} from "@netrics/contracts";
import {
  insertAuditEvent,
  lockWorkspaceIngestion,
  notDraftConnection,
  resolveDataPolicy,
  schema,
  withWorkspace,
  type Database,
  type Transaction,
} from "@netrics/database";
import {
  DEFAULT_DATA_POLICY,
  exceedsDataPolicy,
  type DataPolicy,
  type Locale,
} from "@netrics/domain";

import { z } from "zod";

import { createDataService, DataServiceError } from "../data/service.js";
import { projectSlideKey } from "./developer-portfolio.js";
import {
  developerDefaults,
  developerProjectMembers,
  projectProduct,
  RESOURCE_KIND,
  SELECTED,
} from "./developer-template-service.js";
import {
  developerTemplateInputsSchema,
  DEVELOPER_TEMPLATE_ID,
  type DeveloperTemplateInputs,
} from "./developer-template.js";
import { readManualTable } from "./store-template-products.js";

/**
 * A Developer Portfolio install's products (#879): which workspace project
 * each resource of its sources belongs to, read and changed as the
 * install's projects and links tables (the reference tables Data &
 * measures edits). A change follows the App Portfolio's links (#783,
 * store-template-products.ts): a delta made on the snapshots the owner
 * reviewed, under the install's lock and the workspace ingestion lock,
 * merging only the rows it concerns by resource key. The slides follow
 * through the template update the changed links offer.
 */

type Actor = { workspaceId: string; callerId: string; locale: Locale };
type TableRow = Record<string, unknown>;

function reject(code: string, status: 400 | 404 | 409 | 413 = 400): never {
  throw new DataServiceError(code, status);
}

const PRODUCT_PREFIX = "product:";
const text = (value: unknown) => (typeof value === "string" ? value : null);
const resourceKey = (resource: { connectionId: string; resourceId: string }) =>
  `${resource.connectionId}:${resource.resourceId}`;

/** The workspace project a product id names; null for any other value. */
function projectOf(product: string | null | undefined): string | null {
  // The same check the contract's ids pass (z.uuid()): a row naming
  // anything else is no project here.
  if (!product?.startsWith(PRODUCT_PREFIX)) return null;
  const id = product.slice(PRODUCT_PREFIX.length);
  return PROJECT_ID.safeParse(id).success ? id : null;
}
const PROJECT_ID = z.uuid();

/** Each resource key's first links-table row, as the preparations join. */
function firstRows(rows: readonly TableRow[]): Map<string, TableRow> {
  const first = new Map<string, TableRow>();
  for (const row of rows) {
    const key = text(row.app_key);
    if (key && !first.has(key)) first.set(key, row);
  }
  return first;
}

/**
 * A resource's product now, as the preparations resolve it: its first
 * links-table row's (an empty one unlinks), else its default link.
 */
export function effectiveProduct(
  key: string,
  first: ReadonlyMap<string, TableRow>,
  defaults: Readonly<Record<string, string>>,
): { product: string | null; via: "link" | "default" | null } {
  const row = first.get(key);
  if (row) return { product: text(row.product_id), via: "link" };
  const product = defaults[key];
  return product ? { product, via: "default" } : { product: null, via: null };
}

/**
 * A product change applied to the rows of a Developer Portfolio's projects
 * and links tables (#879), pure. Only the rows it concerns change: the
 * links rows of the resources it links or unlinks (merged into the key's
 * first row, other columns kept, later rows of the key dropped) and the
 * projects row of the project it renames (merged likewise; never added,
 * never deleted). `changed` is false when the tables already hold the
 * change (a repeated request); `conflict` when a resource is no longer in
 * the project the owner saw it in. A table it leaves alone is answered as
 * the same array.
 */
export function applyDeveloperLinks(
  projectRows: readonly TableRow[],
  linkRows: readonly TableRow[],
  /** The workspace's default links (developerDefaults().links). */
  defaults: Readonly<Record<string, string>>,
  input: Pick<DeveloperProductsRequest, "link" | "unlink" | "rename">,
  /**
   * The workspace's projects (not archived): a resource linked to another
   * one is in none, as the owner sees it (readDeveloperProducts).
   */
  known?: ReadonlySet<string>,
  /**
   * The names the install seeded its projects table with (version 2,
   * #913): a row still saying its seeded name is no override, and a rename
   * leaves it so (the workspace name it follows is renamed), keeping later
   * workspace renames reaching the slide.
   */
  seeded?: Readonly<Record<string, string>>,
): {
  changed: boolean;
  conflict: boolean;
  projects: readonly TableRow[];
  links: readonly TableRow[];
} {
  const first = firstRows(linkRows);
  const projectNow = (key: string) => {
    const project = projectOf(effectiveProduct(key, first, defaults).product);
    return project && (!known || known.has(project)) ? project : null;
  };
  const renameProduct = input.rename
    ? projectProduct(input.rename.projectId)
    : null;
  const found = renameProduct
    ? projectRows.find((row) => text(row.product_id) === renameProduct)
    : undefined;
  // Only an override is renamed in the table.
  const renameRow =
    found && !(seeded && seeded[renameProduct!] === text(found.product_name))
      ? found
      : undefined;
  const linkDone = (link: DeveloperProductsRequest["link"][number]) =>
    projectNow(resourceKey(link)) === link.projectId;
  // Done only once in no project: one in another project now was moved
  // by someone else, which the owner has not seen (409).
  const unlinkDone = (unlink: DeveloperProductsRequest["unlink"][number]) =>
    projectNow(resourceKey(unlink)) === null;
  const renameDone =
    !renameRow || text(renameRow.product_name) === input.rename!.name;
  if (
    input.link.every(linkDone) &&
    input.unlink.every(unlinkDone) &&
    renameDone
  )
    return {
      changed: false,
      conflict: false,
      projects: projectRows,
      links: linkRows,
    };
  const conflict =
    input.link.some(
      (link) => !linkDone(link) && projectNow(resourceKey(link)) !== link.from,
    ) ||
    // Unlinking from a project it is no longer in: someone moved it.
    input.unlink.some((unlink) => {
      const now = projectNow(resourceKey(unlink));
      return now !== null && now !== unlink.projectId;
    });
  const written = new Map<string, TableRow>();
  for (const link of input.link)
    if (!linkDone(link)) {
      const key = resourceKey(link);
      written.set(key, {
        ...first.get(key),
        app_key: key,
        product_id: projectProduct(link.projectId),
      });
    }
  const dropped = new Set<string>();
  for (const unlink of input.unlink)
    if (!unlinkDone(unlink)) {
      const key = resourceKey(unlink);
      // Its connection's project would link it again: an empty project
      // keeps it out for good, as Data & measures' own unlink does.
      if (defaults[key])
        written.set(key, { ...first.get(key), app_key: key, product_id: "" });
      else dropped.add(key);
    }
  let links: readonly TableRow[] = linkRows;
  if (written.size || dropped.size) {
    const kept = linkRows.filter((row) => {
      const key = text(row.app_key);
      return key === null || (!written.has(key) && !dropped.has(key));
    });
    links = [...kept, ...written.values()];
  }
  let projects: readonly TableRow[] = projectRows;
  if (!renameDone && renameRow)
    projects = projectRows.map((row) =>
      row === renameRow ? { ...row, product_name: input.rename!.name } : row,
    );
  return { changed: true, conflict, projects, links };
}

/** The install's stored row: its inputs and result. */
async function developerInstall(
  tx: Transaction,
  workspaceId: string,
  requestId: string,
) {
  const [install] = await tx
    .select({
      result: schema.dataTemplateInstalls.result,
      inputs: schema.dataTemplateInstalls.inputs,
    })
    .from(schema.dataTemplateInstalls)
    .where(
      and(
        eq(schema.dataTemplateInstalls.workspaceId, workspaceId),
        eq(schema.dataTemplateInstalls.requestId, requestId),
        eq(schema.dataTemplateInstalls.templateId, DEVELOPER_TEMPLATE_ID),
      ),
    );
  if (!install) reject("developer_template_not_found", 404);
  if (!install.inputs) reject("store_template_baseline_unavailable", 409);
  return {
    result: developerTemplateResultSchema.parse(install.result),
    inputs: developerTemplateInputsSchema.parse(
      install.inputs,
    ) as DeveloperTemplateInputs,
  };
}

/**
 * The selected resources of the install's connections that still exist,
 * with their domains (#987), bounded by the workspace's row limit.
 */
async function installResources(
  tx: Transaction,
  workspaceId: string,
  connectionIds: readonly string[],
  policy: DataPolicy,
) {
  if (!connectionIds.length) return [];
  const rows = await tx.execute<{
    connection_id: string;
    resource_id: string;
    name: string;
    domains: string[] | null;
  }>(sql`select distinct on (r.connection_id, r.resource_id)
      r.connection_id, r.resource_id, r.name, r.domains
    from connection_resources r
    join connections c
      on c.workspace_id = r.workspace_id and c.id = r.connection_id
    where r.workspace_id = ${workspaceId}
      and r.connection_id in (${sql.join(
        connectionIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      and ${RESOURCE_KIND}
      and ${SELECTED}
    order by r.connection_id, r.resource_id, r.name
    ${policy.queryRows === null ? sql`` : sql`limit ${policy.queryRows + 1}`}`);
  if (exceedsDataPolicy(rows.length, policy.queryRows))
    reject("data_source_row_limit", 413);
  return rows.map((row) => ({
    connectionId: row.connection_id,
    resourceId: row.resource_id,
    name: row.name,
    domains: row.domains ?? [],
  }));
}

/** The workspace's projects that are not archived, by name. */
function workspaceProjects(tx: Transaction, workspaceId: string) {
  return tx
    .select({ id: schema.projects.id, name: schema.projects.name })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.workspaceId, workspaceId),
        isNull(schema.projects.archivedAt),
      ),
    )
    .orderBy(asc(schema.projects.name), asc(schema.projects.id));
}

/** The fingerprint of a project's members (sorted resource keys). */
export function membersFingerprint(keys: readonly string[]): string {
  return createHash("sha256")
    .update([...keys].sort().join("\n"))
    .digest("hex");
}

/**
 * The project members (developerProjectMembers) by workspace project id:
 * the slides' own rule, so the page, a project's unlink and the slides
 * agree. Product ids that name no workspace project are left out.
 */
function membersByProject(
  ...args: Parameters<typeof developerProjectMembers>
): Map<string, { name: string; keys: string[] }> {
  const byProject = new Map<string, { name: string; keys: string[] }>();
  for (const [productId, member] of developerProjectMembers(...args)) {
    const projectId = projectOf(productId);
    if (projectId) byProject.set(projectId, member);
  }
  return byProject;
}

/** The install's products as the owner reviews them (DeveloperProducts). */
export async function readDeveloperProducts(
  tx: Transaction,
  workspaceId: string,
  requestId: string,
  now: Date,
  defaults: DataPolicy = DEFAULT_DATA_POLICY,
): Promise<DeveloperProducts> {
  const { result, inputs } = await developerInstall(tx, workspaceId, requestId);
  const policy = (await resolveDataPolicy(tx, workspaceId, defaults)).policy;
  const [projectsTable, linksTable] = await Promise.all(
    [result.projectsDatasetId, result.linksDatasetId].map((datasetId) =>
      readManualTable(tx, workspaceId, datasetId, now, policy, true),
    ),
  );
  const connections = inputs.connections.length
    ? await tx
        .select({
          id: schema.connections.id,
          name: schema.connections.name,
        })
        .from(schema.connections)
        .where(
          and(
            eq(schema.connections.workspaceId, workspaceId),
            notDraftConnection(),
            inArray(
              schema.connections.id,
              inputs.connections.map((source) => source.id),
            ),
          ),
        )
    : [];
  const live = new Map(connections.map((row) => [row.id, row.name]));
  const sources = inputs.connections.filter((source) => live.has(source.id));
  const workspaceDefaults = await developerDefaults(
    tx,
    workspaceId,
    sources,
    policy,
    linksTable!.rows,
  );
  const resources = await installResources(
    tx,
    workspaceId,
    sources.map((source) => source.id),
    policy,
  );
  const first = firstRows(linksTable!.rows);
  const members = membersByProject(
    { projects: projectsTable!.rows, links: linksTable!.rows },
    sources,
    workspaceDefaults,
    inputs.seededNames,
  );
  const memberOf = new Map<string, string>();
  for (const [projectId, { keys }] of members)
    for (const key of keys) memberOf.set(key, projectId);
  const workspace = await workspaceProjects(tx, workspaceId);
  const known = new Set(workspace.map((project) => project.id));
  // A slide's member no discovery lists (a links-table row of a resource
  // not selected, or not named yet) is listed by its id, so every slide
  // has its product here to change or unlink.
  const discovered = new Set(resources.map(resourceKey));
  const listed = [
    ...resources,
    ...[...memberOf.keys()]
      .filter((key) => !discovered.has(key))
      .map((key) => {
        const cut = key.indexOf(":");
        return {
          connectionId: key.slice(0, cut),
          resourceId: key.slice(cut + 1),
          name: key.slice(cut + 1),
          domains: [] as string[],
        };
      }),
  ];
  return {
    requestId,
    name: inputs.name,
    sources: sources
      .map((source) => ({
        connectionId: source.id,
        name: live.get(source.id)!,
        connectorId: source.connectorId,
        resources: listed
          .filter((resource) => resource.connectionId === source.id)
          .map((resource) => {
            const key = resourceKey(resource);
            const projectId = memberOf.get(key) ?? null;
            return {
              id: resource.resourceId,
              name: resource.name,
              domains: resource.domains,
              projectId,
              via: projectId
                ? effectiveProduct(key, first, workspaceDefaults.links).via
                : null,
            };
          })
          .sort(
            (a, b) =>
              a.name.localeCompare(b.name, "en") ||
              (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
          ),
      }))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "en") ||
          (a.connectionId < b.connectionId ? -1 : 1),
      ),
    // An archived project that still has a slide is listed too, to be
    // unlinked (it cannot be changed or renamed).
    projects: [
      ...workspace.map((project) => ({ ...project, archived: false })),
      ...[...members]
        .filter(([projectId]) => !known.has(projectId))
        .map(([id, { name }]) => ({ id, name, archived: true })),
    ],
    // Each project's slide key in the dashboard, so the client never has
    // to hash (a plain-HTTP origin has no crypto.subtle).
    slides: Object.fromEntries(
      [...workspace.map((project) => project.id), ...members.keys()].map(
        (projectId) => [projectId, projectSlideKey(projectProduct(projectId))],
      ),
    ),
    memberships: Object.fromEntries(
      [...members].map(([projectId, { keys }]) => [
        projectId,
        membersFingerprint(keys),
      ]),
    ),
    tables: {
      projects: projectsTable!.generationId,
      links: linksTable!.generationId,
    },
  };
}

export function createDeveloperProductService(deps: {
  db: Database;
  now?: () => Date;
  /** The deployment's data policy (NETRICS_DATA_POLICY). */
  policy?: DataPolicy;
}) {
  const now = deps.now ?? (() => new Date()),
    policy = deps.policy ?? DEFAULT_DATA_POLICY;
  return {
    read(actor: Actor, requestId: string): Promise<DeveloperProducts> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        (tx) =>
          readDeveloperProducts(
            tx,
            actor.workspaceId,
            requestId,
            now(),
            policy,
          ),
      );
    },
    /**
     * Adds, changes, renames or unlinks a product (#879): see
     * developerProductsRequestSchema. One transaction: the project made,
     * the project renamed and the tables written commit together, or none.
     */
    change(
      actor: Actor,
      requestId: string,
      input: DeveloperProductsRequest,
    ): Promise<DeveloperProducts> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const at = now();
          // The install's lock (an update's apply and the App Portfolio's
          // links take it too), then the ingestion lock every manual-table
          // write takes, before anything is read.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${actor.workspaceId + ":" + requestId}))`,
          );
          await lockWorkspaceIngestion(tx, actor.workspaceId);
          const { result, inputs } = await developerInstall(
            tx,
            actor.workspaceId,
            requestId,
          );
          // Each resource once in the change.
          const keys = new Set<string>();
          for (const entry of [...input.link, ...input.unlink]) {
            const key = resourceKey(entry);
            if (keys.has(key)) reject("developer_link_invalid");
            keys.add(key);
          }
          // What this change does to the workspace itself (a project made
          // or renamed): checked against the snapshots like a table write.
          let workspaceChanged = false;
          // The project made first, with the client's id: a retry finds it.
          if (input.create) {
            const inserted = await tx
              .insert(schema.projects)
              .values({
                id: input.create.projectId,
                workspaceId: actor.workspaceId,
                name: input.create.name,
              })
              .onConflictDoNothing({ target: schema.projects.id })
              .returning({ id: schema.projects.id });
            workspaceChanged ||= inserted.length > 0;
            if (inserted.length)
              await insertAuditEvent(tx, {
                workspaceId: actor.workspaceId,
                actorUserId: actor.callerId,
                action: "project.created",
                target: input.create.projectId,
                metadata: { name: input.create.name },
              });
            else {
              const [own] = await tx
                .select({ id: schema.projects.id })
                .from(schema.projects)
                .where(
                  and(
                    eq(schema.projects.workspaceId, actor.workspaceId),
                    eq(schema.projects.id, input.create.projectId),
                  ),
                );
              // Another workspace's id (RLS hides its row).
              if (!own) reject("project_id_taken", 409);
            }
          }
          const projects = new Map(
            (await workspaceProjects(tx, actor.workspaceId)).map((project) => [
              project.id,
              project.name,
            ]),
          );
          for (const projectId of [
            ...input.link.map((link) => link.projectId),
            ...(input.rename ? [input.rename.projectId] : []),
          ])
            if (!projects.has(projectId)) reject("project_not_found", 404);
          if (
            input.rename &&
            projects.get(input.rename.projectId) !== input.rename.name
          ) {
            // Renamed since the owner saw it (another tab, the settings):
            // theirs to see first. A retry finds the name already set.
            if (projects.get(input.rename.projectId) !== input.rename.from)
              reject("developer_links_stale", 409);
            workspaceChanged = true;
            const renamed = await tx
              .update(schema.projects)
              .set({ name: input.rename.name })
              .where(
                and(
                  eq(schema.projects.workspaceId, actor.workspaceId),
                  eq(schema.projects.id, input.rename.projectId),
                  eq(schema.projects.name, input.rename.from),
                ),
              )
              .returning({ id: schema.projects.id });
            if (!renamed.length) reject("developer_links_stale", 409);
            await insertAuditEvent(tx, {
              workspaceId: actor.workspaceId,
              actorUserId: actor.callerId,
              action: "project.renamed",
              target: input.rename.projectId,
              metadata: {
                oldName: projects.get(input.rename.projectId),
                newName: input.rename.name,
              },
            });
          }
          const resolved = (
            await resolveDataPolicy(tx, actor.workspaceId, policy)
          ).policy;
          const live = new Set(
            (inputs.connections.length
              ? await tx
                  .select({ id: schema.connections.id })
                  .from(schema.connections)
                  .where(
                    and(
                      eq(schema.connections.workspaceId, actor.workspaceId),
                      notDraftConnection(),
                      inArray(
                        schema.connections.id,
                        inputs.connections.map((source) => source.id),
                      ),
                    ),
                  )
              : []
            ).map((row) => row.id),
          );
          const sources = inputs.connections.filter((source) =>
            live.has(source.id),
          );
          if (keys.size) {
            const known = new Set(
              (
                await installResources(
                  tx,
                  actor.workspaceId,
                  [
                    ...new Set(
                      [...input.link, ...input.unlink].map(
                        (entry) => entry.connectionId,
                      ),
                    ),
                  ].filter((id) => live.has(id)),
                  resolved,
                )
              ).map(resourceKey),
            );
            for (const key of keys)
              if (!known.has(key)) reject("developer_resource_unknown");
          }
          // Strictly: a snapshot missing rows past retention is refused
          // rather than written back shorter.
          const [projectsTable, linksTable] = await Promise.all([
            readManualTable(
              tx,
              actor.workspaceId,
              result.projectsDatasetId,
              at,
              resolved,
            ),
            readManualTable(
              tx,
              actor.workspaceId,
              result.linksDatasetId,
              at,
              resolved,
            ),
          ]);
          const workspaceDefaults = await developerDefaults(
            tx,
            actor.workspaceId,
            sources,
            resolved,
            linksTable.rows,
          );
          // The slides' own membership rule (developerProjectMembers).
          const members = membersByProject(
            { projects: projectsTable.rows, links: linksTable.rows },
            sources,
            workspaceDefaults,
            inputs.seededNames,
          );
          // The projects as the owner sees them: the workspace's, and an
          // archived one that still has a slide.
          const knownProjects = new Set([
            ...projects.keys(),
            ...members.keys(),
          ]);
          let unlink = input.unlink;
          if (input.unlinkProject) {
            const target = input.unlinkProject.projectId;
            const keysNow = members.get(target)?.keys ?? [];
            // None left: done (a repeated request). Other members: the
            // project changed since the owner saw it.
            if (
              keysNow.length &&
              membersFingerprint(keysNow) !== input.unlinkProject.members
            )
              reject("developer_links_stale", 409);
            unlink = [
              ...unlink,
              ...keysNow
                .filter((key) => !keys.has(key))
                .map((key) => {
                  const cut = key.indexOf(":");
                  return {
                    connectionId: key.slice(0, cut),
                    resourceId: key.slice(cut + 1),
                    projectId: target,
                  };
                }),
            ];
          }
          const change = applyDeveloperLinks(
            projectsTable.rows,
            linksTable.rows,
            workspaceDefaults.links,
            { ...input, unlink },
            knownProjects,
            inputs.seededNames,
          );
          if (change.changed || workspaceChanged) {
            if (
              input.tables.projects !== projectsTable.generationId ||
              input.tables.links !== linksTable.generationId ||
              change.conflict
            )
              reject("developer_links_stale", 409);
          }
          if (change.changed) {
            const data = createDataService(tx, now, policy, undefined, {
              batch: true,
            });
            for (const [datasetId, table, rows] of [
              [result.projectsDatasetId, projectsTable, change.projects],
              [result.linksDatasetId, linksTable, change.links],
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
            await insertAuditEvent(tx, {
              workspaceId: actor.workspaceId,
              actorUserId: actor.callerId,
              action: "data.developer_products_changed",
              target: requestId,
              metadata: {
                linked: input.link.length,
                unlinked: unlink.length,
                ...(input.create ? { created: input.create.projectId } : {}),
                ...(input.rename ? { renamed: input.rename.projectId } : {}),
              },
            });
          }
          return readDeveloperProducts(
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
