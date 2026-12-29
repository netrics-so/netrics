import { registerDataRoutes } from "./routes/data.js";
import { registerStoreTemplateRoutes } from "./routes/store-templates.js";
import { registerDeveloperTemplateRoutes } from "./routes/developer-templates.js";
import { createConnectionService } from "./connections/service.js";
import { createResourceIconService } from "./images/resource-icons.js";
import type { StoreTemplateDefinition } from "./dashboards/store-template.js";
import { registerDataPolicyRoutes } from "./routes/data-policy.js";
import cors from "@fastify/cors";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import type { Logger } from "pino";

import {
  healthLiveResponseSchema,
  healthReadyResponseSchema,
  setupStatusResponseSchema,
} from "@netrics/contracts";
import {
  checkDatabaseConnection,
  countUsers,
  createDatabase,
  type Database,
} from "@netrics/database";
import type {
  ConnectorRegistry,
  ExecuteOptions,
} from "@netrics/connector-runtime";

import { createAuthService, type AuthService } from "./auth/index.js";
import { registerClientAddress, servesAuthFlow } from "./client-address.js";
import { logSerializers } from "./log-serializers.js";
import {
  createDefaultRegistry,
  logRegisteredConnectors,
} from "./connectors.js";
import { createOnboarding, type DemoContent } from "./onboarding.js";
import { createCredentialKeyring } from "./credentials.js";
import type { Config } from "./env.js";
import {
  registerHttpHardening,
  requestIdFromHeader,
} from "./http-hardening.js";
import { createMailer, type Mailer } from "./mail/mailer.js";
import { providerHttp, type OAuthHttpFactory } from "./oauth/client.js";
import { createOAuthProviders, type OAuthProviders } from "./oauth/config.js";
import type { SignedKeyProviders } from "./signed-keys/registry.js";
import {
  createCustomOAuthResolver,
  createOAuthTokenService,
  type OAuthTokenService,
} from "./oauth/tokens.js";
import { createOAuthFlow } from "./oauth/flow.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerConnectionRoutes } from "./routes/connections.js";
import { registerDashboardRoutes } from "./routes/dashboards.js";
import {
  createDeviceRateLimiter,
  type DeviceRateLimit,
} from "./routes/device-rate-limit.js";
import { registerDeviceRoutes } from "./routes/devices.js";
import type { ScreenChanges } from "./devices/screen-changes.js";
import { registerImageRoutes } from "./routes/images.js";
import { registerTemplateRoutes } from "./routes/templates.js";
import { registerInvitationRoutes } from "./routes/invitations.js";
import { registerMetricRoutes } from "./routes/metrics.js";
import { registerOAuthRoutes } from "./routes/oauth.js";
import { registerOpenApi, routeSchema } from "./routes/openapi.js";
import { registerSessionRoutes } from "./routes/session.js";
import { registerGoalRoutes } from "./routes/goals.js";
import { registerThemeRoutes } from "./routes/themes.js";
import { registerCustomApiRoutes } from "./routes/custom-api.js";
import { registerCustomApiBuilderRoutes } from "./routes/custom-api-builder.js";
import { registerWorkspaceRoutes } from "./routes/workspaces.js";
import type { WorkspaceDeletionGate } from "./workspaces/deletion-gate.js";

export interface AppDeps {
  checkDb?: () => Promise<boolean>;
  db?: Database;
  authService?: AuthService;
  mailer?: Mailer;
  registry?: ConnectorRegistry;
  /**
   * Which connectors count as previews (registry, startup log, catalog
   * badge). Default: PREVIEW_CONNECTORS; tests pass their own.
   */
  previews?: ReadonlySet<string>;
  /** Clock for metric queries ("today" etc.); tests pin it. */
  now?: () => Date;
  /** Default: the providers configured in the environment (ADR 0012). */
  oauthProviders?: OAuthProviders;
  /** Default: a token service over the app's db and providers. */
  oauthTokens?: OAuthTokenService;
  /** Default: guarded fetch to each provider's server domains. */
  oauthHttp?: OAuthHttpFactory;
  /** Default: the signed-key providers of this server (ADR 0014). */
  signedKeys?: SignedKeyProviders;
  /** Tests: capture the app's logs. */
  logger?: FastifyBaseLogger;
  /**
   * Changes of workspaces as the database notifies them (#789): payload
   * requests may wait for one. Ended when the app closes. Without it,
   * screens poll.
   */
  screenChanges?: ScreenChanges;
  /** Reuse of computed device payloads (default 30 s); tests pass 0. */
  devicePayloadCacheMs?: number;
  /** How long a device's item image ids are reused (#810); tests set 0. */
  deviceItemImagesMs?: number;
  /** The queue of workspace deletions (#855); tests pass their own. */
  workspaceDeletionGate?: WorkspaceDeletionGate;
  /** The device API's request limit per device (#829); tests lower it. */
  deviceRateLimit?: DeviceRateLimit;
  /** The newest store template; tests pass other versions. */
  storeTemplate?: StoreTemplateDefinition;
  /** Tests only: options for connector calls of the API (e.g. local egress). */
  executeOptions?: ExecuteOptions;
  /**
   * Tests only: wraps the demo content (#1397) to hold a request between
   * its workspace and its demo. Default: the demo content as built.
   */
  wrapDemoContent?: (built: DemoContent) => DemoContent;
}

export async function buildApp(
  config: Config,
  deps: AppDeps = {},
): Promise<FastifyInstance> {
  const checkDb =
    deps.checkDb ?? (() => checkDatabaseConnection(config.databaseUrl));

  const app = Fastify({
    ...(deps.logger
      ? {
          loggerInstance: deps.logger.child(
            {},
            { serializers: logSerializers },
          ),
        }
      : {
          logger: {
            serializers: logSerializers,
            level: config.logLevel,
            base: { service: "netrics-server", role: config.role },
          },
        }),
    genReqId: requestIdFromHeader,
    // Which X-Forwarded-For hops request.ip may believe; see
    // NETRICS_TRUSTED_PROXIES in env.ts and auth/rate-limit.ts.
    trustProxy:
      config.trustedProxies.length > 0 ? config.trustedProxies : false,
  });
  // First: every later hook and route reads request.clientIp and sees the
  // cookie rule already applied.
  registerClientAddress(app, config.proxySecrets);
  registerHttpHardening(app, config);
  await registerOpenApi(app, config.version);

  const db = deps.db ?? createDatabase(config.databaseUrl);
  const mailer = deps.mailer ?? createMailer(config, app.log);
  const authService =
    deps.authService ??
    createAuthService(config, db, { logger: app.log, mailer });

  // Credentialed CORS for the web origin only. Any other origin (or none)
  // gets no CORS headers at all, so no Access-Control-Allow-Credentials and
  // no preflight answer. Token clients are server-side and need no CORS;
  // CORS for browsers on other origins is deliberately not offered (ADR
  // 0013, #158).
  const webOrigin = new URL(config.webOrigin).origin;
  await app.register(cors, {
    origin: (origin, callback) => callback(null, origin === webOrigin),
    credentials: true,
  });

  // better-auth owns everything under /api/auth/* (sign-up, sign-in, session
  // management); the auth module bridges Fastify to its fetch-style handler.
  // With NETRICS_PROXY_SECRET set, only the web frontend reaches it: without
  // the secret the flow answers like an unknown route (ADR 0013, #158).
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    // better-auth documents its own endpoints; not part of this API's spec.
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!servesAuthFlow(request, config.proxySecrets)) {
        return reply.callNotFound();
      }
      return authService.handle(request, reply);
    },
  });

  // Public (no session): lets the web app route first visitors to /setup
  // and hide sign-up when it is closed. Reveals no account data.
  app.get(
    "/v1/setup-status",
    {
      schema: routeSchema({
        summary: "Whether first-run setup is pending and sign-up is open",
        tags: ["session"],
        response: setupStatusResponseSchema,
        public: true,
      }),
    },
    async () =>
      setupStatusResponseSchema.parse({
        setupRequired:
          config.signup === "closed" && (await countUsers(db)) === 0,
        signup: config.signup,
        emailConfirmation: authService.emailConfirmation,
        // The two addresses sign-up asks to accept (the web app reads them
        // here at request time; it has no value of its own), or null.
        terms: config.terms,
      }),
  );

  const previews = deps.previews ? { previews: deps.previews } : {};
  const registry =
    deps.registry ?? createDefaultRegistry({ ...config, ...previews });
  logRegisteredConnectors(app.log, registry, { ...config, ...previews });
  const credentialKeyring = createCredentialKeyring(
    config.appEncryptionKey,
    config.appEncryptionKeysPrevious,
  );
  const oauthProviders = deps.oauthProviders ?? createOAuthProviders(config);

  registerSessionRoutes(app, { authService, db });
  registerWorkspaceRoutes(app, {
    authService,
    db,
    exchangeRates: config.exchangeRates,
    ...(deps.workspaceDeletionGate
      ? { deletionGate: deps.workspaceDeletionGate }
      : {}),
    demoContent: (deps.wrapDemoContent ?? ((built) => built))(
      createOnboarding({
        db,
        registry,
        credentialKeyring,
        oauthProviders,
        logger: app.log,
        policy: config.dataPolicy,
        ...(deps.now ? { now: deps.now } : {}),
      }),
    ),
  });
  registerAdminRoutes(app, { authService, db });
  registerDataPolicyRoutes(app, { authService, db, policy: config.dataPolicy });
  registerInvitationRoutes(app, {
    authService,
    db,
    mailer,
    webOrigin: config.webOrigin,
    defaultLocale: config.defaultLocale,
  });
  registerMetricRoutes(app, {
    authService,
    db,
    exchangeRates: config.exchangeRates,
    registry,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
  });
  registerDashboardRoutes(app, {
    authService,
    db,
    registry,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
  });
  registerDataRoutes(app, {
    authService,
    db,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
  });
  const oauthTokens =
    deps.oauthTokens ??
    createOAuthTokenService({
      db,
      credentialKeyring,
      providers: oauthProviders,
      logger: app.log as unknown as Logger,
      ...(deps.oauthHttp ? { http: deps.oauthHttp } : {}),
      // Custom APIs' own OAuth apps (#805): token calls through the custom
      // API egress (self-host private hosts; tests reach the fixture).
      customOAuth: createCustomOAuthResolver({
        credentialKeyring,
        webOrigin: config.webOrigin,
        privateHosts: config.customApiPrivateHosts,
        ...(deps.executeOptions?.egress
          ? { egress: deps.executeOptions.egress }
          : {}),
      }),
    });
  // App slides fetch the icons their apps lack (#709) the way "Use app
  // icon" does: through the connection, validated and stored.
  /** Connector calls of the API: self-host private hosts, test egress. */
  const connectorCallDeps = {
    customApiPrivateHosts: config.customApiPrivateHosts,
    connectorPrivateHosts: config.connectorPrivateHosts,
    customApiMinRefreshMinutes: config.customApi.minRefreshMinutes,
    ...(deps.executeOptions ? { executeOptions: deps.executeOptions } : {}),
  };
  const iconConnections = createConnectionService({
    db,
    registry,
    credentialKeyring,
    oauthProviders,
    oauthTokens,
    ...(deps.signedKeys ? { signedKeys: deps.signedKeys } : {}),
    ...connectorCallDeps,
  });
  const storeIcons = createResourceIconService({
    db,
    quota: config.imageQuota,
    registry,
    callConnection: (actor, connectionId, call) =>
      iconConnections.callConnection(actor, connectionId, call),
    ...(deps.now ? { now: deps.now } : {}),
    log: app.log,
  });
  registerStoreTemplateRoutes(app, {
    authService,
    db,
    registry,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.storeTemplate ? { template: deps.storeTemplate } : {}),
    fetchIcons: (actor, sources) => storeIcons.fetchMissing(actor, sources),
  });
  registerDeveloperTemplateRoutes(app, {
    authService,
    db,
    registry,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
  });
  registerThemeRoutes(app, { authService, db });
  registerCustomApiRoutes(app, {
    authService,
    db,
    limits: config.customApi,
    registry,
    credentialKeyring,
    oauthTokens,
    webOrigin: config.webOrigin,
    privateHosts: config.customApiPrivateHosts,
    ...(deps.executeOptions ? { executeOptions: deps.executeOptions } : {}),
  });
  registerCustomApiBuilderRoutes(app, {
    authService,
    db,
    registry,
    limits: config.customApi,
    credentialKeyring,
    oauthTokens,
    privateHosts: config.customApiPrivateHosts,
    ...(deps.executeOptions ? { executeOptions: deps.executeOptions } : {}),
    ...(deps.now ? { now: deps.now } : {}),
  });
  registerGoalRoutes(app, {
    authService,
    db,
    exchangeRates: config.exchangeRates,
    registry,
    ...(deps.now ? { now: deps.now } : {}),
  });
  // One limit per device across the device and device image routes.
  const deviceLimiter = createDeviceRateLimiter(deps.deviceRateLimit);
  const screenChanges = deps.screenChanges;
  registerImageRoutes(app, {
    ...(screenChanges ? { screenChanges } : {}),
    deviceLimiter,
    authService,
    db,
    quota: config.imageQuota,
    dataPolicy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.deviceItemImagesMs !== undefined
      ? { itemImagesMs: deps.deviceItemImagesMs }
      : {}),
  });
  if (screenChanges) {
    // Waiting payload requests answer at once instead of holding the
    // shutdown for up to their wait.
    app.addHook("preClose", async () => {
      await screenChanges.close();
    });
  }
  registerDeviceRoutes(app, {
    ...(screenChanges ? { screenChanges } : {}),
    deviceLimiter,
    dataPolicy: config.dataPolicy,
    authService,
    db,
    registry,
    pairingUrl: config.pairingUrl,
    version: config.version,
    exchangeRates: config.exchangeRates,
    defaultLocale: config.defaultLocale,
    credentialKeyring,
    ...(deps.devicePayloadCacheMs !== undefined
      ? { payloadCacheMs: deps.devicePayloadCacheMs }
      : {}),
  });
  registerConnectionRoutes(app, {
    authService,
    db,
    registry,
    credentialKeyring,
    oauthProviders,
    oauthTokens,
    dataPolicy: config.dataPolicy,
    ...(deps.signedKeys ? { signedKeys: deps.signedKeys } : {}),
    ...previews,
    ...connectorCallDeps,
  });
  registerTemplateRoutes(app, {
    authService,
    db,
    registry,
    credentialKeyring,
    oauthProviders,
    oauthTokens,
    quota: config.imageQuota,
    policy: config.dataPolicy,
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.signedKeys ? { signedKeys: deps.signedKeys } : {}),
  });
  registerOAuthRoutes(app, {
    authService,
    db,
    flow: createOAuthFlow({
      db,
      registry,
      credentialKeyring,
      oauthProviders,
      oauthHttp: deps.oauthHttp ?? providerHttp,
      oauthTokens,
      logger: app.log,
    }),
  });

  app.get(
    "/health/live",
    {
      schema: routeSchema({
        summary: "Liveness (process up; no dependencies)",
        tags: ["health"],
        response: healthLiveResponseSchema,
        public: true,
      }),
    },
    async () =>
      healthLiveResponseSchema.parse({
        status: "ok",
        role: config.role,
        uptimeSeconds: process.uptime(),
        version: config.version,
        commit: config.commit,
      }),
  );

  app.get(
    "/health/ready",
    {
      schema: {
        ...routeSchema({
          summary: "Readiness (database reachable)",
          tags: ["health"],
          response: healthReadyResponseSchema,
          public: true,
        }),
        // 503 carries the same body with status "not_ready".
        response: {
          200: healthReadyResponseSchema,
          503: healthReadyResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const databaseUp = await checkDb();
      const payload = healthReadyResponseSchema.parse({
        status: databaseUp ? "ready" : "not_ready",
        role: config.role,
        database: databaseUp ? "up" : "down",
        checkedAt: new Date().toISOString(),
        version: config.version,
        commit: config.commit,
      });
      return reply.code(databaseUp ? 200 : 503).send(payload);
    },
  );

  // The generated OpenAPI document (also committed as openapi.json and
  // checked for drift in CI).
  app.get("/v1/openapi.json", { schema: { hide: true } }, async () =>
    app.swagger(),
  );

  return app;
}
