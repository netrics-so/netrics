import { z } from "zod";

import { customApiStoredDefinitionSchema } from "@netrics/connector-sdk/custom-api";

import { connectionRetentionChoiceSchema } from "./connection-retention.js";
import { projectFilterQuerySchema } from "./project-filter.js";

// Custom API definitions (milestone 13). The document schema lives in the
// connector SDK's internal subpath, the one package both contracts and
// connectors may import; the API contract re-exports it.
export {
  CUSTOM_API_BODY_LIMITS,
  CUSTOM_API_CREDENTIAL_HEADERS,
  CUSTOM_API_GRAPHQL_RESERVED_PARAMS,
  CUSTOM_API_CREDENTIAL_NAMES,
  CUSTOM_API_FIELD_FORMATS,
  CUSTOM_API_FORBIDDEN_HEADERS,
  CUSTOM_API_ISSUE_CODES,
  CUSTOM_API_LIMITS,
  CUSTOM_API_SCHEMA_VERSION,
  CustomApiDefinitionError,
  checkCustomApiStreamRequest,
  customApiAuthSchema,
  customApiBodyPathProblem,
  customApiBodySchema,
  customApiCredentialHeader,
  customApiUrlHasCredentials,
  assertCustomApiDocumentFits,
  customApiBodyStringLeaves,
  renderCustomApiBody,
  customApiGraphqlProblem,
  customApiDefinitionSchema,
  customApiEnvironmentSchema,
  customApiFieldSchema,
  customApiIssues,
  customApiPagePlaceholders,
  customApiPaginationSchema,
  customApiReservedVariableId,
  customApiStoredDefinitionSchema,
  customApiStreamSchema,
  customApiVariableSchema,
  customApiWindowSchema,
  CUSTOM_API_VALUE_LENGTH,
  customApiConfigSchema,
  formatDataPath,
  readStoredCustomApiDefinition,
  PAGE_PLACEHOLDERS,
  parseDataPath,
  parsePlaceholders,
  readDataPath,
  suggestCustomApiFieldType,
  upgradeCustomApiDefinition,
  WINDOW_PLACEHOLDERS,
} from "@netrics/connector-sdk/custom-api";
export type {
  BodyPathProblem,
  CustomApiBodyWrite,
  DataPathSegment,
  GraphqlOperationProblem,
  CustomApiAuth,
  CustomApiBody,
  CustomApiJsonValue,
  CustomApiDefinition,
  CustomApiDefinitionErrorCode,
  CustomApiEnvironment,
  CustomApiField,
  CustomApiImages,
  CustomApiIssue,
  CustomApiIssueCode,
  CustomApiPagination,
  CustomApiFieldTypeSuggestion,
  CustomApiStream,
  CustomApiVariable,
  CustomApiWindow,
} from "@netrics/connector-sdk/custom-api";

// Definitions API (#803): workspace-scoped, versioned definitions. Requests
// carry the document as unknown JSON; the server validates it with
// upgradeCustomApiDefinition and answers the issues it finds.

/**
 * A definition's state (#1188): `draft` is unfinished work of the builder,
 * saved with only a name; it has no version, so no connection, picker or
 * sync can use it. `ready` is a definition with versions.
 */
export const customApiDefinitionStatusSchema = z.enum(["draft", "ready"]);
export type CustomApiDefinitionStatus = z.infer<
  typeof customApiDefinitionStatusSchema
>;

export const customApiDefinitionSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  projectId: z.uuid().nullable(),
  status: customApiDefinitionStatusSchema,
  /** 0 for a draft (it has no version yet). */
  currentVersion: z.number().int().min(0),
  archivedAt: z.iso.datetime().nullable(),
  connectionCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CustomApiDefinitionSummary = z.infer<
  typeof customApiDefinitionSummarySchema
>;

export const customApiDefinitionListResponseSchema = z.object({
  definitions: z.array(customApiDefinitionSummarySchema),
});
export type CustomApiDefinitionListResponse = z.infer<
  typeof customApiDefinitionListResponseSchema
>;

/**
 * A stored definition document in a response, one OpenAPI component.
 * Stored versions read back with their shape only: a version a later,
 * stricter rule rejects stays readable (readStoredCustomApiDefinition).
 */
export const customApiDocumentResponseSchema =
  customApiStoredDefinitionSchema.meta({ id: "CustomApiDefinition" });

export const customApiDefinitionResponseSchema = z.object({
  definition: customApiDefinitionSummarySchema.extend({
    // One OpenAPI component instead of a copy per route.
    document: customApiDocumentResponseSchema,
    datasetVersions: z.record(z.string(), z.number().int().positive()),
  }),
  /**
   * The instance's shortest refresh interval for a connection, in minutes
   * (NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES, #962). Returned by GET only.
   */
  minRefreshMinutes: z.number().int().positive().optional(),
});
export type CustomApiDefinitionResponse = z.infer<
  typeof customApiDefinitionResponseSchema
>;

export const createCustomApiDefinitionRequestSchema = z.object({
  projectId: z.uuid().optional(),
  document: z
    .unknown()
    .describe(
      "A custom API definition document (customApiDefinitionSchema); older schema versions are upgraded",
    ),
});
export type CreateCustomApiDefinitionRequest = z.infer<
  typeof createCustomApiDefinitionRequestSchema
>;

export const createCustomApiDefinitionVersionRequestSchema = z.object({
  baseVersion: z.number().int().positive(),
  document: z
    .unknown()
    .describe(
      "A custom API definition document (customApiDefinitionSchema); older schema versions are upgraded",
    ),
});
export type CreateCustomApiDefinitionVersionRequest = z.infer<
  typeof createCustomApiDefinitionVersionRequestSchema
>;

export const updateCustomApiDefinitionRequestSchema = z.object({
  projectId: z.uuid().nullable(),
});
export type UpdateCustomApiDefinitionRequest = z.infer<
  typeof updateCustomApiDefinitionRequestSchema
>;

export const customApiDefinitionListQuerySchema =
  projectFilterQuerySchema.extend({
    includeArchived: z.enum(["true", "false"]).optional(),
    /** Drafts (#1188) are listed only when asked: pickers never see them. */
    includeDrafts: z.enum(["true", "false"]).optional(),
  });
export type CustomApiDefinitionListQuery = z.infer<
  typeof customApiDefinitionListQuerySchema
>;

/** The custom API builder's steps, in order (#807). */
export const CUSTOM_API_BUILDER_STEPS = [
  "basics",
  "login",
  "request",
  "response",
  "paging",
  "review",
] as const;

/**
 * Saving a draft of a definition (#1188): the builder's input as it is,
 * from any step. Only the name is required; the input is checked for its
 * shape and size only, the full validation runs when the draft is
 * finished. `state` is the builder's own record of the input, opaque to
 * the server except where a login could hide: it never holds one. A
 * secret variable's value, a login header (Authorization,
 * Proxy-Authorization, Cookie) and a URL with a user name or password are
 * refused (400 custom_api_definition_draft_secret, with the field's path
 * as a definition names it); the last test answer and stored secret
 * names are dropped.
 */
export const saveCustomApiDefinitionDraftRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  projectId: z.uuid().nullable().optional(),
  /** The step the builder was on: opening the draft continues there. */
  step: z.enum(CUSTOM_API_BUILDER_STEPS),
  /**
   * The shape version of `state`, the builder's own: a later builder
   * upgrades an older one or says it cannot read it.
   */
  version: z.number().int().min(1).max(1_000),
  state: z
    .record(z.string(), z.json())
    .describe("The builder's input (at most 256 KiB as JSON)"),
});
export type SaveCustomApiDefinitionDraftRequest = z.infer<
  typeof saveCustomApiDefinitionDraftRequestSchema
>;

export const customApiDefinitionDraftSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  projectId: z.uuid().nullable(),
  step: z.enum(CUSTOM_API_BUILDER_STEPS),
  /** The shape version of `state` (0: none stored). */
  version: z.number().int().min(0),
  state: z.record(z.string(), z.json()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CustomApiDefinitionDraft = z.infer<
  typeof customApiDefinitionDraftSchema
>;

export const customApiDefinitionDraftResponseSchema = z.object({
  draft: customApiDefinitionDraftSchema,
});
export type CustomApiDefinitionDraftResponse = z.infer<
  typeof customApiDefinitionDraftResponseSchema
>;

/**
 * Finishing a draft (#1188): the complete document, validated as creating
 * a definition validates it; the draft becomes the definition's version 1.
 */
export const finishCustomApiDefinitionDraftRequestSchema =
  createCustomApiDefinitionRequestSchema.extend({
    /** Null: no project; absent: the draft's. */
    projectId: z.uuid().nullable().optional(),
  });
export type FinishCustomApiDefinitionDraftRequest = z.infer<
  typeof finishCustomApiDefinitionDraftRequestSchema
>;

export const customApiErrorResponseSchema = z.object({
  error: z.string(),
  issues: z
    .array(
      z.object({ path: z.string(), code: z.string(), message: z.string() }),
    )
    .max(20)
    .optional(),
  /**
   * 400 custom_api_read_only_unconfirmed (a draft test of a JSON-body POST,
   * ADR 0030 §2): the confirmation of exactly this request. Show the
   * method and body, ask "this request only reads data", and send the
   * test again with it as `readOnlyConfirmation`.
   */
  readOnlyConfirmation: z.string().optional(),
});
export type CustomApiErrorResponse = z.infer<
  typeof customApiErrorResponseSchema
>;

/**
 * A connection of a custom API definition (milestone 13): the version it
 * pins (default: the current one), the environment it reads, the values of
 * the definition's connection variables, and the credentials its login
 * method needs. Secret variables and credentials are input only: no
 * response ever carries them.
 */
export const createCustomApiConnectionRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  environmentId: z.string().min(1).max(40),
  /** Default: the definition's current version. */
  version: z.number().int().positive().optional(),
  /** The non-secret connection variables, by id. */
  variables: z.record(z.string(), z.string().min(1).max(500)).default({}),
  /** The secret connection variables, by id (input only). */
  secretVariables: z
    .record(z.string(), z.string().min(1).max(2_000))
    .default({}),
  /**
   * apiKey | token | username + password | clientId + clientSecret for the
   * OAuth logins (input only).
   */
  credentials: z.record(z.string(), z.string().min(1).max(4_096)).default({}),
  projectId: z.uuid().optional(),
  /** Overrides the definition's refresh interval, never below the instance minimum. */
  refreshMinutes: z.number().int().positive().max(10_080).optional(),
  retention: connectionRetentionChoiceSchema.optional(),
});
export type CreateCustomApiConnectionRequest = z.infer<
  typeof createCustomApiConnectionRequestSchema
>;

/**
 * The custom OAuth setup (#805): the redirect URI (`<WEB_ORIGIN>/oauth/
 * custom/callback`) a user registers at their own OAuth app. netrics cannot
 * own apps for APIs it does not know.
 */
export const customApiOAuthInfoResponseSchema = z.object({
  redirectUri: z.url(),
});
export type CustomApiOAuthInfoResponse = z.infer<
  typeof customApiOAuthInfoResponseSchema
>;

/** What a custom-api connection runs; null on bundled connectors. */
export const connectionCustomApiViewSchema = z.object({
  definitionId: z.uuid(),
  version: z.number().int().positive(),
  environmentId: z.string(),
  environmentName: z.string(),
  /** The definition's current version (#808). */
  currentVersion: z.number().int().positive(),
  /** A newer version exists; it is offered, never applied by itself. */
  updateAvailable: z.boolean(),
  /**
   * The login method needs secrets and none are stored, for example after
   * an update to a version that sends them to other hosts: the login has
   * to be entered again (custom OAuth: the client, then a sign-in).
   */
  loginMissing: z.boolean(),
});
export type ConnectionCustomApiView = z.infer<
  typeof connectionCustomApiViewSchema
>;

/**
 * What each stream of a custom-api connection's pinned version sends
 * (ADR 0030 §2), shown to everyone who can see the connection: the method,
 * path and, for POST, the body template. Bodies hold no secrets (secret
 * variables are only allowed in auth headers), only `{{ placeholders }}`.
 * A JSON body's read-only promise is its author's; netrics cannot verify
 * it. Only on single-connection responses: the list stays light.
 */
export const connectionCustomApiRequestSchema = z.object({
  stream: z.string(),
  name: z.string(),
  method: z.enum(["GET", "POST"]),
  path: z.string(),
  body: z
    .discriminatedUnion("kind", [
      z.object({
        kind: z.literal("json"),
        value: z.json(),
        readOnlyConfirmed: z.boolean(),
      }),
      z.object({
        kind: z.literal("graphql"),
        query: z.string(),
        variables: z.record(z.string(), z.json()),
      }),
    ])
    .nullable(),
});
export type ConnectionCustomApiRequest = z.infer<
  typeof connectionCustomApiRequestSchema
>;
