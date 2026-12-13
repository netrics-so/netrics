import { randomUUID } from "node:crypto";

import {
  CUSTOM_API_LIMITS,
  customApiCredentialHeader,
  customApiUrlHasCredentials,
  type CustomApiIssue,
  type CustomApiDefinitionDraft,
  type CustomApiDefinitionResponse,
  type FinishCustomApiDefinitionDraftRequest,
  type SaveCustomApiDefinitionDraftRequest,
} from "@netrics/contracts";
import {
  countCustomApiDefinitions,
  deleteCustomApiDefinitionDraft,
  findCustomApiDefinitionDraft,
  finishCustomApiDefinitionDraft,
  insertAuditEvent,
  insertCustomApiDefinitionDraft,
  lockCustomApiLimit,
  updateCustomApiDefinitionDraft,
  withWorkspace,
  type CustomApiDefinitionDraftContent,
  type CustomApiDefinitionDraftRow,
  type Database,
  type Transaction,
} from "@netrics/database";

import type { CustomApiInstanceConfig } from "../env.js";
import { customApiDatasetVersions } from "./dataset-versions.js";
import {
  checkProject,
  fail,
  NOT_FOUND,
  present,
  validate,
  versionContent,
  type Actor,
  type CustomApiResult,
} from "./service.js";

/**
 * Drafts of custom API definitions (#1188): the builder's unfinished input,
 * saved from any step with only a name, so it can be continued later (on
 * another device too). A draft is a definition row in status 'draft' with
 * no version: nothing that pins a version (a connection, its sync, the
 * builder's test login, a picker) can use it. Its input is checked for
 * shape and size only; finishing runs the full validation of creating a
 * definition and makes the draft version 1.
 *
 * The input is the builder's own record of what was typed, opaque here
 * except where a login could hide. Definitions hold no logins, and neither
 * does a draft: what a definition refuses as one is refused here by the
 * same rules (the connector SDK's customApiCredentialHeader and
 * customApiUrlHasCredentials), each at its field: a secret variable's
 * typed value, a login header (a request's or the login method's own), a
 * URL with a user name or password (with or without https://). The
 * last test answer (data from the API) and the names of stored test
 * secrets are dropped. Audit events carry the name only, never the input.
 */

/** Keys of the builder's record a draft never keeps. */
const DROPPED_KEYS = ["lastTest", "secretsSet"] as const;

type Checked =
  | { ok: true; content: CustomApiDefinitionDraftContent }
  | Extract<CustomApiResult<never>, { ok: false }>;

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

/** The OAuth URLs of a login method, by their name in a definition. */
const AUTH_URLS = ["authorizeUrl", "tokenUrl", "revokeUrl"] as const;

/**
 * Where the builder's record holds a login a definition would refuse, as
 * issues with the path a definition gives that field (the builder shows
 * each at its field). Never the value itself.
 */
export function draftCredentialIssues(
  state: Record<string, unknown>,
): CustomApiIssue[] {
  const issues: CustomApiIssue[] = [];
  const add = (path: string, message: string) =>
    issues.push({ path, code: "draft_credential", message });
  list(state.variables).forEach((entry, index) => {
    const variable = record(entry);
    if (variable?.secret === true && text(variable.value))
      add(
        `variables.${index}.value`,
        "A draft never keeps a secret value: it is entered when connecting",
      );
  });
  list(state.environments).forEach((entry, index) => {
    const baseUrl = text(record(entry)?.baseUrl);
    if (baseUrl && customApiUrlHasCredentials(baseUrl))
      add(
        `environments.${index}.baseUrl`,
        "Remove the user name and password from the address",
      );
  });
  const auth = record(state.auth);
  for (const key of AUTH_URLS) {
    const url = text(auth?.[key]);
    if (url && customApiUrlHasCredentials(url))
      add(`auth.${key}`, "Remove the user name and password from the address");
  }
  // The login method's own headers (a name → value record, #1197).
  for (const name of Object.keys(record(auth?.headers) ?? {}))
    if (customApiCredentialHeader(name))
      add(
        `auth.headers.${name.trim()}`,
        "This header cannot be set: the login method sends the login",
      );
  for (const entry of list(record(state.stream)?.headers)) {
    const name = text(record(entry)?.key);
    if (name && customApiCredentialHeader(name))
      add(
        `streams.0.request.headers.${name.trim()}`,
        "This header cannot be set: the login method sends the login",
      );
  }
  return issues.slice(0, 20);
}

/** The input as stored, or the 400 that refuses it. */
export function checkDraftInput(
  body: Pick<SaveCustomApiDefinitionDraftRequest, "step" | "version" | "state">,
): Checked {
  const state: Record<string, unknown> = { ...body.state };
  for (const key of DROPPED_KEYS) delete state[key];
  const issues = draftCredentialIssues(state);
  if (issues.length > 0)
    return fail(400, "custom_api_definition_draft_secret", issues);
  const content = { step: body.step, version: body.version, state };
  if (
    Buffer.byteLength(JSON.stringify(content), "utf8") >
    CUSTOM_API_LIMITS.documentBytes
  )
    return fail(400, "custom_api_definition_draft_too_large");
  return { ok: true, content };
}

function presentDraft(row: CustomApiDefinitionDraftRow): {
  draft: CustomApiDefinitionDraft;
} {
  return {
    draft: {
      id: row.id,
      name: row.name,
      projectId: row.projectId,
      step: row.draft.step as CustomApiDefinitionDraft["step"],
      version: row.draft.version ?? 0,
      state: row.draft.state as CustomApiDefinitionDraft["state"],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
  };
}

export function createCustomApiDefinitionDraftService(deps: {
  db: Database;
  limits: CustomApiInstanceConfig;
}) {
  const inWorkspace = <T>(actor: Actor, run: (tx: Transaction) => Promise<T>) =>
    withWorkspace(
      deps.db,
      { workspaceId: actor.workspaceId, userId: actor.callerId },
      run,
    );

  /** Null when the project may take the draft (or none is named). */
  const projectRefused = (
    tx: Transaction,
    actor: Actor,
    projectId: string | null | undefined,
  ) => (projectId ? checkProject(tx, actor.workspaceId, projectId) : null);

  return {
    create(
      actor: Actor,
      body: SaveCustomApiDefinitionDraftRequest,
    ): Promise<CustomApiResult<{ draft: CustomApiDefinitionDraft }>> {
      const checked = checkDraftInput(body);
      if (!checked.ok) return Promise.resolve(checked);
      return inWorkspace(actor, async (tx) => {
        const refused = await projectRefused(tx, actor, body.projectId);
        if (refused) return refused;
        // A draft is a definition row: it counts against the limit, under
        // the same per-workspace lock as creating a definition.
        await lockCustomApiLimit(tx, actor.workspaceId, "definitions");
        const count = await countCustomApiDefinitions(tx, actor.workspaceId);
        if (count >= deps.limits.maxDefinitions)
          return fail(409, "custom_api_definition_limit");
        const row = await insertCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          {
            id: randomUUID(),
            projectId: body.projectId ?? null,
            name: body.name,
            draft: checked.content,
            createdBy: actor.callerId,
          },
        );
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.draft_created",
          target: row.id,
          metadata: { name: row.name },
        });
        return { ok: true, value: presentDraft(row) };
      });
    },

    get(
      actor: Actor,
      definitionId: string,
    ): Promise<CustomApiResult<{ draft: CustomApiDefinitionDraft }>> {
      return inWorkspace(actor, async (tx) => {
        const row = await findCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          definitionId,
        );
        return row ? { ok: true, value: presentDraft(row) } : NOT_FOUND;
      });
    },

    update(
      actor: Actor,
      definitionId: string,
      body: SaveCustomApiDefinitionDraftRequest,
    ): Promise<CustomApiResult<{ draft: CustomApiDefinitionDraft }>> {
      const checked = checkDraftInput(body);
      if (!checked.ok) return Promise.resolve(checked);
      return inWorkspace(actor, async (tx) => {
        const refused = await projectRefused(tx, actor, body.projectId);
        if (refused) return refused;
        const row = await updateCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          definitionId,
          {
            name: body.name,
            ...(body.projectId !== undefined
              ? { projectId: body.projectId }
              : {}),
            draft: checked.content,
          },
        );
        // Saving is frequent and changes nothing others use: not audited.
        return row ? { ok: true, value: presentDraft(row) } : NOT_FOUND;
      });
    },

    remove(actor: Actor, definitionId: string): Promise<CustomApiResult<null>> {
      return inWorkspace(actor, async (tx) => {
        const row = await deleteCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          definitionId,
        );
        if (!row) return NOT_FOUND;
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.draft_deleted",
          target: definitionId,
          metadata: { name: row.name },
        });
        return { ok: true, value: null };
      });
    },

    finish(
      actor: Actor,
      definitionId: string,
      body: FinishCustomApiDefinitionDraftRequest,
    ): Promise<CustomApiResult<CustomApiDefinitionResponse>> {
      const valid = validate(body.document, deps.limits);
      if (!valid.ok) return Promise.resolve(valid);
      const { document } = valid;
      return inWorkspace(actor, async (tx) => {
        const draft = await findCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          definitionId,
        );
        if (!draft) return NOT_FOUND;
        const projectId =
          body.projectId !== undefined ? body.projectId : draft.projectId;
        const refused = await projectRefused(tx, actor, body.projectId);
        if (refused) return refused;
        // Locks the draft: of two concurrent finishes, the second finds
        // no draft any more.
        const finished = await finishCustomApiDefinitionDraft(
          tx,
          actor.workspaceId,
          definitionId,
          {
            name: document.name,
            projectId,
            ...versionContent(
              document,
              customApiDatasetVersions(null, document),
              actor.callerId,
            ),
          },
        );
        if (!finished) return NOT_FOUND;
        await insertAuditEvent(tx, {
          workspaceId: actor.workspaceId,
          actorUserId: actor.callerId,
          action: "custom_api_definition.created",
          target: definitionId,
          metadata: { name: document.name, version: 1, fromDraft: true },
        });
        return { ok: true, value: present(finished) };
      });
    },
  };
}
