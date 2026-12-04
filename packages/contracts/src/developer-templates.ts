import { z } from "zod";

/**
 * The connectors the Developer Portfolio template (#876) reads: operations
 * (Railway, Vercel, Hetzner Cloud, HTTP checks), product analytics
 * (PostHog, Vercel Web Analytics, Search Console) and the stores (App
 * Store, Google Play). Any subset installs; a source not chosen leaves its
 * widgets out.
 */
export const DEVELOPER_TEMPLATE_CONNECTORS = [
  "railway",
  "vercel",
  "hetzner-cloud",
  "http-check",
  "posthog",
  "google-search-console",
  "app-store-connect",
  "google-play",
] as const;
export type DeveloperTemplateConnector =
  (typeof DEVELOPER_TEMPLATE_CONNECTORS)[number];

/** The most connections one install reads (one append per family). */
export const DEVELOPER_TEMPLATE_CONNECTIONS_MAX = 80;

/** A resource of a chosen connection linked to a workspace project. */
const link = z.strictObject({
  connectionId: z.uuid(),
  resourceId: z.string().trim().min(1).max(1024),
  projectId: z.uuid(),
});

/**
 * Installing the Developer Portfolio: its name, the connections it reads
 * and, optionally, links of their resources to workspace projects. Without
 * a link, a resource belongs to its connection's project (when the
 * connection has one); a link wins over that.
 */
export const developerTemplateRequestSchema = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  connections: z.array(z.uuid()).min(1).max(DEVELOPER_TEMPLATE_CONNECTIONS_MAX),
  links: z.array(link).max(1000).default([]),
  /** The project the dashboard, preparations and models start in. */
  projectId: z.uuid().nullable().optional(),
});
export type DeveloperTemplateRequest = z.infer<
  typeof developerTemplateRequestSchema
>;

export const developerTemplateResultSchema = z.object({
  dashboardId: z.uuid(),
  /** The install's resource → project links table (a manual dataset). */
  linksDatasetId: z.uuid(),
  /** The install's projects table (project id → name). */
  projectsDatasetId: z.uuid(),
  /** Model id per family the install reads (`state`, `deploys`, …). */
  models: z.record(z.string(), z.uuid()),
  preparationIds: z.array(z.uuid()),
  /**
   * Projects without a slide of their own: a dashboard has at most 12
   * slides and 48 data widgets, so past them a project shows in the
   * overview only. Missing when every linked project has its slide.
   */
  omittedProjects: z.array(z.string()).optional(),
});
export type DeveloperTemplateResult = z.infer<
  typeof developerTemplateResultSchema
>;

/**
 * What an install can read: the workspace's set-up connections of the
 * template's connectors with their resources and assigned project, and the
 * workspace's projects (not archived).
 */
export const developerTemplateOptionsSchema = z.object({
  connections: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      connectorId: z.enum(DEVELOPER_TEMPLATE_CONNECTORS),
      setupPending: z.boolean(),
      projectId: z.uuid().nullable(),
      resources: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  ),
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type DeveloperTemplateOptions = z.infer<
  typeof developerTemplateOptionsSchema
>;

/**
 * A Developer Portfolio install's products (#879): the workspace projects
 * its sources' resources are linked to. Every selected resource of the
 * install's connections, with the project it belongs to now: the install's
 * links table where it has a row (an empty project unlinks), else its
 * connection's project (the workspace default, owner decision C of #876).
 * `domains` are the web domains discovery reported for it (#987), which
 * suggest links before names do. `tables` are the snapshots of the
 * projects and links tables the answer was read from: a change is made on
 * them (developerProductsRequestSchema).
 */
export const developerProductsSchema = z.object({
  requestId: z.uuid(),
  name: z.string(),
  sources: z.array(
    z.object({
      connectionId: z.uuid(),
      name: z.string(),
      connectorId: z.enum(DEVELOPER_TEMPLATE_CONNECTORS),
      resources: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          domains: z.array(z.string()),
          /** The workspace project it belongs to now; null: none. */
          projectId: z.uuid().nullable(),
          /** Why: a row of the links table, or its connection's project. */
          via: z.enum(["link", "default"]).nullable(),
        }),
      ),
    }),
  ),
  /**
   * The workspace's projects (not archived), by name, and an archived one
   * that still has a slide here.
   */
  projects: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      /** Archived (or gone) but still with a slide: it can only be unlinked. */
      archived: z.boolean(),
    }),
  ),
  /**
   * Each listed project's slide key in the dashboard (the update plan's
   * `slide:<key>` refs), for deciding the removals the change asked for.
   */
  slides: z.record(z.string(), z.string()),
  /**
   * Per project with a slide: a fingerprint of its members (the resource
   * keys it links), which a whole-project unlink sends back (#879).
   */
  memberships: z.record(z.string(), z.string()),
  tables: z.object({
    projects: z.uuid().nullable(),
    links: z.uuid().nullable(),
  }),
});
export type DeveloperProducts = z.infer<typeof developerProductsSchema>;

const productResource = {
  connectionId: z.uuid(),
  resourceId: z.string().trim().min(1).max(1024),
};

/**
 * Adding, changing, renaming or unlinking a product of a Developer
 * Portfolio install (#879), as a change of its projects and links tables
 * made on the snapshots the owner reviewed (`tables`, from
 * DeveloperProducts). Only the rows it concerns are written, merged by
 * resource key with their other columns kept; every other row stays.
 *
 * - `create`: a workspace project made first, with the client's id, so a
 *   retry makes it once (409 project_id_taken when the id is another's).
 * - `rename`: the workspace project's new name, and its projects-table
 *   row's where the table has one (a row is never added).
 * - `link`: resources moved to a project, each with the project it was in
 *   as the owner saw it (`from`, null: none).
 * - `unlink`: resources taken out of the project they were in as the
 *   owner saw it (one in another project now answers 409). A resource its
 *   connection's project would link again keeps a row with an empty
 *   project (it is never proposed again); no Products row is deleted.
 * - A rename leaves a projects-table row that still says its seeded name
 *   (it follows the workspace name, #913).
 * - A project made or renamed is checked against `tables` like a table
 *   write.
 *
 * A table changed since its snapshot, or a resource no longer where the
 * owner saw it, answers 409 developer_links_stale, unless the tables
 * already hold the change (a repeated request answers as the first did).
 * Each resource at most once (400 developer_link_invalid), one of the
 * install's selected resources (400 developer_resource_unknown), of a
 * project of the workspace (404 project_not_found).
 */
export const developerProductsRequestSchema = z.strictObject({
  tables: z.strictObject({
    projects: z.uuid().nullable(),
    links: z.uuid().nullable(),
  }),
  create: z
    .strictObject({
      projectId: z.uuid(),
      name: z.string().trim().min(1).max(100),
    })
    .optional(),
  rename: z
    .strictObject({
      projectId: z.uuid(),
      name: z.string().trim().min(1).max(100),
      /** The name the owner saw; another one since answers 409. */
      from: z.string().max(100),
    })
    .optional(),
  link: z
    .array(
      z.strictObject({
        ...productResource,
        projectId: z.uuid(),
        from: z.uuid().nullable(),
      }),
    )
    .max(100)
    .default([]),
  unlink: z
    .array(z.strictObject({ ...productResource, projectId: z.uuid() }))
    .max(1000)
    .default([]),
  /**
   * A whole project unlinked (#879): every resource of the install's that
   * is in it, exactly the members the owner saw (`members`, their
   * fingerprint); other members answer 409 developer_links_stale. Not
   * bounded by a request's list.
   */
  unlinkProject: z
    .strictObject({
      projectId: z.uuid(),
      /** DeveloperProducts.memberships of the project, as the owner saw it. */
      members: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .optional(),
});
export type DeveloperProductsRequest = z.infer<
  typeof developerProductsRequestSchema
>;
