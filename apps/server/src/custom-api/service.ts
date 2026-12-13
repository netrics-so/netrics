import { randomUUID } from "node:crypto";

import {
  CUSTOM_API_LIMITS,
  CustomApiDefinitionError,
  readStoredCustomApiDefinition,
  assertCustomApiDocumentFits,
  upgradeCustomApiDefinition,
  type CreateCustomApiDefinitionRequest,
  type CreateCustomApiDefinitionVersionRequest,
  type CustomApiDefinition,
  type CustomApiDefinitionListQuery,
  type CustomApiDefinitionListResponse,
  type CustomApiDefinitionResponse,
  type CustomApiDefinitionSummary,
  type CustomApiIssue,
  type UpdateCustomApiDefinitionRequest,
} from "@netrics/contracts";
import {
  countCustomApiDefinitions,
  lockCustomApiLimit,
  customApiDatasetVersionHighWater,
  findCustomApiDefinition,
  findProject,
  insertAuditEvent,
  insertCustomApiDefinition,
  insertCustomApiDefinitionVersion,
  listCustomApiDefinitionDrafts,
  listCustomApiDefinitions,
  setCustomApiDefinitionArchived,
  updateCustomApiDefinition,
  withWorkspace,
  type CustomApiDefinitionRow,
  type CustomApiDefinitionWithVersion,
  type Database,
  type Transaction,
} from "@netrics/database";

import type { CustomApiInstanceConfig } from "../env.js";
import { canonicalSha256 } from "./canonical-json.js";
import { customApiDatasetVersions } from "./dataset-versions.js";

/**
 * Custom API definitions (milestone 13, #803): a workspace's own API
 * descriptions, stored as immutable versions. Documents hold no secrets;
 * audit events carry names and versions, never document content.
 */

export interface Actor {
  workspaceId: string;
  callerId: string;
}

export type CustomApiResult<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      status: 400 | 403 | 404 | 409;
      error: string;
      issues?: CustomApiIssue[];
    };

type Failure = Extract<CustomApiResult<never>, { ok: false }>;

export function fail(
  status: Failure["status"],
  error: string,
  issues?: CustomApiIssue[],
): Failure {
  return issues
    ? { ok: false, status, error, issues }
    : { ok: false, status, error };
}

export const NOT_FOUND = fail(404, "custom_api_definition_not_found");

export function summary(
  definition: CustomApiDefinitionRow,
  connectionCount: number,
): CustomApiDefinitionSummary {
  return {
    id: definition.id,
    name: definition.name,
    projectId: definition.projectId,
    status: definition.status === "draft" ? "draft" : "ready",
    currentVersion: definition.currentVersion,
    archivedAt: definition.archivedAt?.toISOString() ?? null,
    connectionCount,
    createdAt: definition.createdAt.toISOString(),
    updatedAt: definition.updatedAt.toISOString(),
  };
}

export function present(
  found: CustomApiDefinitionWithVersion,
): CustomApiDefinitionResponse {
  return {
    definition: {
      ...summary(found.definition, found.connectionCount),
      // Stored documents passed validation when they were saved; reading
      // them through the upgrade keeps older schema versions readable, and
      // one a later, stricter rule rejects still reads (#808).
      document: readStoredCustomApiDefinition(found.version.document),
      datasetVersions: found.version.datasetVersions as Record<string, number>,
    },
  };
}

/** The validated document, or the 400 answer with its issues. */
export function validate(
  raw: unknown,
  limits: CustomApiInstanceConfig,
): { ok: true; document: CustomApiDefinition } | Failure {
  let document: CustomApiDefinition;
  try {
    document = upgradeCustomApiDefinition(raw);
    // A restored or older document's upgrade may add a few bytes (#1024):
    // what is saved fits the limit.
    assertCustomApiDocumentFits(document);
  } catch (error) {
    if (error instanceof CustomApiDefinitionError) {
      return fail(400, "custom_api_definition_invalid", error.issues);
    }
    throw error;
  }
  if (document.streams.length > limits.maxStreams) {
    return fail(400, "custom_api_stream_limit");
  }
  return { ok: true, document };
}

export function versionContent(
  document: CustomApiDefinition,
  datasetVersions: Record<string, number>,
  createdBy: string,
) {
  return {
    createdBy,
    document: document as unknown as Record<string, unknown>,
    documentSha256: canonicalSha256(document),
    schemaVersion: document.schemaVersion,
    datasetVersions,
  };
}

/** Null when the project is live in the workspace; otherwise the 404. */
export async function checkProject(
  tx: Transaction,
  workspaceId: string,
  projectId: string,
): Promise<Failure | null> {
  const project = await findProject(tx, workspaceId, projectId);
  // Archived projects take no new items (#572).
  return !project || project.archivedAt !== null
    ? fail(404, "project_not_found")
    : null;
}

export function createCustomApiService(deps: {
  db: Database;
  limits: CustomApiInstanceConfig;
}) {
  const inWorkspace = <T>(actor: Actor, run: (tx: Transaction) => Promise<T>) =>
    withWorkspace(
      deps.db,
      { workspaceId: actor.workspaceId, userId: actor.callerId },
      run,
    );

  /**
   * Archive or restore found nothing to change: a call at the same time
   * changed it first. The definition as it is now, without an event.
   */
  const unchanged = async (
    tx: Transaction,
    actor: Actor,
    definitionId: string,
  ): Promise<CustomApiResult<CustomApiDefinitionResponse>> => {
    const now = await findCustomApiDefinition(
      tx,
      actor.workspaceId,
      definitionId,
    );
    return now ? { ok: true, value: present(now) } : NOT_FOUND;
  };

  return {
    list(
      actor: Actor,
      query: CustomApiDefinitionListQuery,
    ): Promise<CustomApiResult<CustomApiDefinitionListResponse>> {
      return inWorkspace(actor, async (tx) => {
        const filter = {
          ...(query.project !== undefined ? { project: query.project } : {}),
          ...(query.unassigned !== undefined
            ? { unassigned: query.unassigned }
            : {}),
        };
        const rows = await listCustomApiDefinitions(tx, actor.workspaceId, {
          includeArchived: query.includeArchived === "true",
          ...filter,
        });
        // Drafts (#1188) only when asked: every picker leaves them out.
        const drafts =
          query.includeDrafts === "true"
            ? await listCustomApiDefinitionDrafts(tx, actor.workspaceId, filter)
            : [];
        return {
          ok: true,
          value: {
            definitions: [
              ...rows.map((row) =>
                summary(row.definition, row.connectionCount),
              ),
              ...drafts.map((draft) => summary(draft, 0)),
            ],
          },
        };
      });
    },

    get(
      actor: Actor,
      definitionId: string,
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      return inWorkspace(actor, async (tx) => {
        const found = await findCustomApiDefinition(
          tx,
          actor.workspaceId,
          definitionId,
        );
        return found ? { ok: true, value: present(found) } : NOT_FOUND;
      });
    },

    create(
      actor: Actor,
      body: CreateCustomApiDefinitionRequest,
      options: {
        /**
         * Import (#808): the definition's name, made unique in the
         * workspace (" (2)", " (3)", …) inside the creating transaction.
         */
        importName?: string;
      } = {},
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      const valid = validate(body.document, deps.limits);
      if (!valid.ok) {
        return Promise.resolve(valid);
      }
      let { document } = valid;
      return inWorkspace(actor, async (tx) => {
        if (body.projectId !== undefined) {
          const refused = await checkProject(
            tx,
            actor.workspaceId,
            body.projectId,
          );
          if (refused) {
            return refused;
          }
        }
        // Serialised per workspace: two concurrent creates cannot both
        // pass the count.
        await lockCustomApiLimit(tx, actor.workspaceId, "definitions");
        const count = await countCustomApiDefinitions(tx, actor.workspaceId);
        if (count >= deps.limits.maxDefinitions) {
          return fail(409, "custom_api_definition_limit");
        }
        if (options.importName !== undefined) {
          const taken = (
            await listCustomApiDefinitions(tx, actor.workspaceId, {
              includeArchived: false,
            })
          ).map((row) => row.definition.name);
          document = {
            ...document,
            name: uniqueDefinitionName(options.importName, taken),
          };
          // The unique name may add a few bytes: what is saved fits.
          try {
            assertCustomApiDocumentFits(document);
          } catch (error) {
            if (error instanceof CustomApiDefinitionError)
              return fail(400, "custom_api_definition_invalid", error.issues);
            throw error;
          }
        }
        const created = await insertCustomApiDefinition(tx, actor.workspaceId, {
          id: randomUUID(),
          projectId: body.projectId ?? null,
          name: document.name,
          ...versionContent(
            document,
            customApiDatasetVersions(null, document),
            actor.callerId,
          ),
        });
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action:
            options.importName !== undefined
              ? "custom_api_definition.imported"
              : "custom_api_definition.created",
          target: created.definition.id,
          metadata: { name: created.definition.name, version: 1 },
        });
        return { ok: true, value: present(created) };
      });
    },

    createVersion(
      actor: Actor,
      definitionId: string,
      body: CreateCustomApiDefinitionVersionRequest,
      options: {
        /**
         * Restore (#808): the version whose document this is. Refused with
         * custom_api_version_unchanged when it equals the current one;
         * audited as custom_api_definition.restored.
         */
        restoredFrom?: number;
      } = {},
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      const valid = validate(body.document, deps.limits);
      if (!valid.ok) {
        return Promise.resolve(valid);
      }
      const { document } = valid;
      return inWorkspace(
        actor,
        async (tx): Promise<CustomApiResult<CustomApiDefinitionResponse>> => {
          const current = await findCustomApiDefinition(
            tx,
            actor.workspaceId,
            definitionId,
          );
          if (!current) {
            return NOT_FOUND;
          }
          if (current.definition.archivedAt !== null) {
            return fail(409, "custom_api_definition_archived");
          }
          if (current.definition.currentVersion !== body.baseVersion) {
            return fail(409, "custom_api_definition_stale");
          }
          // Compared at today's schema version: a stored version-1 document
          // and its restored (upgraded) copy are the same definition.
          const currentDocument = readStoredCustomApiDefinition(
            current.version.document,
          );
          if (
            options.restoredFrom !== undefined &&
            canonicalSha256(document) === canonicalSha256(currentDocument)
          ) {
            return fail(409, "custom_api_version_unchanged");
          }
          const datasetVersions = customApiDatasetVersions(
            {
              document: currentDocument,
              datasetVersions: current.version.datasetVersions as Record<
                string,
                number
              >,
            },
            document,
            // Monotonic per stream key: a removed stream that comes back
            // continues after its highest past version.
            await customApiDatasetVersionHighWater(
              tx,
              actor.workspaceId,
              definitionId,
            ),
          );
          // The insert locks the definition and checks the base again: of two
          // concurrent saves from the same base, the second answers stale.
          const created = await insertCustomApiDefinitionVersion(
            tx,
            actor.workspaceId,
            definitionId,
            {
              baseVersion: body.baseVersion,
              name: document.name,
              ...versionContent(document, datasetVersions, actor.callerId),
            },
          );
          if (created === null) {
            return NOT_FOUND;
          }
          if (created === "stale") {
            return fail(409, "custom_api_definition_stale");
          }
          if (created.definition.archivedAt !== null) {
            // Archived between the read and the lock: roll the version back.
            throw new ArchivedMeanwhile();
          }
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action:
              options.restoredFrom !== undefined
                ? "custom_api_definition.restored"
                : "custom_api_definition.version_created",
            target: definitionId,
            metadata:
              options.restoredFrom !== undefined
                ? {
                    definitionId,
                    fromVersion: options.restoredFrom,
                    newVersion: created.version.version,
                  }
                : { version: created.version.version },
          });
          return { ok: true, value: present(created) };
        },
      ).catch((error: unknown) => {
        if (error instanceof ArchivedMeanwhile) {
          return fail(409, "custom_api_definition_archived");
        }
        throw error;
      });
    },

    update(
      actor: Actor,
      definitionId: string,
      body: UpdateCustomApiDefinitionRequest,
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      return inWorkspace(actor, async (tx) => {
        const current = await findCustomApiDefinition(
          tx,
          actor.workspaceId,
          definitionId,
        );
        if (!current) {
          return NOT_FOUND;
        }
        if (current.definition.archivedAt !== null) {
          return fail(409, "custom_api_definition_archived");
        }
        if (body.projectId !== null) {
          const refused = await checkProject(
            tx,
            actor.workspaceId,
            body.projectId,
          );
          if (refused) {
            return refused;
          }
        }
        const row = await updateCustomApiDefinition(
          tx,
          actor.workspaceId,
          definitionId,
          { projectId: body.projectId },
        );
        if (!row) {
          return NOT_FOUND;
        }
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.updated",
          target: definitionId,
          metadata: { projectId: body.projectId },
        });
        return {
          ok: true,
          value: present({ ...current, definition: row }),
        };
      });
    },

    archive(
      actor: Actor,
      definitionId: string,
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      return inWorkspace(actor, async (tx) => {
        const current = await findCustomApiDefinition(
          tx,
          actor.workspaceId,
          definitionId,
        );
        if (!current) {
          return NOT_FOUND;
        }
        if (current.definition.archivedAt !== null) {
          // Archiving twice changes nothing.
          return { ok: true, value: present(current) };
        }
        // One guarded statement: a concurrent archive that got there first
        // leaves nothing to change, and no second audit event (#1197).
        const row = await setCustomApiDefinitionArchived(
          tx,
          actor.workspaceId,
          definitionId,
          true,
        );
        if (!row) return unchanged(tx, actor, definitionId);
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.archived",
          target: definitionId,
          metadata: { name: row.name },
        });
        return {
          ok: true,
          value: present({ ...current, definition: row }),
        };
      });
    },

    /**
     * Restore (#1189): archive set archivedAt and nothing else (its
     * connections kept syncing, its versions stayed), so restoring clears
     * it. Names are not unique among definitions, so none is refused for
     * its name; an archived definition does not count against the
     * definition limit, a restored one does again.
     */
    unarchive(
      actor: Actor,
      definitionId: string,
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      return inWorkspace(actor, async (tx) => {
        // Taken before the read: a concurrent create or restore waits, so
        // two cannot both pass the count.
        await lockCustomApiLimit(tx, actor.workspaceId, "definitions");
        const current = await findCustomApiDefinition(
          tx,
          actor.workspaceId,
          definitionId,
        );
        if (!current) {
          return NOT_FOUND;
        }
        if (current.definition.archivedAt === null) {
          // Restoring an active definition changes nothing.
          return { ok: true, value: present(current) };
        }
        const count = await countCustomApiDefinitions(tx, actor.workspaceId);
        if (count >= deps.limits.maxDefinitions) {
          return fail(409, "custom_api_definition_limit");
        }
        const row = await setCustomApiDefinitionArchived(
          tx,
          actor.workspaceId,
          definitionId,
          false,
        );
        if (!row) return unchanged(tx, actor, definitionId);
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.unarchived",
          target: definitionId,
          metadata: { name: row.name },
        });
        return {
          ok: true,
          value: present({ ...current, definition: row }),
        };
      });
    },
  };
}

/**
 * `name`, or the first of "name (2)", "name (3)", … that no definition in
 * `taken` uses (case-insensitive), within the name length.
 */
export function uniqueDefinitionName(
  name: string,
  taken: readonly string[],
): string {
  const used = new Set(taken.map((entry) => entry.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, CUSTOM_API_LIMITS.nameLength - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

class ArchivedMeanwhile extends Error {
  constructor() {
    super("custom API definition archived during the save");
  }
}
