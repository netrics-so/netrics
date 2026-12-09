import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";

import {
  appStoreAnalyticsStatusResponseSchema,
  appStoreReviewsStatusResponseSchema,
  connectionDetailResponseSchema,
  connectionErrorResponseSchema,
  connectionListResponseSchema,
  connectionPreviewResponseSchema,
  connectionConfigOptionsRequestSchema,
  connectionConfigOptionsResponseSchema,
  storedConnectionConfigOptionsRequestSchema,
  storedConnectionPreviewRequestSchema,
  storedConnectionPreviewResponseSchema,
  connectionResourcesResponseSchema,
  connectionResponseSchema,
  connectionRetentionResponseSchema,
  connectionDatasetImpactQuerySchema,
  connectionDatasetImpactResponseSchema,
  connectionDatasetsResponseSchema,
  connectorListResponseSchema,
  createConnectionRequestSchema,
  createConnectionsRequestSchema,
  createSharedKeyConnectionsRequestSchema,
  connectionsResponseSchema,
  workspaceSyncRunsQuerySchema,
  workspaceSyncRunsResponseSchema,
  deleteConnectionResponseSchema,
  enableAppStoreAnalyticsRequestSchema,
  enableAppStoreAnalyticsResponseSchema,
  enqueueSyncResponseSchema,
  historyReloadResponseSchema,
  latestReviewRequestSchema,
  latestReviewResponseSchema,
  observationListQuerySchema,
  observationListResponseSchema,
  previewConnectionRequestSchema,
  sharedKeyResourcesResponseSchema,
  signedKeyPairResponseSchema,
  updateConnectionRequestSchema,
  updateConnectionRetentionRequestSchema,
  updateConnectionDatasetsRequestSchema,
  removeConnectionDatasetDataRequestSchema,
  toggleConnectionDatasetRequestSchema,
  projectFilterQuerySchema,
} from "@netrics/contracts";
import type {
  ConnectorRegistry,
  ExecuteOptions,
} from "@netrics/connector-runtime";
import { withWorkspace, type Database } from "@netrics/database";
import { can, type DataPolicy } from "@netrics/domain";

import type { AuthService } from "../auth/index.js";
import {
  findSavedWidget,
  SAVED_WIDGET_INVALID,
  savedReviewRequest,
} from "../dashboards/saved-widget.js";
import { createConnectionDatasetsService } from "../connections/datasets.js";
import { createConnectionRetentionService } from "../connections/retention.js";
import {
  createConnectionService,
  type Result,
} from "../connections/service.js";
import type { CredentialKeyring } from "../credentials.js";
import type { OAuthProviders } from "../oauth/config.js";
import type { OAuthTokenService } from "../oauth/tokens.js";
import type { SignedKeyProviders } from "../signed-keys/registry.js";
import { parseBody, resolveAccess, sendError } from "./access.js";
import { routeSchema } from "./openapi.js";
import { createRequireSession } from "./session.js";

// HTTP layer for connections: authentication, authorization, request parsing
// and response shapes. The work happens in ../connections/service.ts.

export interface ConnectionRouteDeps {
  authService: AuthService;
  db: Database;
  registry: ConnectorRegistry;
  credentialKeyring: CredentialKeyring;
  oauthProviders: OAuthProviders;
  oauthTokens?: OAuthTokenService;
  signedKeys?: SignedKeyProviders;
  /** Instance data policy defaults (workspace maximum retention, #492). */
  dataPolicy?: DataPolicy;
  /** Default: PREVIEW_CONNECTORS (see connections/service.ts). */
  previews?: ReadonlySet<string>;
  /** Tests only: options for every connector call (e.g. local egress). */
  executeOptions?: ExecuteOptions;
  /** Self-host private hosts of the custom-api connector only. */
  customApiPrivateHosts?: readonly string[];
  /** Self-host private hosts of bundled connectors' configured hosts. */
  connectorPrivateHosts?: readonly string[];
}

const connectionParamsSchema = z.object({ connectionId: z.uuid() });
const savedWidgetParamsSchema = z.object({
  dashboardId: z.uuid(),
  widgetId: z.uuid(),
});
const signedKeyProviderParamsSchema = z.object({
  provider: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
});
const reviewParamsSchema = z.object({
  connectionId: z.uuid(),
  reviewId: z.string().min(1).max(200),
});

/** Sends the failure and returns null, or returns the value. */
function unwrap<T>(result: Result<T>, reply: FastifyReply): T | null {
  if (!result.ok) {
    // A refused credential check carries its reason code (#795); routes
    // that can answer one declare connectionErrorResponseSchema for 400.
    if (result.errorCode) {
      reply.code(result.status).send(
        connectionErrorResponseSchema.parse({
          error: result.error,
          errorCode: result.errorCode,
        }),
      );
      return null;
    }
    sendError(reply, result.status, result.error);
    return null;
  }
  return result.value;
}

export function registerConnectionRoutes(
  app: FastifyInstance,
  deps: ConnectionRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);
  const connections = createConnectionService(deps);
  const retention = createConnectionRetentionService(deps);
  const datasets = createConnectionDatasetsService(deps);

  void app.register(
    (scope, _opts, done) => {
      // onRequest: authentication precedes body validation.
      scope.addHook("onRequest", requireSession);

      // Installation-level catalog, served from the deployed bundle (the
      // registry is the source of truth; the connectors table is its
      // persistence mirror).
      scope.get(
        "/connectors",
        {
          schema: routeSchema({
            summary: "Connector catalog of this installation",
            tags: ["connections"],
            response: connectorListResponseSchema,
          }),
        },
        async (request) =>
          connectorListResponseSchema.parse({
            connectors: connections.listConnectors(
              request.sessionIdentity!.locale,
            ),
          }),
      );

      scope.post(
        "/workspaces/:workspaceId/connections",
        {
          schema: routeSchema({
            summary: "Create a connection",
            tags: ["connections"],
            body: createConnectionRequestSchema,
            response: connectionResponseSchema,
            errors: [403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(createConnectionRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const connection = unwrap(
            await connections.create(access, body),
            reply,
          );
          if (!connection) {
            return;
          }
          return connectionResponseSchema.parse({ connection });
        },
      );

      // ADR 0020 §5 (#375): several connections with one credential, e.g.
      // one generated Apple Ads key for several ad accounts. All are checked
      // first, then stored in one transaction with the pending key.
      scope.post(
        "/workspaces/:workspaceId/connections/batch",
        {
          schema: routeSchema({
            summary: "Create several connections with one credential",
            tags: ["connections"],
            body: createConnectionsRequestSchema,
            response: connectionsResponseSchema,
            errors: [403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(
            createConnectionsRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const created = unwrap(
            await connections.createMany(access, body),
            reply,
          );
          if (!created) {
            return;
          }
          return connectionsResponseSchema.parse({ connections: created });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/connections/preview",
        {
          schema: routeSchema({
            summary: "Check credentials and discover resources without saving",
            tags: ["connections"],
            body: previewConnectionRequestSchema,
            response: connectionPreviewResponseSchema,
            errors: [403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(
            previewConnectionRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const preview = unwrap(
            await connections.preview(access, body),
            reply,
          );
          if (!preview) {
            return;
          }
          return connectionPreviewResponseSchema.parse(preview);
        },
      );

      // The choices of a picked config field (#891), before a connection
      // exists: the draft config and credentials, as in a preview.
      scope.post(
        "/workspaces/:workspaceId/connections/config-options",
        {
          schema: routeSchema({
            summary:
              "List the choices of a picked config field in one resource without saving",
            tags: ["connections"],
            body: connectionConfigOptionsRequestSchema,
            response: connectionConfigOptionsResponseSchema,
            errors: [403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:create"))
            return sendError(reply, 403, "forbidden");
          const body = parseBody(
            connectionConfigOptionsRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const result = unwrap(
            await connections.configOptions(access, body),
            reply,
          );
          if (!result) return;
          reply.header("cache-control", "no-store");
          return connectionConfigOptionsResponseSchema.parse(result);
        },
      );

      // ADR 0020 §3 (#371): a key pair generated by netrics. The private
      // key stays on the server as the caller's pending key; the public
      // key is for the user to paste at the provider.
      scope.post(
        "/workspaces/:workspaceId/signed-keys/:provider/key-pairs",
        {
          schema: routeSchema({
            summary:
              "Generate a key pair for a signed-key provider (public key to paste)",
            tags: ["connections"],
            response: signedKeyPairResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (
            !can(access.role, "connections:create") &&
            !can(access.role, "connections:update")
          ) {
            return sendError(reply, 403, "forbidden");
          }
          const params = signedKeyProviderParamsSchema.safeParse(
            request.params,
          );
          if (!params.success) {
            return sendError(reply, 404, "signed_key_provider_not_found");
          }
          const pair = unwrap(
            await connections.generateKeyPair(access, params.data.provider),
            reply,
          );
          if (!pair) {
            return;
          }
          return signedKeyPairResponseSchema.parse(pair);
        },
      );

      scope.get(
        "/workspaces/:workspaceId/connections",
        {
          schema: routeSchema({
            summary: "List connections",
            tags: ["connections"],
            querystring: projectFilterQuerySchema,
            response: connectionListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:view")) {
            return sendError(reply, 403, "forbidden");
          }
          const filter = projectFilterQuerySchema.safeParse(request.query);
          if (!filter.success) {
            return sendError(reply, 400, "invalid_request");
          }
          return connectionListResponseSchema.parse({
            connections: await connections.list(access, filter.data),
          });
        },
      );

      scope.get(
        "/workspaces/:workspaceId/sync-runs",
        {
          schema: routeSchema({
            summary: "List the workspace's sync runs",
            tags: ["connections"],
            querystring: workspaceSyncRunsQuerySchema,
            response: workspaceSyncRunsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:view")) {
            return sendError(reply, 403, "forbidden");
          }
          const query = workspaceSyncRunsQuerySchema.safeParse(request.query);
          if (!query.success) {
            return sendError(reply, 400, "invalid_request");
          }
          return workspaceSyncRunsResponseSchema.parse(
            await connections.listSyncRuns(access, query.data),
          );
        },
      );

      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId",
        {
          schema: routeSchema({
            summary: "Get a connection with sync history",
            tags: ["connections"],
            response: connectionDetailResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:view")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const detail = unwrap(
            await connections.get(access, params.data.connectionId),
            reply,
          );
          if (!detail) {
            return;
          }
          return connectionDetailResponseSchema.parse(detail);
        },
      );

      // Dataset retention of a connection (#492): one choice per dataset,
      // capped by the workspace maximum. Saving applies it to stored
      // deadlines at once.
      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/retention",
        {
          schema: routeSchema({
            summary: "Get a connection's dataset retention",
            tags: ["connections"],
            response: connectionRetentionResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:view")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const value = unwrap(
            await retention.get(access, params.data.connectionId),
            reply,
          );
          if (!value) {
            return;
          }
          return connectionRetentionResponseSchema.parse({ retention: value });
        },
      );

      scope.put(
        "/workspaces/:workspaceId/connections/:connectionId/retention",
        {
          schema: routeSchema({
            summary: "Choose a connection's dataset retention",
            tags: ["connections"],
            body: updateConnectionRetentionRequestSchema,
            response: connectionRetentionResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const body = parseBody(
            updateConnectionRetentionRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const value = unwrap(
            await retention.set(
              access,
              params.data.connectionId,
              body.datasets,
            ),
            reply,
          );
          if (!value) {
            return;
          }
          return connectionRetentionResponseSchema.parse({ retention: value });
        },
      );

      // Which datasets a connection syncs (#964): optional datasets (a
      // custom API's streams) can be turned off; they are not fetched and
      // their stored rows stay readable.
      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/datasets",
        {
          schema: routeSchema({
            summary: "List a connection's datasets and which are synced",
            tags: ["connections"],
            response: connectionDatasetsResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:view"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const value = unwrap(
            await datasets.get(access, params.data.connectionId),
            reply,
          );
          if (!value) return;
          return connectionDatasetsResponseSchema.parse({ datasets: value });
        },
      );

      scope.put(
        "/workspaces/:workspaceId/connections/:connectionId/datasets",
        {
          schema: routeSchema({
            summary: "Choose which of a connection's datasets are synced",
            tags: ["connections"],
            body: updateConnectionDatasetsRequestSchema,
            response: connectionDatasetsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const body = parseBody(
            updateConnectionDatasetsRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const value = unwrap(
            await datasets.set(access, params.data.connectionId, body.disabled),
            reply,
          );
          if (!value) return;
          return connectionDatasetsResponseSchema.parse({ datasets: value });
        },
      );

      // One dataset on or off (#1023), applied to the choice as it is
      // under the row lock: what the settings page sends.
      scope.patch(
        "/workspaces/:workspaceId/connections/:connectionId/datasets",
        {
          schema: routeSchema({
            summary: "Turn one of a connection's datasets on or off",
            tags: ["connections"],
            body: toggleConnectionDatasetRequestSchema,
            response: connectionDatasetsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const body = parseBody(
            toggleConnectionDatasetRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const value = unwrap(
            await datasets.toggle(
              access,
              params.data.connectionId,
              body.key,
              body.enabled,
            ),
            reply,
          );
          if (!value) return;
          return connectionDatasetsResponseSchema.parse({ datasets: value });
        },
      );

      // Removing a turned-off dataset's stored data (#1023), behind the
      // settings' confirmation, instead of waiting for retention.
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/datasets/remove-data",
        {
          schema: routeSchema({
            summary: "Remove the stored data of a dataset turned off",
            tags: ["connections"],
            body: removeConnectionDatasetDataRequestSchema,
            response: connectionDatasetsResponseSchema,
            errors: [400, 403, 404, 409],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const body = parseBody(
            removeConnectionDatasetDataRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const result = await datasets.removeData(
            access,
            params.data.connectionId,
            body.key,
          );
          if (!result.ok) return sendError(reply, result.status, result.error);
          return connectionDatasetsResponseSchema.parse({
            datasets: result.value,
          });
        },
      );

      // What reads datasets before they are turned off (#964): lists what
      // the caller may open, counts the rest.
      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/datasets/impact",
        {
          schema: routeSchema({
            summary:
              "What reads a connection's datasets before turning them off",
            tags: ["connections"],
            querystring: connectionDatasetImpactQuerySchema,
            response: connectionDatasetImpactResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const query = connectionDatasetImpactQuerySchema.safeParse(
            request.query,
          );
          if (!query.success) return sendError(reply, 400, "invalid_request");
          const value = unwrap(
            await datasets.impact(
              access,
              params.data.connectionId,
              query.data.key,
              {
                data: can(access.role, "data:edit"),
                dashboards: can(access.role, "dashboards:view"),
                screens: can(access.role, "devices:view"),
              },
            ),
            reply,
          );
          if (!value) return;
          return connectionDatasetImpactResponseSchema.parse(value);
        },
      );

      // Discovery for an existing OAuth connection (ADR 0012): the
      // connector lists what the linked account can read, with an access
      // token from the token service. A signed-key connection (ADR 0014)
      // gets a freshly signed token from its stored key. Needs
      // connections:update, because it
      // serves finishing setup and changing the chosen resource.
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/preview",
        {
          schema: routeSchema({
            summary:
              "Check draft settings and discover resources using stored credentials",
            tags: ["connections"],
            body: storedConnectionPreviewRequestSchema,
            response: storedConnectionPreviewResponseSchema,
            errors: [400, 403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const body = parseBody(
            storedConnectionPreviewRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const result = unwrap(
            await connections.previewStored(
              access,
              params.data.connectionId,
              body,
            ),
            reply,
          );
          if (!result) return;
          reply.header("cache-control", "no-store");
          return storedConnectionPreviewResponseSchema.parse(result);
        },
      );

      // The choices of a picked config field (#891) for an existing
      // connection, with its stored credentials and a draft config.
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/config-options",
        {
          schema: routeSchema({
            summary:
              "List the choices of a picked config field in one resource using stored credentials",
            tags: ["connections"],
            body: storedConnectionConfigOptionsRequestSchema,
            response: connectionConfigOptionsResponseSchema,
            errors: [400, 403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) return;
          if (!can(access.role, "connections:update"))
            return sendError(reply, 403, "forbidden");
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success)
            return sendError(reply, 404, "connection_not_found");
          const body = parseBody(
            storedConnectionConfigOptionsRequestSchema,
            request,
            reply,
          );
          if (!body) return;
          const result = unwrap(
            await connections.configOptionsStored(
              access,
              params.data.connectionId,
              body,
            ),
            reply,
          );
          if (!result) return;
          reply.header("cache-control", "no-store");
          return connectionConfigOptionsResponseSchema.parse(result);
        },
      );

      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/resources",
        {
          schema: routeSchema({
            summary: "Discover resources of an OAuth or signed-key connection",
            tags: ["connections"],
            response: connectionResourcesResponseSchema,
            errors: [400, 403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const resources = unwrap(
            await connections.discoverResources(
              access,
              params.data.connectionId,
            ),
            reply,
          );
          if (!resources) {
            return;
          }
          reply.header("cache-control", "no-store");
          return connectionResourcesResponseSchema.parse(resources);
        },
      );

      // #395: more connections with the stored key of this one, e.g.
      // another ad account of the same Apple Ads API user. The list is a
      // preview with the stored key (nothing is stored); the create is the
      // batch path with that key. Only a connection of this workspace lends
      // its key (404 otherwise), and the key never leaves the server.
      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/shared-key/resources",
        {
          schema: routeSchema({
            summary:
              "Accounts the stored key of a connection reads, and which are connected",
            tags: ["connections"],
            response: sharedKeyResourcesResponseSchema,
            errors: [400, 403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const resources = unwrap(
            await connections.sharedKeyResources(
              access,
              params.data.connectionId,
            ),
            reply,
          );
          if (!resources) {
            return;
          }
          reply.header("cache-control", "no-store");
          return sharedKeyResourcesResponseSchema.parse(resources);
        },
      );

      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/shared-key/connections",
        {
          schema: routeSchema({
            summary:
              "Create connections with the stored key of a connection (all or none)",
            tags: ["connections"],
            body: createSharedKeyConnectionsRequestSchema,
            response: connectionsResponseSchema,
            errors: [400, 403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const body = parseBody(
            createSharedKeyConnectionsRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const created = unwrap(
            await connections.createWithSharedKey(
              access,
              params.data.connectionId,
              body,
            ),
            reply,
          );
          if (!created) {
            return;
          }
          return connectionsResponseSchema.parse({ connections: created });
        },
      );

      // App Store analytics (ADR 0014, #174): the status per app, read with
      // the connection's stored key, and the one-time enablement with a
      // temporary Admin key that is used in memory only. Both need
      // connections:update; the body is never logged.
      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/app-store-analytics",
        {
          schema: routeSchema({
            summary: "App Store analytics status per app",
            tags: ["connections"],
            response: appStoreAnalyticsStatusResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const status = unwrap(
            await connections.appStoreAnalytics(
              access,
              params.data.connectionId,
            ),
            reply,
          );
          if (!status) {
            return;
          }
          reply.header("cache-control", "no-store");
          return appStoreAnalyticsStatusResponseSchema.parse(status);
        },
      );

      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/app-store-reviews",
        {
          schema: routeSchema({
            summary:
              "Status of the optional App Store reviews key (Customer Support role)",
            tags: ["connections"],
            response: appStoreReviewsStatusResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const status = unwrap(
            await connections.appStoreReviews(access, params.data.connectionId),
            reply,
          );
          if (!status) {
            return;
          }
          reply.header("cache-control", "no-store");
          return appStoreReviewsStatusResponseSchema.parse(status);
        },
      );

      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/app-store-analytics",
        {
          schema: routeSchema({
            summary:
              "Enable App Store analytics with a temporary Admin key (not stored)",
            tags: ["connections"],
            body: enableAppStoreAnalyticsRequestSchema,
            response: enableAppStoreAnalyticsResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const body = parseBody(
            enableAppStoreAnalyticsRequestSchema,
            request,
            reply,
          );
          if (!body) {
            return;
          }
          const enabled = unwrap(
            await connections.enableAppStoreAnalytics(
              access,
              params.data.connectionId,
              body,
            ),
            reply,
          );
          if (!enabled) {
            return;
          }
          reply.header("cache-control", "no-store");
          return enableAppStoreAnalyticsResponseSchema.parse(enabled);
        },
      );

      scope.patch(
        "/workspaces/:workspaceId/connections/:connectionId",
        {
          schema: routeSchema({
            summary:
              "Update a connection (400 custom_api_client_change_with_config " +
              "when a custom API's new OAuth client comes with a config " +
              "change: save them one after the other)",
            tags: ["connections"],
            body: updateConnectionRequestSchema,
            response: connectionResponseSchema,
            errors: [403, 404],
            errorSchemas: { 400: connectionErrorResponseSchema },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const body = parseBody(updateConnectionRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const connection = unwrap(
            await connections.update(access, params.data.connectionId, body),
            reply,
          );
          if (!connection) {
            return;
          }
          return connectionResponseSchema.parse({ connection });
        },
      );

      scope.delete(
        "/workspaces/:workspaceId/connections/:connectionId",
        {
          schema: routeSchema({
            summary: "Delete a connection",
            tags: ["connections"],
            response: deleteConnectionResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:delete")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const result = await connections.remove(
            access,
            params.data.connectionId,
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return deleteConnectionResponseSchema.parse(result.value);
        },
      );

      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/sync",
        {
          schema: routeSchema({
            summary: "Request a sync",
            tags: ["connections"],
            response: enqueueSyncResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const jobId = unwrap(
            await connections.requestSync(access, params.data.connectionId),
            reply,
          );
          if (!jobId) {
            return;
          }
          return enqueueSyncResponseSchema.parse({ jobId });
        },
      );

      // "Reload history" (#617): reads the connector's whole backfill
      // window again. Same capability as "Sync now"; refused while a
      // backfill of the connection or of another connection of the
      // workspace waits or runs (409), and more often than once per
      // HISTORY_RELOAD_INTERVAL_HOURS per connection (429).
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/backfill",
        {
          schema: routeSchema({
            summary: "Reload a connection's history (backfill)",
            tags: ["connections"],
            response: historyReloadResponseSchema,
            errors: [400, 403, 404, 409, 429],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "connections:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const result = await connections.requestHistoryReload(
            access,
            params.data.connectionId,
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return historyReloadResponseSchema.parse(result.value);
        },
      );

      // The latest-review widget's data for the Studio's unsaved widgets
      // (ADR 0019 §12): one review, the newest matching and not hidden,
      // with its id for "Hide this review". Like a metric query it reads
      // any app's reviews, so it needs data:explore (#1015); dashboards
      // read saved widgets through dashboards/:id/widgets/:widgetId/review.
      // There is no list or export of reviews.
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/reviews/latest",
        {
          schema: routeSchema({
            summary: "The newest review a latest-review widget shows",
            tags: ["connections"],
            body: latestReviewRequestSchema,
            response: latestReviewResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "data:explore")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const body = parseBody(latestReviewRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const result = await connections.latestReview(
            access,
            params.data.connectionId,
            body,
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return latestReviewResponseSchema.parse(result.value);
        },
      );

      // A saved latest-review widget's review, as the dashboard shows it
      // (#1015): its stored app and options on its slide's scope. Every
      // role that reads dashboards (the page and the signed-in TV mode).
      scope.get(
        "/workspaces/:workspaceId/dashboards/:dashboardId/widgets/:widgetId/review",
        {
          schema: routeSchema({
            summary:
              "The newest review a saved latest-review widget shows, within the dashboard's scope",
            tags: ["dashboards"],
            response: latestReviewResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "data:query")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = savedWidgetParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "dashboard_widget_not_found");
          }
          reply.header("cache-control", "no-store");
          const found = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) =>
              findSavedWidget(
                tx,
                access.workspaceId,
                params.data.dashboardId,
                params.data.widgetId,
                "review",
                { policy: deps.dataPolicy },
              ),
          );
          if (!found.ok) {
            return sendError(reply, found.status, found.error);
          }
          const saved = savedReviewRequest(found.widget);
          if (!found.widget.connectionId || !saved) {
            return sendError(
              reply,
              SAVED_WIDGET_INVALID.status,
              SAVED_WIDGET_INVALID.error,
            );
          }
          const result = await connections.latestReview(
            access,
            found.widget.connectionId,
            saved,
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return latestReviewResponseSchema.parse(result.value);
        },
      );

      // "Hide this review" (ADR 0019 §11): a moderation action of the
      // latest-review widget, so it needs dashboards:update. There is no
      // list or export of reviews; they reach clients only as widget data.
      scope.post(
        "/workspaces/:workspaceId/connections/:connectionId/reviews/:reviewId/hide",
        {
          schema: routeSchema({
            summary: "Hide a review from every widget",
            tags: ["connections"],
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "dashboards:update")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = reviewParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "review_not_found");
          }
          const result = await connections.hideReview(
            access,
            params.data.connectionId,
            params.data.reviewId,
          );
          if (!result.ok) {
            return sendError(reply, result.status, result.error);
          }
          return reply.code(204).send();
        },
      );

      scope.get(
        "/workspaces/:workspaceId/connections/:connectionId/observations",
        {
          schema: routeSchema({
            summary: "List collected observations",
            tags: ["connections"],
            querystring: observationListQuerySchema,
            response: observationListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          // Any metric's raw values: outside a saved dashboard, so not for
          // viewers (#1015, ADR 0022).
          if (!can(access.role, "data:explore")) {
            return sendError(reply, 403, "forbidden");
          }
          const params = connectionParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "connection_not_found");
          }
          const query = observationListQuerySchema.safeParse(request.query);
          if (!query.success) {
            return sendError(reply, 400, "invalid_request");
          }
          const observations = unwrap(
            await connections.listObservations(
              access,
              params.data.connectionId,
              query.data,
            ),
            reply,
          );
          if (!observations) {
            return;
          }
          return observationListResponseSchema.parse({ observations });
        },
      );

      done();
    },
    { prefix: "/v1" },
  );
}
