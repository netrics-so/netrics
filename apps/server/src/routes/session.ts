import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  bootstrapRequestSchema,
  bootstrapResponseSchema,
  confirmEmailRequestSchema,
  confirmEmailResponseSchema,
  errorResponseSchema,
  meResponseSchema,
  updateMeRequestSchema,
} from "@netrics/contracts";
import {
  BOOTSTRAP_CONFLICT_SQLSTATE,
  bootstrapWorkspace,
  findUserById,
  hasSqlstate,
  listMembershipsForUser,
  setUserLocale,
  type Database,
  type DomainUser,
} from "@netrics/database";
import { isLocale } from "@netrics/domain";

import type { AuthService, SessionIdentity } from "../auth/index.js";
import { parseBody } from "./access.js";
import { routeSchema } from "./openapi.js";

declare module "fastify" {
  interface FastifyRequest {
    sessionIdentity?: SessionIdentity;
  }
}

export interface SessionRouteDeps {
  authService: AuthService;
  db: Database;
}

export function unauthorized(reply: FastifyReply) {
  return reply
    .code(401)
    .send(errorResponseSchema.parse({ error: "unauthorized" }));
}

/**
 * preHandler that resolves the better-auth session into
 * request.sessionIdentity (401 otherwise). Shared by every /v1 route plugin.
 */
export function createRequireSession(authService: AuthService) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const identity = await authService.getSessionIdentity(request.headers);
    if (!identity) {
      return unauthorized(reply);
    }
    request.sessionIdentity = identity;
  };
}

/**
 * The gate on creating a workspace (milestone 18, address confirmation):
 * while the installation can send mail, a session whose address is not
 * confirmed gets 403 `email_not_confirmed`. Returns false after it
 * answered. Runs after the session check and before the body is parsed
 * (a route-level onRequest hook), so the refusal does not depend on the
 * body.
 */
export function requireConfirmedEmail(
  authService: AuthService,
  request: FastifyRequest,
  reply: FastifyReply,
): boolean {
  if (
    authService.emailConfirmation === "required" &&
    request.sessionIdentity?.emailConfirmed !== true
  ) {
    void reply
      .code(403)
      .send(errorResponseSchema.parse({ error: "email_not_confirmed" }));
    return false;
  }
  return true;
}

/** requireConfirmedEmail as a route's onRequest hook. */
export function confirmedEmailHook(authService: AuthService) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireConfirmedEmail(authService, request, reply)) {
      return reply;
    }
  };
}

const CONFIRMATION_LINK_INVALID = "confirmation_link_invalid";

/** The one failure of POST /v1/email-confirmation; it names nothing. */
function invalidLink(reply: FastifyReply) {
  return reply
    .code(400)
    .send(errorResponseSchema.parse({ error: CONFIRMATION_LINK_INVALID }));
}

/** The 403 of the two routes that create a workspace. */
export const EMAIL_NOT_CONFIRMED_DESCRIPTION =
  "Forbidden: email_not_confirmed (the installation sends mail and the " +
  "account's address is not confirmed yet)";

async function meResponse(
  db: Database,
  user: DomainUser,
  identity: SessionIdentity,
) {
  const memberships = await listMembershipsForUser(db, user.id);
  return meResponseSchema.parse({
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      // A language this version no longer speaks reads as unset.
      locale: isLocale(user.locale) ? user.locale : null,
      emailConfirmed: identity.emailConfirmed,
    },
    memberships,
  });
}

/**
 * Session-protected routes under /v1. The plugin scope encapsulates the
 * requireSession preHandler so public routes (health, /api/auth/*) are
 * unaffected.
 */
export function registerSessionRoutes(
  app: FastifyInstance,
  deps: SessionRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);

  void app.register(
    (scope, _opts, done) => {
      // onRequest: authentication precedes body validation.
      scope.addHook("onRequest", requireSession);

      scope.get(
        "/me",
        {
          schema: routeSchema({
            summary: "Current user and memberships",
            tags: ["session"],
            response: meResponseSchema,
          }),
        },
        async (request, reply) => {
          const identity = request.sessionIdentity!;
          const user = await findUserById(deps.db, identity.domainUserId);
          if (!user) {
            return unauthorized(reply);
          }
          return meResponse(deps.db, user, identity);
        },
      );

      scope.patch(
        "/me",
        {
          schema: routeSchema({
            summary: "Change the current user's language",
            tags: ["session"],
            body: updateMeRequestSchema,
            response: meResponseSchema,
          }),
        },
        async (request, reply) => {
          const identity = request.sessionIdentity!;
          const body = parseBody(updateMeRequestSchema, request, reply);
          if (!body) {
            return;
          }
          // Only the caller's own row: the id comes from the session.
          const user = await setUserLocale(
            deps.db,
            identity.domainUserId,
            body.locale,
          );
          if (!user) {
            return unauthorized(reply);
          }
          return meResponse(deps.db, user, identity);
        },
      );

      scope.post(
        "/bootstrap",
        {
          schema: routeSchema({
            summary: "Create the installation's first workspace",
            tags: ["session"],
            body: bootstrapRequestSchema,
            response: bootstrapResponseSchema,
            errors: [403, 409],
            errorDescriptions: {
              403: EMAIL_NOT_CONFIRMED_DESCRIPTION,
            },
          }),
          onRequest: confirmedEmailHook(deps.authService),
        },
        async (request, reply) => {
          const identity = request.sessionIdentity!;
          const parsed = bootstrapRequestSchema.safeParse(request.body);
          if (!parsed.success) {
            return reply
              .code(400)
              .send(errorResponseSchema.parse({ error: "invalid_request" }));
          }
          try {
            const workspaceId = await bootstrapWorkspace(deps.db, {
              name: parsed.data.workspaceName,
              ownerUserId: identity.domainUserId,
            });
            return bootstrapResponseSchema.parse({
              workspace: { id: workspaceId, name: parsed.data.workspaceName },
            });
          } catch (error) {
            if (hasSqlstate(error, BOOTSTRAP_CONFLICT_SQLSTATE)) {
              return reply.code(409).send(
                errorResponseSchema.parse({
                  error: "workspace_already_exists",
                }),
              );
            }
            throw error;
          }
        },
      );

      done();
    },
    { prefix: "/v1" },
  );

  // Public: the token is the credential. The web app's confirm page posts
  // it when the person presses the button; opening the link confirms
  // nothing. Every failure, a body that does not parse included, is one
  // answer that names no address.
  app.post(
    "/v1/email-confirmation",
    {
      schema: routeSchema({
        summary: "Confirm an account's address with the mailed link's token",
        tags: ["session"],
        body: confirmEmailRequestSchema,
        response: confirmEmailResponseSchema,
        errorDescriptions: {
          400:
            `Invalid request: ${CONFIRMATION_LINK_INVALID} (a wrong, ` +
            "expired or used link, or an address confirmed already; one " +
            "answer for all)",
        },
        public: true,
      }),
      // Every answer, a failure included, is kept out of caches.
      onRequest: async (_request, reply) => {
        reply.header("cache-control", "no-store");
      },
      // A body that does not validate gets the route's one answer, not the
      // generic validation error.
      attachValidation: true,
      // Nor does a body that is not JSON at all: and its parser error,
      // which may quote the body (the token), is not logged. Every other
      // error takes the app's own handler.
      errorHandler: (error, request, reply) => {
        if (error.statusCode === 400) {
          return invalidLink(reply);
        }
        return app.errorHandler(error, request, reply);
      },
    },
    async (request, reply) => {
      const parsed = confirmEmailRequestSchema.safeParse(request.body);
      const result =
        request.validationError || !parsed.success
          ? null
          : await deps.authService.confirmEmail(
              parsed.data.token,
              request.headers,
            );
      if (!result) {
        return invalidLink(reply);
      }
      return confirmEmailResponseSchema.parse(result);
    },
  );
}
