// The custom API builder's session copy (#807): its state across a reload
// or the OAuth round trip, keyed by workspace and draft. It never holds a
// secret (the builder state has none); the last test answer is dropped.

import type {
  CustomApiBody,
  CustomApiDefinitionDraft,
  SaveCustomApiDefinitionDraftRequest,
} from "@netrics/contracts";

import { z } from "zod";

import {
  BUILDER_STEPS,
  bodyEditorOf,
  defaultAuth,
  type BuilderState,
  type BuilderStep,
} from "./custom-api-builder";

const PREFIX = "netrics.customApi.builder.";
/**
 * The shape version of the builder's record, in the session copy and in a
 * saved draft (#1188). Bump it when the shape changes, and teach
 * upgradedState to read the old one: drafts on the server outlive a tab.
 * Version 1 (before #869) is read with its kept POST body.
 */
export const BUILDER_RECORD_VERSION = 2;
const VERSION = BUILDER_RECORD_VERSION;

const text = z.string();
const keyValues = z.array(z.object({ key: text, value: text }));
const clientAuth = z.enum(["body", "basic"]);
const loginHeaders = { headers: z.record(text, text).optional() };
/**
 * A login method's settings by its type, each of the type the Login step
 * reads (#1197): what is left out is filled from `defaultAuth` first, so a
 * hand-written OAuth login without scopes opens, and a setting of another
 * type makes the record unreadable instead of breaking the page.
 */
const authShape = z.discriminatedUnion("type", [
  z.looseObject({ type: z.literal("none"), ...loginHeaders }),
  z.looseObject({
    type: z.literal("api_key"),
    placement: z.enum(["header", "query"]),
    name: text,
    ...loginHeaders,
  }),
  z.looseObject({
    type: z.literal("bearer"),
    headerName: text,
    prefix: text,
    ...loginHeaders,
  }),
  z.looseObject({ type: z.literal("basic"), ...loginHeaders }),
  z.looseObject({
    type: z.literal("oauth_client_credentials"),
    tokenUrl: text,
    scopes: z.array(text),
    clientAuth,
    ...loginHeaders,
  }),
  z.looseObject({
    type: z.literal("oauth_authorization_code"),
    authorizeUrl: text,
    tokenUrl: text,
    revokeUrl: text.optional(),
    scopes: z.array(text),
    pkce: z.boolean(),
    clientAuth,
    authorizeParams: z.record(text, text),
    ...loginHeaders,
  }),
]);
const AUTH_TYPES = new Set(
  authShape.options.map((option) => option.shape.type.value),
);

/** A stored login with what it leaves out filled in, or as it is. */
function withAuthDefaults(auth: unknown): unknown {
  const type = (auth as { type?: unknown } | null)?.type;
  return auth !== null &&
    typeof auth === "object" &&
    !Array.isArray(auth) &&
    typeof type === "string" &&
    AUTH_TYPES.has(type as never)
    ? { ...defaultAuth(type as never), ...auth }
    : auth;
}
/**
 * What the builder renders, checked loosely: the types it reads, not the
 * rules a finished definition follows (a draft is unfinished by nature).
 */
const builderStateShape = z.looseObject({
  name: text,
  projectId: text.nullable(),
  environments: z
    .array(z.looseObject({ id: text, name: text, baseUrl: text }))
    .min(1),
  environmentId: text,
  auth: authShape,
  secretsSet: z.array(text),
  variables: z.array(
    z.looseObject({ id: text, label: text, secret: z.boolean(), value: text }),
  ),
  stream: z.looseObject({
    key: text,
    name: text,
    method: z.enum(["GET", "POST"]),
    body: z.looseObject({
      kind: z.enum(["json", "graphql"]),
      json: text,
      query: text,
      variables: text,
    }),
    path: text,
    query: keyValues,
    headers: keyValues,
    records: text.nullable(),
    fields: z.array(
      z.looseObject({
        id: text,
        name: text,
        path: text,
        type: text,
        nullable: z.boolean(),
      }),
    ),
    keyFields: z.array(text),
    mode: z.enum(["upsert", "append", "replace_window", "snapshot"]),
    reportingField: text.nullable(),
    pagination: z.looseObject({
      type: z.enum(["none", "page_number", "offset", "cursor", "next_url"]),
    }),
    window: z.looseObject({ type: z.enum(["none", "date", "timestamp"]) }),
  }),
  defaults: z.looseObject({ refreshMinutes: z.number(), timeZone: text }),
  images: z
    .looseObject({ hosts: z.array(text), newestItems: z.number() })
    .nullable(),
  lastTest: z.null(),
  readOnly: z.record(text, text),
  keyChosen: z.boolean(),
  nullableChosen: z.array(text),
});

export interface StoredBuilder {
  state: BuilderState;
  step: BuilderStep;
  /** Editing: the definition and the version the editor loaded. */
  definitionId: string | null;
  baseVersion: number | null;
}

export const builderStorageKey = (workspaceId: string, draftId: string) =>
  `${PREFIX}${workspaceId}.${draftId}`;

/**
 * The builder's state as it reads today from a record of `version`
 * (#1188 review): version 1 (before #869) is upgraded, its kept POST body
 * read into the editor; fields added later get their defaults. The result
 * is checked against the shape the builder renders, so a damaged record
 * is null, never a page that breaks. Any other version is null too.
 */
function upgradedState(version: unknown, raw: unknown): BuilderState | null {
  if (version !== VERSION && version !== 1) return null;
  try {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw))
      return null;
    const state = raw as Partial<BuilderState>;
    const stream = state.stream as
      | (BuilderState["stream"] & {
          post?: { method: "POST"; body: CustomApiBody };
        })
      | undefined;
    if (!stream || typeof stream !== "object" || Array.isArray(stream))
      return null;
    const { post, ...rest } = stream;
    const candidate = {
      ...state,
      stream:
        version === 1
          ? {
              ...rest,
              method: post ? "POST" : "GET",
              body: bodyEditorOf(post?.body),
            }
          : stream,
      auth: withAuthDefaults(state.auth),
      // Before #869 no confirmation was kept: the save asks again.
      readOnly: state.readOnly ?? {},
      images: state.images ?? null,
      // Stored before #834's review: every field counts as set.
      nullableChosen:
        state.nullableChosen ??
        (Array.isArray(stream.fields)
          ? stream.fields.map((field) => field?.id)
          : []),
      lastTest: null,
    };
    const checked = builderStateShape.safeParse(candidate);
    return checked.success ? (checked.data as unknown as BuilderState) : null;
  } catch {
    return null;
  }
}

/** The stored copy when it is this shape and for this definition; else null. */
export function parseStoredBuilder(
  raw: string | null,
  definitionId: string | null,
): StoredBuilder | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  const stored = value as Partial<StoredBuilder> & { version?: unknown };
  if (
    !BUILDER_STEPS.includes(stored.step as BuilderStep) ||
    (stored.definitionId ?? null) !== definitionId ||
    (stored.baseVersion !== undefined &&
      stored.baseVersion !== null &&
      (typeof stored.baseVersion !== "number" ||
        !Number.isInteger(stored.baseVersion)))
  )
    return null;
  const state = upgradedState(stored.version, stored.state);
  if (!state) return null;
  return {
    state,
    step: stored.step as BuilderStep,
    definitionId,
    baseVersion: stored.baseVersion ?? null,
  };
}

export function serializeStoredBuilder(stored: StoredBuilder): string {
  return JSON.stringify({
    version: VERSION,
    ...stored,
    state: { ...stored.state, lastTest: null },
  });
}

export function readStoredBuilder(
  workspaceId: string,
  draftId: string,
  definitionId: string | null,
): StoredBuilder | null {
  try {
    return parseStoredBuilder(
      window.sessionStorage.getItem(builderStorageKey(workspaceId, draftId)),
      definitionId,
    );
  } catch {
    return null;
  }
}

export function writeStoredBuilder(
  workspaceId: string,
  draftId: string,
  stored: StoredBuilder | null,
): void {
  try {
    const key = builderStorageKey(workspaceId, draftId);
    if (stored === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, serializeStoredBuilder(stored));
  } catch {
    // Storage unavailable: a reload starts the builder again.
  }
}

/** Forgets every builder copy of this tab (sign-out). */
export function clearStoredBuilders(
  storage:
    | Pick<Storage, "length" | "key" | "removeItem">
    | undefined = typeof window === "undefined"
    ? undefined
    : window.sessionStorage,
): void {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage unavailable: nothing stored.
  }
}

// Drafts of definitions on the server (#1188): the same record of the
// builder's input as the session copy, in the shape it is stored in here,
// so an older draft reads through parseStoredBuilder as an older copy
// does. Never a secret: the builder state holds none (a secret variable's
// value is always ""); the last test answer and the stored secret names
// (of a test login that a later visit does not have) stay out.

/** What "Save draft" sends: the name, the step, the shape version and the builder's input. */
export function definitionDraftInput(
  state: BuilderState,
  step: BuilderStep,
): Omit<SaveCustomApiDefinitionDraftRequest, "state"> & {
  state: Record<string, unknown>;
} {
  const { lastTest: _test, secretsSet: _secrets, ...input } = state;
  return {
    name: state.name.trim(),
    projectId: state.projectId,
    step,
    version: VERSION,
    state: {
      ...input,
      variables: state.variables.map((variable) =>
        variable.secret ? { ...variable, value: "" } : variable,
      ),
    },
  };
}

/**
 * The builder's state and step of a saved draft, read by the shape version
 * it was saved with (an older one upgraded); null when it cannot be read
 * (a newer or unknown version, a damaged record). The caller says so and
 * never saves over it without the user's say.
 */
export function builderOfDefinitionDraft(
  draft: Pick<CustomApiDefinitionDraft, "state" | "step" | "version">,
): { state: BuilderState; step: BuilderStep } | null {
  if (!BUILDER_STEPS.includes(draft.step)) return null;
  const state = upgradedState(draft.version, {
    ...draft.state,
    secretsSet: [],
  });
  return state ? { state, step: draft.step } : null;
}
