// What the builder does against the API (#807), apart from rendering: the
// draft (created on first entry to Login), secrets sent once, test
// requests, saving the definition and promoting the draft to its first
// connection. Pure over an injected client, so the flows are testable
// without a browser.

import {
  customApiDraftDefinitionSchema,
  type CustomApiDefinition,
  type CustomApiDefinitionDraft,
  type CustomApiDefinitionResponse,
  type CustomApiDraft,
} from "@netrics/contracts";

import type { Locale } from "@netrics/domain";

import { apiErrorMessage } from "@/lib/api";
import * as client from "@/lib/custom-api";
import { definitionDraftInput } from "@/lib/custom-api-storage";
import { webTranslator } from "@/lib/i18n/catalogs";
import {
  BUILDER_STEPS,
  bodyProblems,
  definitionOf,
  draftDefinitionOf,
  requestCheckIssues,
  requiredSecrets,
  type BuilderState,
  type BuilderStep,
} from "@/lib/custom-api-builder";

export type BuilderClient = Pick<
  typeof client,
  | "createDraft"
  | "updateDraft"
  | "deleteDraft"
  | "testDraft"
  | "promoteDraft"
  | "createDefinition"
  | "saveDefinitionVersion"
  | "getDefinition"
  | "startCustomOAuth"
  | "createDefinitionDraft"
  | "saveDefinitionDraft"
  | "finishDefinitionDraft"
>;

export const defaultClient: BuilderClient = client;

/**
 * The draft can store this state (its definition passes the draft schema)
 * and a POST body is complete: one that doesn't parse yet is never sent.
 */
export function draftReady(state: BuilderState): boolean {
  if (Object.keys(bodyProblems(state)).length > 0) return false;
  return customApiDraftDefinitionSchema.safeParse(draftDefinitionOf(state))
    .success;
}

/**
 * A test request can be sent: the draft is ready and the request passes
 * the request rules the server runs on it (ADR 0030 §2), including the
 * ones a later step reports, such as a window placeholder without a
 * window (#887).
 */
export function testReady(state: BuilderState): boolean {
  return draftReady(state) && requestCheckIssues(state).length === 0;
}

/** Non-secret connection values, for the draft and the test request. */
export function plainValues(state: BuilderState): Record<string, string> {
  const values: Record<string, string> = {};
  for (const variable of state.variables)
    if (!variable.secret && variable.id) values[variable.id] = variable.value;
  return values;
}

/** The draft's answer applied: stored secret names, and whether some were lost. */
export function withDraft(
  state: BuilderState,
  draft: CustomApiDraft,
  sent: readonly string[] = [],
): { state: BuilderState; secretsLost: boolean } {
  const kept = new Set(draft.secretsSet);
  const secretsLost = state.secretsSet.some(
    (name) => !kept.has(name) && !sent.includes(name),
  );
  return { state: { ...state, secretsSet: draft.secretsSet }, secretsLost };
}

export async function ensureDraft(
  api: BuilderClient,
  workspaceId: string,
  draftId: string | null,
  definitionId?: string,
): Promise<string> {
  if (draftId) return draftId;
  return (await api.createDraft(workspaceId, definitionId)).id;
}

/**
 * Stores the state on the draft; `secrets` (names → values, null removes)
 * are sent once and never kept. Without them, stored ones carry over while
 * the hosts and the login method stay the same.
 */
export async function syncDraft(
  api: BuilderClient,
  workspaceId: string,
  draftId: string,
  state: BuilderState,
  secrets?: Record<string, string | null>,
): Promise<{ state: BuilderState; secretsLost: boolean }> {
  const draft = await api.updateDraft(workspaceId, draftId, {
    definition: draftDefinitionOf(state),
    environmentId: state.environmentId,
    variables: plainValues(state),
    ...(secrets ? { secrets } : {}),
  });
  return withDraft(state, draft, Object.keys(secrets ?? {}));
}

/**
 * Moving to a step: a new definition's draft is created on the first entry
 * to Login (or any later step), never before; editing a saved definition
 * creates it only when a secret is saved or a test is sent
 * (`createDraft: false`). An existing draft is brought up to date when the
 * state is complete enough to store, together with secrets typed but not
 * saved yet, so a typed replacement is never dropped.
 */
export async function enterStep(
  api: BuilderClient,
  input: {
    workspaceId: string;
    draftId: string | null;
    definitionId?: string;
    state: BuilderState;
    target: BuilderStep;
    createDraft?: boolean;
    /** Typed, not yet saved secrets (names → values). */
    secrets?: Record<string, string> | null;
  },
): Promise<{
  draftId: string | null;
  state: BuilderState;
  secretsLost: boolean;
  /** The typed secrets were stored (only then may the inputs be cleared). */
  sent: boolean;
}> {
  let draftId = input.draftId;
  const secrets = typedSecretsFor(input.state, input.secrets ?? {});
  if (
    !draftId &&
    ((input.createDraft !== false &&
      BUILDER_STEPS.indexOf(input.target) >= 1) ||
      secrets !== null)
  )
    draftId = await ensureDraft(
      api,
      input.workspaceId,
      null,
      input.definitionId,
    );
  if (!draftId || !draftReady(input.state))
    return { draftId, state: input.state, secretsLost: false, sent: false };
  const synced = await syncDraft(
    api,
    input.workspaceId,
    draftId,
    input.state,
    secrets ?? undefined,
  );
  return { draftId, ...synced, sent: secrets !== null };
}

/**
 * The Login warnings after a draft update that may have carried typed
 * secrets: the inputs are cleared only once sent, and a send that also
 * lost stored secrets (another host or method, with only part of the login
 * typed again) keeps the warning: the lost secret was not replaced.
 */
export function afterSecretsSent(
  result: { sent: boolean; secretsLost: boolean },
  wasLost: boolean,
): { clearInputs: boolean; secretsLost: boolean } {
  return {
    clearInputs: result.sent,
    secretsLost: result.secretsLost || (!result.sent && wasLost),
  };
}

/**
 * Moving to a step as the builder does it: enterStep, then the Login
 * warning and the typed inputs after the answer (afterSecretsSent).
 */
export async function moveToStep(
  api: BuilderClient,
  input: Parameters<typeof enterStep>[1],
  wasLost: boolean,
): Promise<
  Awaited<ReturnType<typeof enterStep>> & {
    clearInputs: boolean;
    warning: boolean;
  }
> {
  const entered = await enterStep(api, input);
  const after = afterSecretsSent(entered, wasLost);
  return {
    ...entered,
    clearInputs: after.clearInputs,
    warning: after.secretsLost,
  };
}

/**
 * The typed secrets the definition still declares (its credentials and
 * secret variables), without empty ones; null when there are none. A value
 * typed for a variable since unticked, renamed or removed is never sent:
 * the draft would refuse it (custom_api_secret_unknown).
 */
export function typedSecretsFor(
  state: BuilderState,
  values: Readonly<Record<string, string>>,
): Record<string, string> | null {
  const declared = new Set(requiredSecrets(state));
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(values))
    if (declared.has(name) && value !== "") out[name] = value;
  return Object.keys(out).length ? out : null;
}

/**
 * The OAuth sign-in of a draft: the draft first stores the current
 * definition (C-G4 builds the authorize request from it), then the sign-in
 * starts. When that update forgot the saved client (another host or
 * method), nothing starts: the login has to be entered again.
 */
export async function startSignIn(
  api: BuilderClient,
  input: { workspaceId: string; draftId: string; state: BuilderState },
): Promise<
  | { kind: "secretsLost"; state: BuilderState }
  | { kind: "redirect"; state: BuilderState; authorizationUrl: string }
> {
  const synced = await syncDraft(
    api,
    input.workspaceId,
    input.draftId,
    input.state,
  );
  if (synced.secretsLost) return { kind: "secretsLost", state: synced.state };
  const { authorizationUrl } = await api.startCustomOAuth(
    input.workspaceId,
    input.draftId,
  );
  return { kind: "redirect", state: synced.state, authorizationUrl };
}

/** A refused builder request in the viewer's language; 429 says how long to wait. */
export function builderErrorMessage(cause: unknown, locale: Locale): string {
  if (
    cause instanceof client.CustomApiRequestError &&
    cause.status === 429 &&
    cause.retryAfterSeconds !== null
  )
    return webTranslator(locale, "customApi.test")("wait", {
      seconds: cause.retryAfterSeconds,
    });
  return apiErrorMessage(cause, locale);
}

/**
 * The server's read-only challenge in a refused test (ADR 0030 §2): the
 * hash to send back once the author confirmed the request; null for any
 * other refusal.
 */
export function readOnlyChallenge(cause: unknown): string | null {
  return cause instanceof client.CustomApiRequestError &&
    cause.code === "custom_api_read_only_unconfirmed"
    ? cause.readOnlyConfirmation
    : null;
}

/** Sends a test request (1 page from the Request step, 5 to test paging). */
export async function runTest(
  api: BuilderClient,
  workspaceId: string,
  draftId: string,
  state: BuilderState,
  pages: number,
  /** Typed, not yet saved secrets: stored on the draft before the test. */
  typed: Readonly<Record<string, string>> = {},
  /** The server's confirmation of this JSON-body POST request (ADR 0030). */
  readOnlyConfirmation?: string,
): Promise<{ state: BuilderState; secretsLost: boolean; sent: boolean }> {
  const secrets = typedSecretsFor(state, typed);
  if (secrets) {
    const synced = await syncDraft(api, workspaceId, draftId, state, secrets);
    state = synced.state;
  }
  const result = await api.testDraft(workspaceId, draftId, {
    definition: draftDefinitionOf(state),
    environmentId: state.environmentId,
    variables: plainValues(state),
    pages,
    ...(readOnlyConfirmation ? { readOnlyConfirmation } : {}),
  });
  const applied = withDraft(state, result.draft);
  return {
    state: { ...applied.state, lastTest: result },
    secretsLost: applied.secretsLost,
    sent: secrets !== null,
  };
}

/**
 * "Save draft" (#1188): the input on the step it is on, as a draft of a
 * definition on the server; the first save creates it, later ones replace
 * its input. Only the name is needed. No secret goes with it.
 */
export function storeDefinitionDraft(
  api: BuilderClient,
  input: {
    workspaceId: string;
    /** The draft saved before, if any. */
    definitionDraftId: string | null;
    state: BuilderState;
    step: BuilderStep;
  },
): Promise<CustomApiDefinitionDraft> {
  const body = definitionDraftInput(input.state, input.step);
  return input.definitionDraftId
    ? api.saveDefinitionDraft(input.workspaceId, input.definitionDraftId, body)
    : api.createDefinitionDraft(input.workspaceId, body);
}

export type SaveResult =
  | { kind: "connected"; connectionId: string }
  | { kind: "saved"; definitionId: string }
  /** The definition was saved but the promote failed: retry the promote only. */
  | {
      kind: "promoteFailed";
      saved: CustomApiDefinitionResponse;
      error: unknown;
    };

/**
 * "Save and connect". A new definition is created (a saved draft of it is
 * finished instead, #1188), then the draft becomes
 * its first connection; `saved` (from an earlier attempt whose promote
 * failed) skips the create, so the definition is never created twice. An
 * edited definition is saved as a new version on the version the editor
 * loaded (409 custom_api_definition_stale when someone saved since).
 */
export async function saveAndConnect(
  api: BuilderClient,
  input: {
    workspaceId: string;
    draftId: string | null;
    state: BuilderState;
    editing?: {
      id: string;
      currentVersion: number;
      document: CustomApiDefinition;
    };
    saved?: CustomApiDefinitionResponse;
    /** A saved draft of this definition (#1188): finished, not created anew. */
    definitionDraftId?: string | null;
  },
): Promise<SaveResult> {
  const { workspaceId, draftId, state, editing } = input;
  if (editing) {
    const result = await api.saveDefinitionVersion(workspaceId, editing.id, {
      document: definitionOf(state, editing.document),
      baseVersion: editing.currentVersion,
    });
    if (draftId) await api.deleteDraft(workspaceId, draftId).catch(() => {});
    return { kind: "saved", definitionId: result.definition.id };
  }
  const document = definitionOf(state);
  const saved =
    input.saved ??
    (input.definitionDraftId
      ? await api.finishDefinitionDraft(workspaceId, input.definitionDraftId, {
          document,
          projectId: state.projectId,
        })
      : await api.createDefinition(workspaceId, {
          document,
          ...(state.projectId ? { projectId: state.projectId } : {}),
        }));
  if (!draftId)
    return {
      kind: "promoteFailed",
      saved,
      error: new client.CustomApiRequestError(
        404,
        "custom_api_draft_not_found",
      ),
    };
  try {
    const { connectionId } = await api.promoteDraft(workspaceId, draftId, {
      definitionId: saved.definition.id,
      version: saved.definition.currentVersion,
      name: state.name.trim(),
      projectId: state.projectId,
    });
    return { kind: "connected", connectionId };
  } catch (error) {
    return { kind: "promoteFailed", saved, error };
  }
}
