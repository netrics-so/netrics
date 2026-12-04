import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  currencyConversionOptionsResponseSchema,
  metricBreakdownRequestSchema,
  metricBreakdownResponseSchema,
  metricCurrenciesRequestSchema,
  metricCurrenciesResponseSchema,
  metricQueryRequestSchema,
  metricQueryResponseSchema,
  metricResourcesRequestSchema,
  metricResourcesResponseSchema,
  workspaceMetricListResponseSchema,
  type MetricBreakdownRequest,
  type MetricQueryRequest,
} from "@netrics/contracts";
import {
  withWorkspace,
  type Database,
  type Transaction,
} from "@netrics/database";
import {
  can,
  type DataPolicy,
  type Locale,
  type WorkspaceAction,
} from "@netrics/domain";

import type { AuthService } from "../auth/index.js";
import {
  conversionOptions,
  listMetricCurrencies,
  listMetrics,
  listResourcesOfMetric,
  queryMetric,
  queryMetricBreakdown,
  type MetricResult,
} from "../metrics/query.js";
import {
  createFreshnessReader,
  liveReadCoverage,
  metricLiveFreshness,
  type FreshnessManifests,
} from "../dashboards/freshness.js";
import {
  findSavedWidget,
  savedBreakdownRequest,
  savedMetricRequest,
} from "../dashboards/saved-widget.js";
import {
  parseBody,
  resolveAccess,
  sendError,
  type WorkspaceAccess,
} from "./access.js";
import { routeSchema } from "./openapi.js";
import { createRequireSession } from "./session.js";

export interface MetricRouteDeps {
  authService: AuthService;
  db: Database;
  now?: () => Date;
  /** NETRICS_EXCHANGE_RATES: display-currency conversion (#191). */
  exchangeRates?: boolean;
  /** The connector registry: live queries' freshness (ADR 0025, #727). */
  registry?: FreshnessManifests;
  /** The data policy: product scopes of saved widgets' slides (#777). */
  policy?: DataPolicy;
}

const savedWidgetParamsSchema = z.object({
  dashboardId: z.uuid(),
  widgetId: z.uuid(),
});
/** A compare widget of two metrics reads each side (#1015). */
const savedMetricQuerySchema = z.object({
  side: z.enum(["numerator", "denominator"]).default("numerator"),
});

export function registerMetricRoutes(
  app: FastifyInstance,
  deps: MetricRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);
  const now = deps.now ?? (() => new Date());
  const reader = (workspaceId: string, locale: Locale) =>
    deps.registry
      ? createFreshnessReader(workspaceId, deps.registry, locale)
      : undefined;

  /** Workspace access plus the permission; replies and returns null otherwise. */
  async function authorize(
    request: FastifyRequest,
    reply: FastifyReply,
    action: WorkspaceAction,
  ): Promise<WorkspaceAccess | null> {
    const access = await resolveAccess(deps.db, request, reply);
    if (!access) return null;
    if (!can(access.role, action)) {
      sendError(reply, 403, "forbidden");
      return null;
    }
    return access;
  }

  /** A metric's value, change and sparkline, with its live freshness. */
  async function readMetric(
    tx: Transaction,
    access: WorkspaceAccess,
    body: MetricQueryRequest,
  ): Promise<MetricResult<z.infer<typeof metricQueryResponseSchema>>> {
    const locale = access.locale;
    const live = await metricLiveFreshness(
      tx,
      reader(access.workspaceId, locale),
      body,
    );
    // An empty sum over read days is 0 (#378), as on screens.
    const coverage = await liveReadCoverage(
      tx,
      access.workspaceId,
      body.connectionId,
      live,
    );
    const found = await queryMetric(tx, access.workspaceId, body, now(), {
      exchangeRates: deps.exchangeRates ?? false,
      locale,
      ...(coverage ? { coverage } : {}),
    });
    return found.ok ? { ...found, value: { ...found.value, ...live } } : found;
  }

  /** A metric by one of its dimensions, with its live freshness. */
  async function readBreakdown(
    tx: Transaction,
    access: WorkspaceAccess,
    body: MetricBreakdownRequest,
  ): Promise<MetricResult<z.infer<typeof metricBreakdownResponseSchema>>> {
    const locale = access.locale;
    const live = await metricLiveFreshness(
      tx,
      reader(access.workspaceId, locale),
      body,
    );
    // Nothing ranked over read days is "no activity" (#799).
    const coverage = await liveReadCoverage(
      tx,
      access.workspaceId,
      body.connectionId,
      live,
    );
    const found = await queryMetricBreakdown(
      tx,
      access.workspaceId,
      body,
      now(),
      {
        exchangeRates: deps.exchangeRates ?? false,
        locale,
        ...(coverage ? { coverage } : {}),
      },
    );
    return found.ok ? { ...found, value: { ...found.value, ...live } } : found;
  }

  void app.register(
    (scope, _opts, done) => {
      scope.addHook("onRequest", requireSession);

      // The metrics' names and kinds, not their data: the dashboard page
      // labels saved widgets with them for every role.
      scope.get(
        "/workspaces/:workspaceId/metrics",
        {
          schema: routeSchema({
            summary: "Metrics the workspace's connections provide",
            tags: ["metrics"],
            response: workspaceMetricListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "connections:view");
          if (!access) return;
          const metrics = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) =>
              listMetrics(
                tx,
                access.workspaceId,
                request.sessionIdentity!.locale,
              ),
          );
          return workspaceMetricListResponseSchema.parse({ metrics });
        },
      );

      // Any metric of any connection, under any dimension filter: what the
      // Studio's unsaved widgets read. Viewers read saved widgets through
      // dashboards/:id/widgets/:widgetId/metric (ADR 0022, #1015).
      // POST because the request carries a structured dimension filter; it
      // reads only.
      scope.post(
        "/workspaces/:workspaceId/metrics/query",
        {
          schema: routeSchema({
            summary: "Value, change and sparkline of a metric for a period",
            tags: ["metrics"],
            body: metricQueryRequestSchema,
            response: metricQueryResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:explore");
          if (!access) return;
          const body = parseBody(metricQueryRequestSchema, request, reply);
          if (!body) return;
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => readMetric(tx, access, body),
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricQueryResponseSchema.parse(result.value);
        },
      );

      // POST like the metric query; it reads only. Editors and up, as the
      // metric query.
      scope.post(
        "/workspaces/:workspaceId/metrics/breakdown",
        {
          schema: routeSchema({
            summary:
              "A metric by one of its dimensions over a period, largest first, plus Others",
            tags: ["metrics"],
            body: metricBreakdownRequestSchema,
            response: metricBreakdownResponseSchema,
            errors: [403, 404, 503],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:explore");
          if (!access) return;
          const body = parseBody(metricBreakdownRequestSchema, request, reply);
          if (!body) return;
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => readBreakdown(tx, access, body),
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricBreakdownResponseSchema.parse(result.value);
        },
      );

      // A saved metric, line or compare widget's metric, as the dashboard
      // shows it (#1015): the stored query on its slide's scope, never one
      // the caller composes. Every role that reads dashboards.
      scope.get(
        "/workspaces/:workspaceId/dashboards/:dashboardId/widgets/:widgetId/metric",
        {
          schema: routeSchema({
            summary:
              "A saved widget's metric value, change and sparkline, within the dashboard's scope",
            tags: ["dashboards"],
            querystring: savedMetricQuerySchema,
            response: metricQueryResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:query");
          if (!access) return;
          const params = savedWidgetParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "dashboard_widget_not_found");
          const query = savedMetricQuerySchema.safeParse(request.query);
          if (!query.success) return sendError(reply, 400, "invalid_request");
          reply.header("cache-control", "no-store");
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const found = await findSavedWidget(
                tx,
                access.workspaceId,
                params.data.dashboardId,
                params.data.widgetId,
                "metric",
                { now, policy: deps.policy },
              );
              if (!found.ok) return found;
              const body =
                found.widget.type === "compare" ||
                query.data.side === "numerator"
                  ? savedMetricRequest(found.widget, query.data.side)
                  : null;
              if (!body)
                return {
                  ok: false as const,
                  status: 404 as const,
                  error: "dashboard_widget_not_found",
                };
              return readMetric(tx, access, body);
            },
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricQueryResponseSchema.parse(result.value);
        },
      );

      // A saved bar or table widget's groups, as the dashboard shows them
      // (#1015).
      scope.get(
        "/workspaces/:workspaceId/dashboards/:dashboardId/widgets/:widgetId/breakdown",
        {
          schema: routeSchema({
            summary:
              "A saved widget's metric by a dimension, within the dashboard's scope",
            tags: ["dashboards"],
            response: metricBreakdownResponseSchema,
            errors: [400, 403, 404, 503],
          }),
        },
        async (request, reply) => {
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
              const found = await findSavedWidget(
                tx,
                access.workspaceId,
                params.data.dashboardId,
                params.data.widgetId,
                "breakdown",
                { now, policy: deps.policy },
              );
              if (!found.ok) return found;
              const body = savedBreakdownRequest(found.widget);
              if (!body)
                return {
                  ok: false as const,
                  status: 404 as const,
                  error: "dashboard_widget_not_found",
                };
              return readBreakdown(tx, access, body);
            },
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricBreakdownResponseSchema.parse(result.value);
        },
      );

      // Which currencies amounts convert into: the deployment's exchange-rate
      // setting and the rates' currencies, no workspace data. The goals and
      // settings pages read it for every role.
      scope.get(
        "/workspaces/:workspaceId/currency-conversion",
        {
          schema: routeSchema({
            summary:
              "Whether amounts can be converted into a display currency, and into which",
            tags: ["metrics"],
            response: currencyConversionOptionsResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "connections:view");
          if (!access) return;
          const options = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => conversionOptions(tx, deps.exchangeRates ?? false),
          );
          return currencyConversionOptionsResponseSchema.parse(options);
        },
      );

      // Each currency's total of any metric: the Studio's currency picker
      // (#1015: editors and up).
      scope.post(
        "/workspaces/:workspaceId/metrics/currencies",
        {
          schema: routeSchema({
            summary:
              "Currencies of a per-currency amount metric, each with its own total",
            tags: ["metrics"],
            body: metricCurrenciesRequestSchema,
            response: metricCurrenciesResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:explore");
          if (!access) return;
          const body = parseBody(metricCurrenciesRequestSchema, request, reply);
          if (!body) return;
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) =>
              listMetricCurrencies(tx, access.workspaceId, body, now(), {
                exchangeRates: deps.exchangeRates ?? false,
              }),
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricCurrenciesResponseSchema.parse(result.value);
        },
      );

      // The resources any metric has data for: the Studio's resource
      // picker (#1015: editors and up). POST like the other metric reads;
      // it reads only.
      scope.post(
        "/workspaces/:workspaceId/metrics/resources",
        {
          schema: routeSchema({
            summary:
              "Resources (apps, projects, properties) a tile of a metric can show",
            tags: ["metrics"],
            body: metricResourcesRequestSchema,
            response: metricResourcesResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await authorize(request, reply, "data:explore");
          if (!access) return;
          const body = parseBody(metricResourcesRequestSchema, request, reply);
          if (!body) return;
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) =>
              listResourcesOfMetric(
                tx,
                access.workspaceId,
                body,
                request.sessionIdentity!.locale,
              ),
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return metricResourcesResponseSchema.parse(result.value);
        },
      );

      done();
    },
    { prefix: "/v1" },
  );
}
