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
  dashboardFilterValues,
  queryDashboardData,
  dashboardProductApps,
  queryDashboardMeasure,
  publishedModels,
  safeDataError,
} from "../dashboards/data.js";
import {
  findSavedWidget,
  SAVED_WIDGET_INVALID,
  savedCompareRequest,
} from "../dashboards/saved-widget.js";
import { queryDashboardItems } from "../dashboards/items.js";
import { queryDashboardState } from "../dashboards/state.js";
import { queryDashboardRows } from "../dashboards/rows.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  createDashboardRequestSchema,
  dashboardListResponseSchema,
  dashboardResponseSchema,
  dashboardSaveErrorResponseSchema,
  duplicateDashboardRequestSchema,
  replaceDashboardRequestSchema,
} from "@netrics/contracts";
import type { Database, Transaction } from "@netrics/database";
import { can, type WorkspaceAction } from "@netrics/domain";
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
const savedWidgetParamsSchema = z.object({
  dashboardId: z.uuid(),
  widgetId: z.uuid(),
});

function unwrap<T>(result: Result<T>, reply: FastifyReply): T | null {
  if (!result.ok) {
    if (result.details)
      // A refused rows widget says which, and what to confirm (#948).
      reply.code(result.status).send(
        dashboardSaveErrorResponseSchema.parse({
          error: result.error,
          ...result.details,
        }),
      );
    else sendError(reply, result.status, result.error);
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

  /**
   * A saved dashboard's filter's values as its viewers may browse them
   * (#947, #1007, ADR 0022 §5): only what the dashboard's own widgets that
   * follow the filter show, under their saved scopes and fixed values.
   */
  async function savedFilterValues(
    tx: Transaction,
    workspaceId: string,
    id: string,
    filterId: string,
    page: { search: string; offset: number; limit: number },
  ) {
    const dashboard = await findDashboard(tx, workspaceId, id);
    if (!dashboard) throw new DataServiceError("dashboard_not_found", 404);
    return dashboardFilterValues(
      tx,
      workspaceId,
      dashboard,
      filterId,
      page,
      deps.now?.() ?? new Date(),
      deps.policy,
    );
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
          // Any model dimension's values are raw data (ADR 0022: preview
          // permission); viewers browse a saved dashboard's filter through
          // dashboards/:id/filters/:filterId/values (#1007).
          const access = await authorize(request, reply, "data:preview");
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
                const page = {
                  search: body.search,
                  offset: body.offset,
                  limit: body.limit,
                };
                if ("table" in body)
                  return dashboardTableValues(
                    tx,
                    access.workspaceId,
                    body.table,
                    body.fieldId,
                    page,
                    deps.now?.() ?? new Date(),
                    deps.policy,
                  );
                // A viewer: as dashboards/:id/filters/:filterId/values.
                return savedFilterValues(
                  tx,
                  access.workspaceId,
                  body.dashboardId,
                  body.filterId,
                  page,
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
      scope.post(
        "/workspaces/:workspaceId/dashboards/:dashboardId/filters/:filterId/values",
        {
          schema: routeSchema({
            summary:
              "Search a saved dashboard's shared filter values within its scope",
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
              dashboardId: z.uuid(),
              filterId: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_.-]{0,99}$/),
            })
            .safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "dashboard_not_found");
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
                savedFilterValues(
                  tx,
                  access.workspaceId,
                  params.data.dashboardId,
                  params.data.filterId,
                  body,
                ),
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
          // The catalogue is what the Studio binds widgets to, with the
          // table and field behind each dimension (#947 review): viewers
          // read saved dashboards only and never ask for it (#1015).
          const access = await authorize(request, reply, "data:preview");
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
          // The Studio's, for any models (#1015): viewers read a saved
          // dashboard's products in its own response (`productApps`).
          const access = await authorize(request, reply, "data:preview");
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
          // Unsaved widgets read whatever their bindings and filters name,
          // a model's or a table's (ADR 0022: preview permission; #1007).
          // Viewers read saved widgets through dashboards/:id/data, under
          // the dashboard's fixed values and slide scopes.
          const access = await authorize(request, reply, "data:preview");
          if (!access) return;
          const body = parseBody(dashboardMeasurePreviewSchema, request, reply);
          if (!body) return;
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
              // Rows widgets (#948).
              const rows = [];
              for (const widget of body.rows)
                rows.push(
                  await queryDashboardRows(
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
              return { widgets, items, states, rows, values: body.values };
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
          // Caller-supplied bindings, saved or not: any published measure
          // (ADR 0022: preview permission; #1015). Viewers read a saved
          // compare widget through dashboards/:id/widgets/:widgetId/compare.
          const access = await authorize(request, reply, "data:preview");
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
      scope.get(
        "/workspaces/:workspaceId/dashboards/:dashboardId/widgets/:widgetId/compare",
        {
          schema: routeSchema({
            summary:
              "Read a saved compare widget bound to published measures, within the dashboard's scope",
            tags: ["dashboards"],
            response: compareMeasureReadingsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          // The saved binding only (#1015): what viewers read.
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const params = savedWidgetParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "dashboard_widget_not_found");
          reply.header("cache-control", "no-store");
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const now = deps.now?.() ?? new Date();
              const found = await findSavedWidget(
                tx,
                access.workspaceId,
                params.data.dashboardId,
                params.data.widgetId,
                "compare",
                { now: () => now, policy: deps.policy },
              );
              if (!found.ok) return found;
              const widget = savedCompareRequest(found.widget);
              if (!widget) return SAVED_WIDGET_INVALID;
              const freshness = deps.registry
                ? createFreshnessReader(
                    access.workspaceId,
                    deps.registry,
                    access.locale,
                  )
                : undefined;
              const reading = await readCompareMeasure(
                tx,
                access.workspaceId,
                widget,
                now,
                {
                  policy: deps.policy ?? DEFAULT_DATA_POLICY,
                  locale: access.locale,
                  ...(freshness ? { freshness } : {}),
                },
              );
              return { ok: true as const, value: { widgets: [reading] } };
            },
            { isolationLevel: "repeatable read" },
          );
          if (!result.ok) return sendError(reply, result.status, result.error);
          return result.value;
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
            errorSchemas: { 400: dashboardSaveErrorResponseSchema },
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
            errorSchemas: { 400: dashboardSaveErrorResponseSchema },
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
