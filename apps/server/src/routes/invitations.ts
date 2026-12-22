import type { FastifyInstance } from "fastify";
import { z } from "zod";

import {
  acceptInvitationResponseSchema,
  createInvitationRequestSchema,
  invitationListResponseSchema,
  invitationPreviewResponseSchema,
  invitationResponseSchema,
  workspaceRoleSchema,
} from "@netrics/contracts";
import {
  AcceptInvitationFailure,
  acceptInvitationConfirming,
  createInvitation,
  findUserByEmail,
  findUserById,
  findWorkspace,
  insertAuditEvent,
  listMembers,
  listOpenInvitations,
  listOpenInvitationsFor,
  lockInvitationAddress,
  previewInvitation,
  revokeInvitation,
  withWorkspace,
  type Database,
  type Invitation,
  rethrowWorkspaceGone,
} from "@netrics/database";
import { can, canManageMember, type WorkspaceRole } from "@netrics/domain";

import type { AuthService } from "../auth/index.js";
import { INVITATION_TTL_MS } from "../link-lifetimes.js";
import { invitationEmailLocale } from "../mail/locale.js";
import type { Mailer } from "../mail/mailer.js";
import { generateToken, hashToken } from "../tokens.js";
import { parseBody, resolveAccess, sendError } from "./access.js";
import { routeSchema } from "./openapi.js";
import { createRequireSession } from "./session.js";

export interface InvitationRouteDeps {
  authService: AuthService;
  db: Database;
  mailer: Mailer;
  /** Public web origin; invitation links point to <webOrigin>/invite/<token>. */
  webOrigin: string;
  /** NETRICS_DEFAULT_LOCALE, for the invitation's language. */
  defaultLocale: string | null;
}

const invitationParamsSchema = z.object({ invitationId: z.uuid() });

/**
 * Who may revoke an open invitation: one who may grant its role (only
 * owners manage invitations that grant the owner role). The one rule for
 * DELETE and for an invitation that replaces an open one (inviting the
 * same address again revokes the earlier link).
 */
function mayRevokeInvitation(
  actor: WorkspaceRole,
  invitationRole: WorkspaceRole,
): boolean {
  return canManageMember(actor, invitationRole, "add");
}
// Tokens are 43-char base64url strings; bound the input before hashing.
const tokenParamsSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
});

function toInvitation(invitation: Invitation) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: workspaceRoleSchema.parse(invitation.role),
    delivery: invitation.delivery,
    invitedByName: invitation.invitedByName,
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
  };
}

const ACCEPT_FAILURE_STATUS: Record<AcceptInvitationFailure["reason"], number> =
  {
    invitation_not_found: 404,
    invitation_revoked: 410,
    invitation_used: 410,
    invitation_expired: 410,
    invitation_email_mismatch: 403,
  };

/**
 * Workspace invitations. Admins create, list and revoke them; the invitee
 * previews (public, token only) and accepts (signed in, matching email).
 */
export function registerInvitationRoutes(
  app: FastifyInstance,
  deps: InvitationRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);

  void app.register(
    (scope, _opts, done) => {
      // Public: the token is the credential. Reveals only what the invite
      // page shows (workspace name, invited address, role, status).
      scope.get(
        "/invitations/:token",
        {
          schema: routeSchema({
            summary: "Preview an invitation (token holder)",
            tags: ["invitations"],
            response: invitationPreviewResponseSchema,
            errors: [404],
            public: true,
          }),
        },
        async (request, reply) => {
          const params = tokenParamsSchema.safeParse(request.params);
          const preview = params.success
            ? await previewInvitation(deps.db, hashToken(params.data.token))
            : null;
          if (!preview) {
            return sendError(reply, 404, "invitation_not_found");
          }
          return invitationPreviewResponseSchema.parse({
            workspaceName: preview.workspaceName,
            email: preview.email,
            role: preview.role,
            status: preview.status,
            expiresAt: preview.expiresAt.toISOString(),
          });
        },
      );

      done();
    },
    { prefix: "/v1" },
  );

  void app.register(
    (scope, _opts, done) => {
      // onRequest: authentication precedes body validation.
      scope.addHook("onRequest", requireSession);

      scope.post(
        "/workspaces/:workspaceId/invitations",
        {
          schema: routeSchema({
            summary: "Invite someone by email",
            tags: ["invitations"],
            body: createInvitationRequestSchema,
            response: invitationResponseSchema,
            errors: [403, 404, 409, 502],
            errorDescriptions: {
              403:
                "Forbidden: forbidden (the caller may not invite, or not " +
                "with this role), or invitation_not_replaceable (the " +
                "address has an open invitation the caller may not revoke; " +
                "inviting an address again replaces its open invitation)",
            },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "members:add")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(createInvitationRequestSchema, request, reply);
          if (!body) {
            return;
          }
          if (!canManageMember(access.role, body.role, "add")) {
            return sendError(reply, 403, "forbidden");
          }
          const email = body.email.toLowerCase();
          const token = generateToken();
          const delivery = deps.mailer.delivers ? "email" : "manual";

          const created = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              // Membership is visible to admins anyway, so saying so leaks
              // nothing about other workspaces or the installation.
              const members = await listMembers(tx, access.workspaceId);
              if (members.some((m) => m.email.toLowerCase() === email)) {
                return "member" as const;
              }
              // Inviting an address again replaces its open invitation (the
              // earlier link stops working): a revoke, so only by one who
              // may revoke it (DELETE's rule), and audited as one. Held per
              // address, so two replacements at once see each other.
              await lockInvitationAddress(tx, access.workspaceId, email);
              const replaced = await listOpenInvitationsFor(
                tx,
                access.workspaceId,
                email,
              );
              // The caller may list them (members:add): naming the refusal
              // tells nothing it could not read.
              if (
                replaced.some(
                  (open) =>
                    !mayRevokeInvitation(
                      access.role,
                      workspaceRoleSchema.parse(open.role),
                    ),
                )
              ) {
                return "not_replaceable" as const;
              }
              for (const open of replaced) {
                // Revoked meanwhile by another request (a DELETE): that
                // one audits it, not this.
                const revoked = await revokeInvitation(
                  tx,
                  access.workspaceId,
                  open.id,
                );
                if (!revoked) continue;
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "invitation.revoked",
                  target: open.id,
                  metadata: {
                    email: open.email,
                    role: open.role,
                    reason: "replaced",
                  },
                });
              }
              const invitation = await createInvitation(tx, {
                workspaceId: access.workspaceId,
                email,
                role: body.role,
                tokenHash: hashToken(token),
                delivery,
                invitedByUserId: access.callerId,
                expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
              });
              await insertAuditEvent(tx, {
                workspaceId: access.workspaceId,
                actorUserId: access.callerId,
                action: "invitation.created",
                target: invitation.id,
                metadata: {
                  email,
                  role: body.role,
                  delivery,
                  ...(replaced.length > 0
                    ? { replaces: replaced.map((open) => open.id) }
                    : {}),
                },
              });
              const workspace = await findWorkspace(tx, access.workspaceId);
              return { invitation, workspaceName: workspace!.name };
            },
          );
          if (created === "member") {
            return sendError(reply, 409, "membership_exists");
          }
          if (created === "not_replaceable") {
            return sendError(reply, 403, "invitation_not_replaceable");
          }

          const inviteUrl = new URL(
            `/invite/${token}`,
            deps.webOrigin,
          ).toString();
          if (delivery === "email") {
            const inviter = await findUserById(deps.db, access.callerId);
            // An installation-level lookup by address: the email goes to
            // that address anyway, and only its language is used.
            const recipient = await findUserByEmail(deps.db, email);
            try {
              await deps.mailer.sendInvitationEmail({
                to: email,
                url: inviteUrl,
                workspaceName: created.workspaceName,
                inviterName: inviter?.displayName ?? null,
                locale: invitationEmailLocale({
                  recipientLocale: recipient?.locale,
                  inviterLocale: inviter?.locale,
                  defaultLocale: deps.defaultLocale,
                  inviterAcceptLanguage: request.headers["accept-language"],
                }),
              });
            } catch (caught) {
              rethrowWorkspaceGone(caught);
              // The invitation stays open; inviting again sends a new link.
              return sendError(reply, 502, "email_delivery_failed");
            }
          }
          return invitationResponseSchema.parse({
            invitation: toInvitation(created.invitation),
            inviteUrl: delivery === "manual" ? inviteUrl : null,
          });
        },
      );

      scope.get(
        "/workspaces/:workspaceId/invitations",
        {
          schema: routeSchema({
            summary: "List open invitations",
            tags: ["invitations"],
            response: invitationListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "members:add")) {
            return sendError(reply, 403, "forbidden");
          }
          const invitations = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => listOpenInvitations(tx, access.workspaceId),
          );
          return invitationListResponseSchema.parse({
            invitations: invitations.map(toInvitation),
          });
        },
      );

      scope.delete(
        "/workspaces/:workspaceId/invitations/:invitationId",
        {
          schema: routeSchema({
            summary: "Revoke an invitation",
            tags: ["invitations"],
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const params = invitationParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "invitation_not_found");
          }
          if (!can(access.role, "members:add")) {
            return sendError(reply, 403, "forbidden");
          }
          const result = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const open = await listOpenInvitations(tx, access.workspaceId);
              const target = open.find(
                (i) => i.id === params.data.invitationId,
              );
              if (!target) {
                return "not_found" as const;
              }
              // Only owners may manage invitations that grant the owner role.
              const role = workspaceRoleSchema.parse(target.role);
              if (!mayRevokeInvitation(access.role, role)) {
                return "forbidden" as const;
              }
              // Revoked or replaced meanwhile by another request: nothing
              // was revoked here, so nothing is audited, and the answer is
              // the one for an invitation that is no longer open.
              const revoked = await revokeInvitation(
                tx,
                access.workspaceId,
                target.id,
              );
              if (!revoked) return "not_found" as const;
              await insertAuditEvent(tx, {
                workspaceId: access.workspaceId,
                actorUserId: access.callerId,
                action: "invitation.revoked",
                target: target.id,
                metadata: { email: target.email, role: target.role },
              });
              return "revoked" as const;
            },
          );
          if (result === "not_found") {
            return sendError(reply, 404, "invitation_not_found");
          }
          if (result === "forbidden") {
            return sendError(reply, 403, "forbidden");
          }
          return reply.code(204).send();
        },
      );

      scope.post(
        "/invitations/:token/accept",
        {
          schema: routeSchema({
            summary: "Accept an invitation",
            tags: ["invitations"],
            response: acceptInvitationResponseSchema,
            errors: [403, 404, 410],
          }),
        },
        async (request, reply) => {
          const params = tokenParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "invitation_not_found");
          }
          try {
            // An emailed invitation also confirms the account's address in
            // the same transaction: holding the mailed link proves the
            // mailbox it was sent to, which the accept checks is the
            // account's own.
            const identity = request.sessionIdentity!;
            const workspaceId = await acceptInvitationConfirming(
              deps.db,
              hashToken(params.data.token),
              {
                userId: identity.domainUserId,
                authUserId: identity.authUserId,
              },
            );
            return acceptInvitationResponseSchema.parse({ workspaceId });
          } catch (error) {
            if (error instanceof AcceptInvitationFailure) {
              return sendError(
                reply,
                ACCEPT_FAILURE_STATUS[error.reason],
                error.reason,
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
}
