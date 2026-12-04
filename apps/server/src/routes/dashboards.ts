import {
  withWorkspace,
  findDashboard,
  rethrowWorkspaceGone,
} from "@netrics/database";
import { DEFAULT_DATA_POLICY, type DataPolicy } from "@netrics/domain";
import {
  dashboardDimensionValuesInputSchema,
  dashboardDimensionValuesResponseSchema,
  dashboardTableValuesInputSchema,
  dashboardDataQuerySchema,
  dashboardDataResponseSchema,
  dashboardMeasurePreviewSchema,
  dashboardProductAppsRequestSchema,
  dashboardProductAppsResponseSchema,
  compareMeasureQuerySchema,
  compareMeasureReadingsResponseSchema,
  publishedModelCatalogSchema,
  dashboardListQuerySchema,
  projectFilterQuerySchema,
} from "@netrics/contracts";
import {
  loadCompareSources,
  readCompareMeasure,
} from "../dashboards/compare-measure.js";
import {
  createFreshnessReader,
  type FreshnessManifests,
} from "../dashboards/freshness.js";
import {
  dashboardDimensionValues,
  dashboardTableValues,
  dashboardFilterTable,
  queryDashboardData,
  dashboardProductApps,
  queryDashboardMeasure,
  publishedModels,
  safeDataError,
} from "../dashboards/data.js";
import { queryDashboardItems } from "../dashboards/items.js";
import { queryDashboardState } from "../dashboards/state.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  createDashboardRequestSchema,
  dashboardListResponseSchema,
  dashboardResponseSchema,
  duplicateDashboardRequestSchema,
  replaceDashboardRequestSchema,
} from "@netrics/contracts";
import type { Database } from "@netrics/database";
import {
  can,
  isTableBinding,
  type DataExpression,
  type TableBindingRef,
  type WorkspaceAction,
} from "@netrics/domain";
import { DataServiceError } from "../data/service.js";

import type { AuthService } from "../auth/index.js";
import {
  createDashboardService,
  presentProductApps,
  type Result,
} from "../dashboards/service.js";
import {
  parseBody,
  resolveAccess,
  sendError,
  type WorkspaceAccess,
} from "./access.js";
import { routeSchema } from "./openapi.js";
import { createRequireSession } from "./session.js";

// HTTP layer for dashboards (#49); the work happens in ../dashboards.

export interface DashboardRouteDeps {
  authService: AuthService;
  db: Database;
  policy?: DataPolicy;
  now?: () => Date;
  /** The connector registry: measure widgets' freshness (ADR 0025). */
  registry?: FreshnessManifests;
}

const dashboardParamsSchema = z.object({ dashboardId: z.uuid() });

function unwrap<T>(result: Result<T>, reply: FastifyReply): T | null {
  if (!result.ok) {
    sendError(reply, result.status, result.error);
    return null;
  }
  return result.value;
}

export function registerDashboardRoutes(
  app: FastifyInstance,
  deps: DashboardRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);
  const dashboards = createDashboardService(deps);

  /** Workspace access plus the permission; replies and returns null otherwise. */
  async function authorize(
    request: FastifyRequest,
    reply: FastifyReply,
    action: WorkspaceAction,
  ): Promise<WorkspaceAccess | null> {
    const access = await resolveAccess(deps.db, request, reply);
    if (!access) {
      return null;
    }
    if (!can(access.role, action)) {
      sendError(reply, 403, "forbidden");
      return null;
    }
    return access;
  }

  function dashboardId(request: FastifyRequest, reply: FastifyReply) {
    const params = dashboardParamsSchema.safeParse(request.params);
    if (!params.success) {
      sendError(reply, 404, "dashboard_not_found");
      return null;
    }
    return params.data.dashboardId;
  }

  void app.register(
    (scope, _opts, done) => {
      scope.addHook("onRequest", requireSession);

      scope.post(
        "/workspaces/:workspaceId/dashboards/models/:modelId/dimensions/:dimensionId/values",
        {
          schema: routeSchema({
            summary: "Search published dimension values",
            tags: ["dashboards"],
            body: dashboardDimensionValuesInputSchema,
            response: dashboardDimensionValuesResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const params = z
            .object({
              modelId: z.uuid(),
              dimensionId: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_.-]{0,99}$/),
            })
            .safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "data_model_not_found");
          const body = parseBody(
            dashboardDimensionValuesInputSchema,
            request,
            reply,
          );
          if (!body) return;
          try {
            return await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              (tx) =>
                dashboardDimensionValues(
                  tx,
                  access.workspaceId,
                  params.data.modelId,
                  params.data.dimensionId,
                  body,
                  deps.now?.() ?? new Date(),
                  deps.policy,
                ),
              { isolationLevel: "repeatable read" },
            );
          } catch (error) {
            rethrowWorkspaceGone(error);
            return sendError(reply, 400, safeDataError(error));
          }
        },
      );
      scope.post(
        "/workspaces/:workspaceId/dashboards/tables/values",
        {
          schema: routeSchema({
            summary: "Search a table field's values for a shared filter",
            tags: ["dashboards"],
            body: dashboardTableValuesInputSchema,
            response: dashboardDimensionValuesResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const body = parseBody(
            dashboardTableValuesInputSchema,
            request,
            reply,
          );
          if (!body) return;
          // Any table's field is raw data (ADR 0022: preview permission);
          // a saved dashboard's filter reads only the field it maps to.
          if ("table" in body && !can(access.role, "data:preview"))
            return sendError(reply, 403, "forbidden");
          try {
            return await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              async (tx) => {
                let lookup: {
                  table: TableBindingRef;
                  fieldId: string;
                  type?: string;
                  filter?: DataExpression;
                };
                if ("table" in body) lookup = body;
                else {
                  const dashboard = await findDashboard(
                    tx,
                    access.workspaceId,
                    body.dashboardId,
                  );
                  if (!dashboard)
                    throw new DataServiceError("dashboard_not_found", 404);
                  lookup = dashboardFilterTable(
                    dashboard.slides,
                    dashboard.dataFilters,
                    body.filterId,
                  );
                }
                return dashboardTableValues(
                  tx,
                  access.workspaceId,
                  lookup.table,
                  lookup.fieldId,
                  {
                    search: body.search,
                    offset: body.offset,
                    limit: body.limit,
                  },
                  deps.now?.() ?? new Date(),
                  deps.policy,
                  // A saved filter: its type, and the dashboard's fixed
                  // predicates on the table (ADR 0022 §5).
                  "table" in body
                    ? {}
                    : {
                        ...(lookup.type ? { type: lookup.type } : {}),
                        ...(lookup.filter ? { filter: lookup.filter } : {}),
                      },
                );
              },
              { isolationLevel: "repeatable read" },
            );
          } catch (error) {
            rethrowWorkspaceGone(error);
            return sendError(
              reply,
              error instanceof DataServiceError && error.status === 404
                ? 404
                : 400,
              safeDataError(error),
            );
          }
        },
      );
      scope.get(
        "/workspaces/:workspaceId/dashboards/published-models",
        {
          schema: routeSchema({
            summary: "List published models for dashboard bindings",
            tags: ["dashboards"],
            querystring: projectFilterQuerySchema,
            response: publishedModelCatalogSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const filter = projectFilterQuerySchema.safeParse(request.query);
          if (!filter.success) return sendError(reply, 400, "invalid_request");
          return withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => publishedModels(tx, access.workspaceId, filter.data),
          );
        },
      );
      scope.post(
        "/workspaces/:workspaceId/dashboards/product-apps",
        {
          schema: routeSchema({
            summary: "Resolve the linked products of models to their apps",
            tags: ["dashboards"],
            body: dashboardProductAppsRequestSchema,
            response: dashboardProductAppsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const body = parseBody(
            dashboardProductAppsRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          // What a save of a draft with these mapped models validates
          // against (validateDataBindings): the Studio asks before saving.
          return withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => ({
              productApps: presentProductApps(
                await dashboardProductApps(
                  tx,
                  access.workspaceId,
                  [...new Set(body.modelIds)],
                  deps,
                ),
              ),
            }),
          );
        },
      );
      scope.post(
        "/workspaces/:workspaceId/dashboards/data/preview",
        {
          schema: routeSchema({
            summary: "Query unsaved widgets against published models or tables",
            tags: ["dashboards"],
            body: dashboardMeasurePreviewSchema,
            response: dashboardDataResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const body = parseBody(dashboardMeasurePreviewSchema, request, reply);
          if (!body) return;
          // An unsaved table binding reads raw table data (ADR 0022:
          // preview permission); viewers read saved widgets through
          // dashboards/:id/data.
          if (
            body.widgets.some((widget) => isTableBinding(widget.binding)) &&
            !can(access.role, "data:preview")
          )
            return sendError(reply, 403, "forbidden");
          return withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const now = deps.now?.() ?? new Date();
              const freshness = deps.registry
                ? createFreshnessReader(
                    access.workspaceId,
                    deps.registry,
                    access.locale,
                  )
                : undefined;
              const widgets = [];
              for (const widget of body.widgets)
                widgets.push(
                  await queryDashboardMeasure(
                    tx,
                    access.workspaceId,
                    widget,
                    body.filters,
                    body.values,
                    now,
                    deps.policy ?? DEFAULT_DATA_POLICY,
                    access.locale,
                    {},
                    widget.scope,
                    freshness,
                  ),
                );
              // Latest-items widgets (#810).
              const items = [];
              for (const widget of body.items)
                items.push(
                  await queryDashboardItems(
                    tx,
                    access.workspaceId,
                    widget,
                    body.filters,
                    body.values,
                    now,
                    deps.policy ?? DEFAULT_DATA_POLICY,
                    {},
                    widget.scope,
                    freshness,
                  ),
                );
              // State widgets (#875).
              const states = [];
              for (const widget of body.states)
                states.push(
                  await queryDashboardState(
                    tx,
                    access.workspaceId,
                    widget,
                    body.filters,
                    body.values,
                    now,
                    deps.policy ?? DEFAULT_DATA_POLICY,
                    {},
                    widget.scope,
                    freshness,
                  ),
                );
              return { widgets, items, states, values: body.values };
            },
            { isolationLevel: "repeatable read" },
          );
        },
      );
      scope.post(
        "/workspaces/:workspaceId/dashboards/data/compare",
        {
          schema: routeSchema({
            summary:
              "Read compare widgets bound to published measures, saved or not",
            tags: ["dashboards"],
            body: compareMeasureQuerySchema,
            response: compareMeasureReadingsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const body = parseBody(compareMeasureQuerySchema, request, reply);
          if (!body) return;
          reply.header("cache-control", "no-store");
          return withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const now = deps.now?.() ?? new Date();
              const sources = await loadCompareSources(tx, access.workspaceId);
              // The measures' sources' freshness, as on screens (#727).
              const freshness = deps.registry
                ? createFreshnessReader(
                    access.workspaceId,
                    deps.registry,
                    access.locale,
                  )
                : undefined;
              const widgets = [];
              for (const widget of body.widgets)
                widgets.push(
                  await readCompareMeasure(
                    tx,
                    access.workspaceId,
                    widget,
                    now,
                    {
                      policy: deps.policy ?? DEFAULT_DATA_POLICY,
                      locale: access.locale,
                      sources,
                      ...(freshness ? { freshness } : {}),
                    },
                  ),
                );
              return { widgets };
            },
            { isolationLevel: "repeatable read" },
          );
        },
      );
      scope.post(
        "/workspaces/:workspaceId/dashboards/:dashboardId/data",
        {
          schema: routeSchema({
            summary: "Query a dashboard with shared filters",
            tags: ["dashboards"],
            body: dashboardDataQuerySchema,
            response: dashboardDataResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          const id = access && dashboardId(request, reply);
          if (!access || !id) return;
          const body = parseBody(dashboardDataQuerySchema, request, reply);
          if (!body) return;
          try {
            return await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              async (tx) => {
                const dashboard = await findDashboard(
                  tx,
                  access.workspaceId,
                  id,
                );
                if (!dashboard) {
                  sendError(reply, 404, "dashboard_not_found");
                  return;
                }
                return queryDashboardData(
                  tx,
                  access.workspaceId,
                  dashboard.slides,
                  dashboard.dataFilters,
                  body.values,
                  deps.now?.() ?? new Date(),
                  deps.policy,
                  access.locale,
                  deps.registry
                    ? createFreshnessReader(
                        access.workspaceId,
                        deps.registry,
                        access.locale,
                      )
                    : undefined,
                );
              },
              { isolationLevel: "repeatable read" },
            );
          } catch (error) {
            rethrowWorkspaceGone(error);
            sendError(reply, 400, safeDataError(error));
          }
        },
      );

      scope.get(
        "/workspaces/:workspaceId/dashboards",
        {
          schema: routeSchema({
            summary: "List dashboards",
            tags: ["dashboards"],
            querystring: dashboardListQuerySchema,
            response: dashboardListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:view");
          if (!access) {
            return;
          }
          const filter = dashboardListQuerySchema.safeParse(request.query);
          if (!filter.success) {
            return sendError(reply, 400, "invalid_request");
          }
          return dashboardListResponseSchema.parse({
            dashboards: await dashboards.list(access, filter.data),
          });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/dashboards",
        {
          schema: routeSchema({
            summary: "Create a dashboard",
            tags: ["dashboards"],
            body: createDashboardRequestSchema,
            response: dashboardResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:create");
          if (!access) {
            return;
          }
          const body = parseBody(createDashboardRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const dashboard = unwrap(
            await dashboards.create(access, body),
            reply,
          );
          if (!dashboard) {
            return;
          }
          return dashboardResponseSchema.parse({ dashboard });
        },
      );

      scope.get(
        "/workspaces/:workspaceId/dashboards/:dashboardId",
        {
          schema: routeSchema({
            summary: "Get a dashboard with its tiles",
            tags: ["dashboards"],
            response: dashboardResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:view");
          const id = access && dashboardId(request, reply);
          if (!access || !id) {
            return;
          }
          const dashboard = unwrap(await dashboards.get(access, id), reply);
          if (!dashboard) {
            return;
          }
          return dashboardResponseSchema.parse({ dashboard });
        },
      );

      scope.put(
        "/workspaces/:workspaceId/dashboards/:dashboardId",
        {
          schema: routeSchema({
            summary:
              "Replace a dashboard's name and tiles (409 when the version is stale)",
            tags: ["dashboards"],
            body: replaceDashboardRequestSchema,
            response: dashboardResponseSchema,
            errors: [403, 404, 409],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:update");
          const id = access && dashboardId(request, reply);
          if (!access || !id) {
            return;
          }
          const body = parseBody(replaceDashboardRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const dashboard = unwrap(
            await dashboards.replace(access, id, body),
            reply,
          );
          if (!dashboard) {
            return;
          }
          return dashboardResponseSchema.parse({ dashboard });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/dashboards/:dashboardId/duplicate",
        {
          schema: routeSchema({
            summary: "Duplicate a dashboard",
            tags: ["dashboards"],
            body: duplicateDashboardRequestSchema,
            response: dashboardResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:create");
          const id = access && dashboardId(request, reply);
          if (!access || !id) {
            return;
          }
          const body = parseBody(
            duplicateDashboardRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const dashboard = unwrap(
            await dashboards.duplicate(access, id, body),
            reply,
          );
          if (!dashboard) {
            return;
          }
          return dashboardResponseSchema.parse({ dashboard });
        },
      );

      scope.delete(
        "/workspaces/:workspaceId/dashboards/:dashboardId",
        {
          schema: routeSchema({
            summary: "Delete a dashboard",
            tags: ["dashboards"],
            errors: [403, 404, 409],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "dashboards:delete");
          const id = access && dashboardId(request, reply);
          if (!access || !id) {
            return;
          }
          const result = await dashboards.remove(access, id);
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return reply.code(204).send();
        },
      );

      done();
    },
    { prefix: "/v1" },
  );
}
