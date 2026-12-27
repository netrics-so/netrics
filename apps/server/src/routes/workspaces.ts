import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  activeProjectResponseSchema,
  addDemoContentResponseSchema,
  auditEventListResponseSchema,
  createProjectRequestSchema,
  createWorkspaceRequestSchema,
  createWorkspaceResponseSchema,
  deleteWorkspaceRequestSchema,
  IDEMPOTENCY_KEY_REUSED,
  idempotencyKeyHeadersSchema,
  memberListResponseSchema,
  memberResponseSchema,
  projectListResponseSchema,
  projectResponseSchema,
  renameProjectRequestSchema,
  renameWorkspaceRequestSchema,
  setActiveProjectRequestSchema,
  updateMemberRoleRequestSchema,
  workspaceListResponseSchema,
  workspaceResponseSchema,
  workspaceRoleSchema,
} from "@netrics/contracts";
import {
  claimIdempotencyKey,
  createProject,
  createWorkspaceWithKey,
  createWorkspaceWithOwner,
  deleteMembership,
  deleteProject,
  deleteWorkspace,
  findMembership,
  findProject,
  findWorkspace,
  insertAuditEvent,
  isLastOwnerError,
  isDeletionOutOfTime,
  isLastWorkspaceError,
  isIdempotencyKeyReused,
  listAuditEvents,
  listMembers,
  listMembershipsForUser,
  listProjects,
  recordIdempotencyKey,
  renameProject,
  requestFingerprint,
  updateWorkspace,
  setActiveProject,
  setProjectArchived,
  updateMembershipRole,
  withWorkspace,
  type Database,
  type DeleteWorkspaceOutcome,
  type MemberDetails,
  type Project,
  type Workspace,
  rethrowWorkspaceGone,
} from "@netrics/database";
import {
  can,
  canManageMember,
  isLocale,
  isValidTimeZone,
} from "@netrics/domain";

import type { AuthService } from "../auth/index.js";
import { conversionOptions } from "../metrics/query.js";
import type { DemoContent } from "../onboarding.js";
import {
  createWorkspaceDeletionGate,
  DELETION_GATE_BUSY,
  type WorkspaceDeletionGate,
} from "../workspaces/deletion-gate.js";
import { parseBody, resolveAccess, sendError } from "./access.js";
import { routeSchema } from "./openapi.js";
import {
  confirmedEmailHook,
  createRequireSession,
  EMAIL_NOT_CONFIRMED_DESCRIPTION,
} from "./session.js";

export interface WorkspaceRouteDeps {
  authService: AuthService;
  db: Database;
  /** Demo connection and dashboard for new workspaces (#51). */
  demoContent?: DemoContent;
  /** NETRICS_EXCHANGE_RATES: whether a display currency can be set (#191). */
  exchangeRates?: boolean;
  /** One deletion at a time in this process (#855); tests pass their own. */
  deletionGate?: WorkspaceDeletionGate;
}

const memberParamsSchema = z.object({ userId: z.uuid() });
const projectParamsSchema = z.object({ projectId: z.uuid() });

const KEY_REUSED_DESCRIPTION =
  "Unprocessable: idempotency_key_reused (the Idempotency-Key was used for a request with another body)";
const WORKSPACE_REPEAT_GONE =
  "Not found: workspace_not_found (a repeat under an Idempotency-Key whose workspace was deleted since, or which the caller left)";

/**
 * The Idempotency-Key of a create (#1363, #1370), validated by the route
 * schema (idempotencyKeyHeadersSchema): a UUID, or undefined without one.
 * Never logged.
 */
function idempotencyKeyOf(request: FastifyRequest): string | undefined {
  const value = request.headers["idempotency-key"];
  return typeof value === "string" ? value : undefined;
}

/**
 * Deletes a workspace within one deadline (#855). The request waits, in
 * this order, for the process's deletion gate (one deletion at a time, so
 * a burst does not use up the pool), for a connection of the pool, and in
 * delete_workspace() for the installation's deletion lock, the workspace's
 * fence and row locks. The gate fixes the deadline on arrival. Until the
 * transaction has a connection the request is answered at the deadline
 * (DELETION_GATE_BUSY); from then on the database holds the deadline as an
 * instant on its own clock, starts nothing after it and is cut off by
 * statement_timeout (an error, isDeletionOutOfTime). So the answer comes
 * by the deadline plus the round trips of the two statements that fix the
 * instant and call the function (see deleteWorkspace), and a request
 * answered "busy" deletes nothing, then or later.
 */
function deleteWithinDeadline(
  gate: WorkspaceDeletionGate,
  db: Database,
  ctx: { workspaceId: string; userId: string },
  name: string,
): Promise<DeleteWorkspaceOutcome | typeof DELETION_GATE_BUSY> {
  return new Promise((resolve, reject) => {
    void gate
      .run(async (deadline) => {
        // postgres.js has no limit on the wait for a pooled connection, so
        // the wait is given up here: the request is answered at the
        // deadline, and the transaction, when its turn comes, finds itself
        // abandoned and does nothing. The gate stays held until then, so
        // at most one such transaction of this process is ever queued.
        let started = false;
        let abandoned = false;
        const timer = setTimeout(
          () => {
            if (started) return;
            abandoned = true;
            resolve(DELETION_GATE_BUSY);
          },
          Math.max(0, deadline.remainingMs()),
        );
        try {
          // No fence of its own: delete_workspace() takes it exclusively.
          // Read committed by name, whatever the role or database defaults
          // to: the function counts the caller's other workspaces after
          // waiting for another deletion and refuses a transaction whose
          // snapshot could predate it.
          return await withWorkspace(
            db,
            ctx,
            async (tx) => {
              // With a connection, right before the call: what is left now.
              const remainingMs = deadline.remainingMs();
              if (abandoned || remainingMs < 1) return DELETION_GATE_BUSY;
              started = true;
              return deleteWorkspace(tx, name, { remainingMs });
            },
            { fence: "none", isolationLevel: "read committed" },
          );
        } finally {
          clearTimeout(timer);
        }
      })
      // After an abandoned request was answered these settle nothing.
      .then(resolve, reject);
  });
}

function toWorkspace(workspace: Workspace) {
  return {
    id: workspace.id,
    name: workspace.name,
    timeZone: workspace.timeZone,
    displayCurrency: workspace.displayCurrency,
    screenLocale: isLocale(workspace.screenLocale)
      ? workspace.screenLocale
      : null,
    createdAt: workspace.createdAt.toISOString(),
  };
}

function toMember(member: MemberDetails) {
  return {
    id: member.id,
    userId: member.userId,
    email: member.email,
    displayName: member.displayName,
    role: member.role,
    createdAt: member.createdAt.toISOString(),
  };
}

function toProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    archivedAt: project.archivedAt?.toISOString() ?? null,
    createdAt: project.createdAt.toISOString(),
  };
}

export function registerWorkspaceRoutes(
  app: FastifyInstance,
  deps: WorkspaceRouteDeps,
): void {
  const requireSession = createRequireSession(deps.authService);
  const deletionGate = deps.deletionGate ?? createWorkspaceDeletionGate();

  /**
   * A repeat of a keyed workspace create (#1363): the first result read
   * again, with the same status. A workspace deleted since answers like
   * an unknown one (the fence in withWorkspace), as does one the caller
   * has left. With the demo asked for, the demo is added as the first
   * request does it: one demo per workspace, so this answers the demo the
   * first request added or is adding (the demo lock), and adds it when
   * the first request ended between its workspace and its demo.
   */
  async function repeatWorkspaceCreate(
    request: FastifyRequest,
    reply: FastifyReply,
    workspaceId: string,
    callerId: string,
    withDemo: boolean,
  ) {
    const workspace = await withWorkspace(
      deps.db,
      { workspaceId, userId: callerId },
      async (tx) =>
        (await findMembership(tx, workspaceId, callerId))
          ? findWorkspace(tx, workspaceId)
          : null,
    );
    if (!workspace) {
      return sendError(reply, 404, "workspace_not_found");
    }
    return createWorkspaceResponseSchema.parse({
      workspace: toWorkspace(workspace),
      demoDashboardId: withDemo
        ? await addDemo(request, workspaceId, callerId)
        : null,
    });
  }

  /**
   * The demo of a new workspace (#51): its dashboard's id, or null. A
   * bonus that must not fail the creation, so a failure is logged only.
   */
  async function addDemo(
    request: FastifyRequest,
    workspaceId: string,
    callerId: string,
  ): Promise<string | null> {
    if (!deps.demoContent) return null;
    try {
      return await deps.demoContent.add({ workspaceId, callerId });
    } catch (error) {
      rethrowWorkspaceGone(error);
      request.log.error({ err: error, workspaceId }, "demo content failed");
      return null;
    }
  }

  void app.register(
    (scope, _opts, done) => {
      // onRequest: authentication precedes body validation.
      scope.addHook("onRequest", requireSession);

      // Archive and unarchive (#572): a reversible metadata change, gated
      // like rename. Archiving an archived project keeps its first
      // archivedAt; unarchiving an active project keeps it unarchived.
      const setArchived = async (
        request: FastifyRequest,
        reply: FastifyReply,
        archived: boolean,
      ) => {
        const access = await resolveAccess(deps.db, request, reply);
        if (!access) {
          return;
        }
        const params = projectParamsSchema.safeParse(request.params);
        if (!params.success) {
          return sendError(reply, 404, "project_not_found");
        }
        if (!can(access.role, "projects:rename")) {
          return sendError(reply, 403, "forbidden");
        }
        const project = await withWorkspace(
          deps.db,
          { workspaceId: access.workspaceId, userId: access.callerId },
          async (tx) => {
            const updated = await setProjectArchived(tx, {
              workspaceId: access.workspaceId,
              projectId: params.data.projectId,
              archived,
              now: new Date(),
            });
            if (!updated) {
              return null;
            }
            // Only a state flip is audited; a repeated call changes nothing.
            if (updated.changed)
              await insertAuditEvent(tx, {
                workspaceId: access.workspaceId,
                actorUserId: access.callerId,
                action: archived ? "project.archived" : "project.unarchived",
                target: updated.id,
                metadata: { name: updated.name },
              });
            return updated;
          },
        );
        if (!project) {
          return sendError(reply, 404, "project_not_found");
        }
        return projectResponseSchema.parse({ project: toProject(project) });
      };

      scope.post(
        "/workspaces",
        {
          schema: routeSchema({
            summary: "Create a workspace",
            tags: ["workspaces"],
            body: createWorkspaceRequestSchema,
            headers: idempotencyKeyHeadersSchema,
            response: createWorkspaceResponseSchema,
            errors: [403, 404, 422],
            errorDescriptions: {
              403: EMAIL_NOT_CONFIRMED_DESCRIPTION,
              404: WORKSPACE_REPEAT_GONE,
              422: KEY_REUSED_DESCRIPTION,
            },
          }),
          // Before the body is parsed: the refusal does not depend on it.
          onRequest: confirmedEmailHook(deps.authService),
        },
        async (request, reply) => {
          const body = parseBody(createWorkspaceRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const callerId = request.sessionIdentity!.domainUserId;
          const input = {
            name: body.name,
            ownerUserId: callerId,
            // The creator's zone when it is a valid IANA name, else the
            // default UTC (#736).
            ...(body.timeZone && isValidTimeZone(body.timeZone)
              ? { timeZone: body.timeZone }
              : {}),
          };
          // Without a key, as before; with one (#1363), a repeat of the
          // same request answers the first result.
          const key = idempotencyKeyOf(request);
          let workspace: Workspace;
          if (key === undefined) {
            workspace = await createWorkspaceWithOwner(deps.db, input);
          } else {
            const outcome = await createWorkspaceWithKey(deps.db, input, {
              key,
              fingerprint: requestFingerprint(request.body),
            });
            if (outcome.kind === "reused") {
              return sendError(reply, 422, IDEMPOTENCY_KEY_REUSED);
            }
            if (outcome.kind === "repeat") {
              return repeatWorkspaceCreate(
                request,
                reply,
                outcome.resourceId,
                callerId,
                body.withDemo === true,
              );
            }
            workspace = outcome.value;
          }
          // The workspace exists either way; demo content is a bonus that
          // must not fail its creation.
          return createWorkspaceResponseSchema.parse({
            workspace: toWorkspace(workspace),
            demoDashboardId: body.withDemo
              ? await addDemo(request, workspace.id, callerId)
              : null,
          });
        },
      );

      // First-run onboarding (#308): "Skip, use demo data" on a workspace
      // created without the demo. Same content and rules as `withDemo`; the
      // services check the caller's membership again under RLS.
      scope.post(
        "/workspaces/:workspaceId/demo",
        {
          schema: routeSchema({
            summary: "Add the demo connection and a sample dashboard",
            tags: ["workspaces"],
            response: addDemoContentResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (
            !can(access.role, "connections:create") ||
            !can(access.role, "dashboards:create")
          ) {
            return sendError(reply, 403, "forbidden");
          }
          // One demo per workspace (#1397): with one there, its dashboard.
          let demoDashboardId: string | null = null;
          if (deps.demoContent) {
            try {
              demoDashboardId = await deps.demoContent.add({
                workspaceId: access.workspaceId,
                callerId: access.callerId,
              });
            } catch (error) {
              rethrowWorkspaceGone(error);
              request.log.error(
                { err: error, workspaceId: access.workspaceId },
                "demo content failed",
              );
            }
          }
          return addDemoContentResponseSchema.parse({ demoDashboardId });
        },
      );

      scope.get(
        "/workspaces",
        {
          schema: routeSchema({
            summary: "List the caller's workspaces",
            tags: ["workspaces"],
            response: workspaceListResponseSchema,
          }),
        },
        async (request) => {
          const callerId = request.sessionIdentity!.domainUserId;
          const memberships = await listMembershipsForUser(deps.db, callerId);
          return workspaceListResponseSchema.parse({
            workspaces: memberships.map((membership) => ({
              id: membership.workspaceId,
              name: membership.workspaceName,
              role: membership.role,
              activeProjectId: membership.activeProjectId,
            })),
          });
        },
      );

      scope.get(
        "/workspaces/:workspaceId",
        {
          schema: routeSchema({
            summary: "Get a workspace",
            tags: ["workspaces"],
            response: workspaceResponseSchema,
            errors: [404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const workspace = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => findWorkspace(tx, access.workspaceId),
          );
          if (!workspace) {
            return sendError(reply, 404, "workspace_not_found");
          }
          return workspaceResponseSchema.parse({
            workspace: toWorkspace(workspace),
          });
        },
      );

      scope.patch(
        "/workspaces/:workspaceId",
        {
          schema: routeSchema({
            summary:
              "Rename a workspace, or change its time zone, display currency or screen language",
            tags: ["workspaces"],
            body: renameWorkspaceRequestSchema,
            response: workspaceResponseSchema,
            errors: [400, 403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "workspace:rename")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(renameWorkspaceRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const displayCurrency = body.displayCurrency;
          const outcome = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (
              tx,
            ): Promise<{
              error?: 404 | "currency_conversion_off" | "currency_not_covered";
              workspace?: Workspace | null;
            }> => {
              const current = await findWorkspace(tx, access.workspaceId);
              if (!current) {
                return { error: 404 };
              }
              // EUR or a currency with ECB rates, on an instance that
              // fetches them (#191).
              if (displayCurrency) {
                if (!deps.exchangeRates) {
                  return { error: "currency_conversion_off" };
                }
                const options = await conversionOptions(tx, true);
                if (!options.currencies.includes(displayCurrency)) {
                  return { error: "currency_not_covered" };
                }
              }
              const updated = await updateWorkspace(tx, access.workspaceId, {
                ...(body.name !== undefined ? { name: body.name } : {}),
                ...(body.timeZone !== undefined
                  ? { timeZone: body.timeZone }
                  : {}),
                ...(displayCurrency !== undefined ? { displayCurrency } : {}),
                ...(body.screenLocale !== undefined
                  ? { screenLocale: body.screenLocale }
                  : {}),
              });
              if (body.name !== undefined) {
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "workspace.renamed",
                  target: access.workspaceId,
                  metadata: { oldName: current.name, newName: body.name },
                });
              }
              if (body.timeZone !== undefined) {
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "workspace.time_zone_changed",
                  target: access.workspaceId,
                  metadata: {
                    oldTimeZone: current.timeZone,
                    newTimeZone: body.timeZone,
                  },
                });
              }
              if (
                displayCurrency !== undefined &&
                displayCurrency !== current.displayCurrency
              ) {
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "workspace.display_currency_changed",
                  target: access.workspaceId,
                  metadata: {
                    oldDisplayCurrency: current.displayCurrency,
                    newDisplayCurrency: displayCurrency,
                  },
                });
              }
              if (
                body.screenLocale !== undefined &&
                body.screenLocale !== current.screenLocale
              ) {
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "workspace.screen_locale_changed",
                  target: access.workspaceId,
                  metadata: {
                    oldScreenLocale: current.screenLocale,
                    newScreenLocale: body.screenLocale,
                  },
                });
              }
              return { workspace: updated };
            },
          );
          if (outcome.error === 404) {
            return sendError(reply, 404, "workspace_not_found");
          }
          if (outcome.error) {
            return sendError(reply, 400, outcome.error);
          }
          const { workspace } = outcome;
          if (!workspace) {
            return sendError(reply, 404, "workspace_not_found");
          }
          return workspaceResponseSchema.parse({
            workspace: toWorkspace(workspace),
          });
        },
      );

      // Deleting a workspace (#839). Owners only; the typed name is checked
      // here and again by delete_workspace() under the workspace row lock,
      // with the caller's role. Afterwards the workspace has no members,
      // so every later request for it is a 404 like any unknown workspace.
      // The owner's only workspace is not deleted (#855): the database
      // decides that too, under a lock that puts deletions in one order.
      scope.post(
        "/workspaces/:workspaceId/delete",
        {
          schema: routeSchema({
            summary:
              "Delete a workspace and everything in it (409 workspace_last for the caller's only workspace)",
            tags: ["workspaces"],
            body: deleteWorkspaceRequestSchema,
            errors: [400, 403, 404, 409],
          }),
        },
        async (request, reply) => {
          // Without the fence: a request for a workspace that is being
          // deleted would wait for it on a connection, before the queue
          // below. The membership is one read; the database decides again.
          const access = await resolveAccess(deps.db, request, reply, {
            fence: false,
          });
          if (!access) {
            return;
          }
          if (!can(access.role, "workspace:delete")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(deleteWorkspaceRequestSchema, request, reply);
          if (!body) {
            return;
          }
          let outcome: Awaited<ReturnType<typeof deleteWithinDeadline>>;
          try {
            outcome = await deleteWithinDeadline(
              deletionGate,
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              body.name,
            );
          } catch (error) {
            // The deadline passed while the database waited for a lock
            // (work for the workspace, another deletion, a row a worker
            // holds) or was still working: nothing was deleted, try again.
            if (isDeletionOutOfTime(error)) {
              return sendError(reply, 409, "workspace_busy");
            }
            if (isLastWorkspaceError(error)) {
              return sendError(reply, 409, "workspace_last");
            }
            throw error;
          }
          if (outcome === DELETION_GATE_BUSY) {
            // The deadline passed before the deletion could start: other
            // deletions were still ahead, or no connection was free.
            return sendError(reply, 409, "workspace_busy");
          }
          if (outcome === "not_found") {
            return sendError(reply, 404, "workspace_not_found");
          }
          if (outcome === "forbidden") {
            return sendError(reply, 403, "forbidden");
          }
          if (outcome === "name_mismatch") {
            return sendError(reply, 400, "workspace_name_mismatch");
          }
          request.log.info(
            { workspaceId: access.workspaceId, userId: access.callerId },
            "workspace deleted; purge queued",
          );
          return reply.code(204).send();
        },
      );

      scope.get(
        "/workspaces/:workspaceId/members",
        {
          schema: routeSchema({
            summary: "List members",
            tags: ["members"],
            response: memberListResponseSchema,
            errors: [404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const members = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => listMembers(tx, access.workspaceId),
          );
          return memberListResponseSchema.parse({
            members: members.map(toMember),
          });
        },
      );

      // Members join through invitations (routes/invitations.ts): adding an
      // existing account directly by email would grant access without any
      // proof that the invitee controls that address.

      scope.patch(
        "/workspaces/:workspaceId/members/:userId",
        {
          schema: routeSchema({
            summary: "Change a member's role",
            tags: ["members"],
            body: updateMemberRoleRequestSchema,
            response: memberResponseSchema,
            errors: [403, 404, 409],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const params = memberParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "member_not_found");
          }
          const body = parseBody(updateMemberRoleRequestSchema, request, reply);
          if (!body) {
            return;
          }
          try {
            const membership = await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              async (tx) => {
                const target = await findMembership(
                  tx,
                  access.workspaceId,
                  params.data.userId,
                );
                if (!target) {
                  sendError(reply, 404, "member_not_found");
                  return null;
                }
                const targetRole = workspaceRoleSchema.parse(target.role);
                if (
                  !canManageMember(
                    access.role,
                    targetRole,
                    "change-role",
                    body.role,
                  )
                ) {
                  sendError(reply, 403, "forbidden");
                  return null;
                }
                const updated = await updateMembershipRole(tx, {
                  workspaceId: access.workspaceId,
                  userId: params.data.userId,
                  role: body.role,
                });
                if (!updated) {
                  sendError(reply, 404, "member_not_found");
                  return null;
                }
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "membership.role_changed",
                  target: params.data.userId,
                  metadata: { oldRole: targetRole, newRole: body.role },
                });
                return updated;
              },
            );
            if (!membership) {
              return;
            }
            const members = await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              (tx) => listMembers(tx, access.workspaceId),
            );
            const member = members.find((m) => m.userId === params.data.userId);
            if (!member) {
              return sendError(reply, 404, "member_not_found");
            }
            return memberResponseSchema.parse({ member: toMember(member) });
          } catch (error) {
            if (isLastOwnerError(error)) {
              return sendError(reply, 409, "last_owner");
            }
            throw error;
          }
        },
      );

      scope.delete(
        "/workspaces/:workspaceId/members/:userId",
        {
          schema: routeSchema({
            summary: "Remove a member (or leave)",
            tags: ["members"],
            errors: [403, 404, 409],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const params = memberParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "member_not_found");
          }
          const isSelf = params.data.userId === access.callerId;
          try {
            const removed = await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              async (tx) => {
                const target = await findMembership(
                  tx,
                  access.workspaceId,
                  params.data.userId,
                );
                if (!target) {
                  sendError(reply, 404, "member_not_found");
                  return false;
                }
                if (
                  !isSelf &&
                  !canManageMember(
                    access.role,
                    workspaceRoleSchema.parse(target.role),
                    "remove",
                  )
                ) {
                  sendError(reply, 403, "forbidden");
                  return false;
                }
                await deleteMembership(tx, {
                  workspaceId: access.workspaceId,
                  userId: params.data.userId,
                });
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "membership.removed",
                  target: params.data.userId,
                  metadata: { role: target.role, self: isSelf },
                });
                return true;
              },
            );
            if (!removed) {
              return;
            }
            return reply.code(204).send();
          } catch (error) {
            if (isLastOwnerError(error)) {
              return sendError(reply, 409, "last_owner");
            }
            throw error;
          }
        },
      );

      scope.patch(
        "/workspaces/:workspaceId/active-project",
        {
          schema: routeSchema({
            summary: "Set the caller's active project",
            tags: ["projects"],
            body: setActiveProjectRequestSchema,
            response: activeProjectResponseSchema,
            errors: [404, 409],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const body = parseBody(setActiveProjectRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const applied = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              // RLS scopes the lookup to this workspace, so a project id from
              // another workspace simply does not exist here.
              if (body.projectId !== null) {
                const project = await findProject(
                  tx,
                  access.workspaceId,
                  body.projectId,
                );
                if (!project) {
                  sendError(reply, 404, "project_not_found");
                  return false;
                }
                // An archived project cannot become the active one; the
                // caller unarchives it first.
                if (project.archivedAt !== null) {
                  sendError(reply, 409, "project_archived");
                  return false;
                }
              }
              await setActiveProject(tx, {
                workspaceId: access.workspaceId,
                userId: access.callerId,
                projectId: body.projectId,
              });
              return true;
            },
          );
          if (!applied) {
            return;
          }
          return activeProjectResponseSchema.parse({
            activeProjectId: body.projectId,
          });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/projects",
        {
          schema: routeSchema({
            summary: "Create a project",
            tags: ["projects"],
            body: createProjectRequestSchema,
            headers: idempotencyKeyHeadersSchema,
            response: projectResponseSchema,
            errors: [403, 404, 422],
            errorDescriptions: { 422: KEY_REUSED_DESCRIPTION },
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "projects:create")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(createProjectRequestSchema, request, reply);
          if (!body) {
            return;
          }
          // With an Idempotency-Key (#1370): claimed, the project made and
          // the key recorded in one transaction; a repeat answers the
          // first result (a project deleted since: 404).
          const key = idempotencyKeyOf(request);
          const keyInput =
            key === undefined
              ? null
              : {
                  key,
                  route: "projects.create" as const,
                  fingerprint: requestFingerprint(request.body),
                  userId: access.callerId,
                  workspaceId: access.workspaceId,
                };
          let outcome:
            { kind: "project"; project: Project | null } | { kind: "reused" };
          try {
            outcome = await withWorkspace(
              deps.db,
              { workspaceId: access.workspaceId, userId: access.callerId },
              async (tx) => {
                if (keyInput) {
                  const claim = await claimIdempotencyKey(tx, keyInput);
                  if (claim.kind === "reused") return claim;
                  if (claim.kind === "repeat") {
                    return {
                      kind: "project" as const,
                      project: await findProject(
                        tx,
                        access.workspaceId,
                        claim.resourceId,
                      ),
                    };
                  }
                }
                const created = await createProject(tx, {
                  workspaceId: access.workspaceId,
                  name: body.name,
                });
                await insertAuditEvent(tx, {
                  workspaceId: access.workspaceId,
                  actorUserId: access.callerId,
                  action: "project.created",
                  target: created.id,
                  metadata: { name: created.name },
                });
                if (keyInput) {
                  await recordIdempotencyKey(tx, {
                    ...keyInput,
                    resourceId: created.id,
                  });
                }
                return { kind: "project" as const, project: created };
              },
            );
          } catch (error) {
            rethrowWorkspaceGone(error);
            // The key was used for a project create in another workspace:
            // nothing of this one is committed.
            if (!isIdempotencyKeyReused(error)) throw error;
            outcome = { kind: "reused" };
          }
          if (outcome.kind === "reused") {
            return sendError(reply, 422, IDEMPOTENCY_KEY_REUSED);
          }
          if (!outcome.project) {
            return sendError(reply, 404, "project_not_found");
          }
          return projectResponseSchema.parse({
            project: toProject(outcome.project),
          });
        },
      );

      scope.get(
        "/workspaces/:workspaceId/projects",
        {
          schema: routeSchema({
            summary: "List projects",
            tags: ["projects"],
            response: projectListResponseSchema,
            errors: [404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const projects = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => listProjects(tx, access.workspaceId),
          );
          return projectListResponseSchema.parse({
            projects: projects.map(toProject),
          });
        },
      );

      scope.patch(
        "/workspaces/:workspaceId/projects/:projectId",
        {
          schema: routeSchema({
            summary: "Rename a project",
            tags: ["projects"],
            body: renameProjectRequestSchema,
            response: projectResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const params = projectParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "project_not_found");
          }
          if (!can(access.role, "projects:rename")) {
            return sendError(reply, 403, "forbidden");
          }
          const body = parseBody(renameProjectRequestSchema, request, reply);
          if (!body) {
            return;
          }
          const project = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const current = await findProject(
                tx,
                access.workspaceId,
                params.data.projectId,
              );
              if (!current) {
                sendError(reply, 404, "project_not_found");
                return null;
              }
              const renamed = await renameProject(tx, {
                workspaceId: access.workspaceId,
                projectId: params.data.projectId,
                name: body.name,
              });
              await insertAuditEvent(tx, {
                workspaceId: access.workspaceId,
                actorUserId: access.callerId,
                action: "project.renamed",
                target: params.data.projectId,
                metadata: { oldName: current.name, newName: body.name },
              });
              return renamed;
            },
          );
          if (!project) {
            return;
          }
          return projectResponseSchema.parse({ project: toProject(project) });
        },
      );

      scope.post(
        "/workspaces/:workspaceId/projects/:projectId/archive",
        {
          schema: routeSchema({
            summary: "Archive a project",
            tags: ["projects"],
            response: projectResponseSchema,
            errors: [403, 404],
          }),
        },
        (request, reply) => setArchived(request, reply, true),
      );

      scope.post(
        "/workspaces/:workspaceId/projects/:projectId/unarchive",
        {
          schema: routeSchema({
            summary: "Unarchive a project",
            tags: ["projects"],
            response: projectResponseSchema,
            errors: [403, 404],
          }),
        },
        (request, reply) => setArchived(request, reply, false),
      );

      scope.delete(
        "/workspaces/:workspaceId/projects/:projectId",
        {
          schema: routeSchema({
            summary: "Delete a project",
            tags: ["projects"],
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          const params = projectParamsSchema.safeParse(request.params);
          if (!params.success) {
            return sendError(reply, 404, "project_not_found");
          }
          if (!can(access.role, "projects:delete")) {
            return sendError(reply, 403, "forbidden");
          }
          const removed = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            async (tx) => {
              const current = await findProject(
                tx,
                access.workspaceId,
                params.data.projectId,
              );
              if (!current) {
                sendError(reply, 404, "project_not_found");
                return false;
              }
              await deleteProject(tx, {
                workspaceId: access.workspaceId,
                projectId: params.data.projectId,
              });
              await insertAuditEvent(tx, {
                workspaceId: access.workspaceId,
                actorUserId: access.callerId,
                action: "project.deleted",
                target: params.data.projectId,
                metadata: { name: current.name },
              });
              return true;
            },
          );
          if (!removed) {
            return;
          }
          return reply.code(204).send();
        },
      );

      scope.get(
        "/workspaces/:workspaceId/audit-events",
        {
          schema: routeSchema({
            summary: "Workspace audit log",
            tags: ["workspaces"],
            response: auditEventListResponseSchema,
            errors: [403, 404],
          }),
        },
        async (request, reply) => {
          const access = await resolveAccess(deps.db, request, reply);
          if (!access) {
            return;
          }
          if (!can(access.role, "audit:view")) {
            return sendError(reply, 403, "forbidden");
          }
          const events = await withWorkspace(
            deps.db,
            { workspaceId: access.workspaceId, userId: access.callerId },
            (tx) => listAuditEvents(tx, access.workspaceId),
          );
          return auditEventListResponseSchema.parse({
            events: events.map((event) => ({
              id: event.id,
              action: event.action,
              actorUserId: event.actorUserId,
              target: event.target,
              metadata: event.metadata as Record<string, unknown>,
              createdAt: event.createdAt.toISOString(),
            })),
          });
        },
      );

      done();
    },
    { prefix: "/v1" },
  );
}
