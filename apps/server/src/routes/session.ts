import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  bootstrapRequestSchema,
  bootstrapResponseSchema,
  changeEmailRequestSchema,
  confirmEmailRequestSchema,
  confirmEmailResponseSchema,
  errorResponseSchema,
  meResponseSchema,
  updateMeRequestSchema,
} from "@netrics/contracts";
import {
  BOOTSTRAP_CONFLICT_SQLSTATE,
  bootstrapWorkspace,
  changeUnconfirmedEmail,
  findUserById,
  hasSqlstate,
  listMembershipsForUser,
  rethrowWorkspaceGone,
  setUserLocale,
  takeEmailSend,
  type Database,
  type DomainUser,
} from "@netrics/database";
import { isLocale } from "@netrics/domain";

import {
  EMAIL_CHANGE_LIMIT,
  EMAIL_CONFIRMATION_RATE_LIMIT,
  EMAIL_SEND_LIMIT,
  EMAIL_SENDS_KEPT_MS,
} from "../auth/email-budget.js";
import {
  EmailDeliveryError,
  readNewEmail,
} from "../auth/email-confirmation.js";
import type { AuthService, SessionIdentity } from "../auth/index.js";
import { parseBody, sendError } from "./access.js";
import { createDeviceRateLimiter } from "./device-rate-limit.js";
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

/** One budget for mails to an unproven address (auth/email-budget.ts). */
function takeSend(
  deps: SessionRouteDeps,
  request: FastifyRequest,
  kind: "send" | "change",
) {
  return takeEmailSend(deps.db, {
    userId: request.sessionIdentity!.domainUserId,
    kind,
    // Resolved from the socket, trusted proxy hops or the frontend's
    // forwarded address behind a valid proxy secret; never a header the
    // client controls (client-address.ts).
    clientAddress: request.clientIp,
    now: new Date(),
    sendLimit: EMAIL_SEND_LIMIT,
    changeLimit: EMAIL_CHANGE_LIMIT,
    keepMs: EMAIL_SENDS_KEPT_MS,
  });
}

/**
 * Mails the session's own address a confirmation link. False after it
 * answered 502 `email_delivery_failed` (the mailer threw); other errors
 * reach the app's handler.
 */
async function sendConfirmationOr502(
  authService: AuthService,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<"sent" | "already_confirmed" | "signed_out" | null> {
  try {
    return await authService.sendConfirmation(request.headers);
  } catch (error) {
    rethrowWorkspaceGone(error);
    if (!(error instanceof EmailDeliveryError)) {
      throw error;
    }
    void sendError(reply, 502, "email_delivery_failed");
    return null;
  }
}

const EMAIL_UNUSABLE = "email_unusable";

/** The one 400 of PATCH /v1/me/email: no address, or one that is taken. */
function emailUnusable(reply: FastifyReply) {
  return sendError(reply, 400, EMAIL_UNUSABLE);
}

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

      // Resend: the link goes to the session's own address, never one the
      // caller names (a body is ignored). A confirmed account and an
      // installation without mail get the same 204, and nothing is sent or
      // counted.
      scope.post(
        "/me/email-confirmation",
        {
          schema: routeSchema({
            summary: "Send the address confirmation link again",
            tags: ["session"],
            errors: [429, 502],
            errorDescriptions: {
              429:
                "Too many requests: email_send_limit (5 confirmation mails " +
                "in 15 minutes per account and per client address)",
              502:
                "Upstream failure: email_delivery_failed (the mail was not " +
                "delivered; the send still counts)",
            },
          }),
        },
        async (request, reply) => {
          const identity = request.sessionIdentity!;
          if (
            deps.authService.emailConfirmation !== "required" ||
            identity.emailConfirmed
          ) {
            return reply.code(204).send();
          }
          const refusal = await takeSend(deps, request, "send");
          if (refusal) {
            return sendError(reply, 429, refusal);
          }
          const sent = await sendConfirmationOr502(
            deps.authService,
            request,
            reply,
          );
          if (sent === null) {
            return reply;
          }
          if (sent === "signed_out") {
            return unauthorized(reply);
          }
          return reply.code(204).send();
        },
      );

      // Change a mistyped address of an unconfirmed account, then mail the
      // new one a link. The order is fixed, because it is what makes the
      // limits hold: session; gate; confirmed (both in onRequest, before
      // the body is read); the address; the budget, which every attempt
      // that reaches it counts, also one then refused as taken (so an
      // account learns whether an address has an account at most 3 times
      // in 24 hours); the change; the mail.
      scope.patch(
        "/me/email",
        {
          schema: routeSchema({
            summary: "Change the address of an unconfirmed account",
            tags: ["session"],
            body: changeEmailRequestSchema,
            response: meResponseSchema,
            errors: [403, 429, 502],
            errorDescriptions: {
              400:
                `Invalid request: ${EMAIL_UNUSABLE} (not an address, the ` +
                "account's own address, or one that has an account; one " +
                "answer for all)",
              403:
                "Forbidden: email_confirmation_off (the installation sends " +
                "no mail) or email_already_confirmed",
              429:
                "Too many requests: email_change_limit (3 changes in 24 " +
                "hours per account) or email_send_limit",
              502:
                "Upstream failure: email_delivery_failed (the address is " +
                "changed; the mail to it was not delivered)",
            },
          }),
          onRequest: async (request, reply) => {
            if (deps.authService.emailConfirmation !== "required") {
              return sendError(reply, 403, "email_confirmation_off");
            }
            if (request.sessionIdentity?.emailConfirmed !== false) {
              return sendError(reply, 403, "email_already_confirmed");
            }
          },
          // Every body that is not an address gets the one answer, a body
          // that is no JSON included (its parser error, which may quote
          // the body, is not logged). Other errors take the app's handler.
          attachValidation: true,
          errorHandler: (error, request, reply) => {
            if (error.statusCode === 400) {
              return emailUnusable(reply);
            }
            return app.errorHandler(error, request, reply);
          },
        },
        async (request, reply) => {
          const identity = request.sessionIdentity!;
          const parsed = request.validationError
            ? null
            : changeEmailRequestSchema.safeParse(request.body);
          const email = parsed?.success
            ? readNewEmail(parsed.data.email)
            : null;
          if (email === null || email === identity.email) {
            return emailUnusable(reply);
          }
          const refusal = await takeSend(deps, request, "change");
          if (refusal) {
            return sendError(reply, 429, refusal);
          }
          const outcome = await changeUnconfirmedEmail(deps.db, {
            userId: identity.domainUserId,
            authUserId: identity.authUserId,
            email,
          });
          if (outcome === "unusable") {
            return emailUnusable(reply);
          }
          if (outcome === "confirmed") {
            return sendError(reply, 403, "email_already_confirmed");
          }
          const sent = await sendConfirmationOr502(
            deps.authService,
            request,
            reply,
          );
          if (sent === null) {
            return reply;
          }
          if (sent === "signed_out") {
            return unauthorized(reply);
          }
          const user = await findUserById(deps.db, identity.domainUserId);
          if (!user) {
            return unauthorized(reply);
          }
          return meResponse(deps.db, user, identity);
        },
      );

      done();
    },
    { prefix: "/v1" },
  );

  // Public: the token is the credential. The web app's confirm page posts
  // it when the person presses the button; opening the link confirms
  // nothing. Every failure, a body that does not parse included, is one
  // answer that names no address. Past its limit per client address it
  // answers 429 rate_limited, which names no address either.
  const confirmationLimiter = createDeviceRateLimiter(
    EMAIL_CONFIRMATION_RATE_LIMIT,
  );
  app.post(
    "/v1/email-confirmation",
    {
      schema: routeSchema({
        summary: "Confirm an account's address with the mailed link's token",
        tags: ["session"],
        body: confirmEmailRequestSchema,
        response: confirmEmailResponseSchema,
        errors: [429],
        errorDescriptions: {
          400:
            `Invalid request: ${CONFIRMATION_LINK_INVALID} (a wrong, ` +
            "expired or used link, or an address confirmed already; one " +
            "answer for all)",
          429:
            "Too many requests: rate_limited (too many confirmations from " +
            "this client address; Retry-After says when to try again)",
        },
        public: true,
      }),
      // Every answer, a failure included, is kept out of caches. The limit
      // comes before the body is read, so a body that does not parse counts.
      onRequest: async (request, reply) => {
        reply.header("cache-control", "no-store");
        const limited = confirmationLimiter(request.clientIp);
        if (!limited.ok) {
          void reply.header("retry-after", String(limited.retryAfterSeconds));
          return sendError(reply, 429, "rate_limited");
        }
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
