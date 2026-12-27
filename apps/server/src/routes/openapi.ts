import type { FastifyInstance } from "fastify";
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import swagger from "@fastify/swagger";
import { z } from "zod";

import { errorResponseSchema } from "@netrics/contracts";

// Error codes each route documents. Every session route can also answer 401
// (added automatically), and workspace-scoped routes 404 for non-members.
type ErrorStatus =
  400 | 403 | 404 | 409 | 410 | 413 | 415 | 422 | 429 | 502 | 503;

const ERROR_DESCRIPTIONS: Record<ErrorStatus | 401, string> = {
  400: "Invalid request",
  401: "No valid session or token",
  403: "Role does not allow this action",
  404: "Not found (also for workspaces the caller is not a member of)",
  409: "Conflict",
  410: "No longer valid",
  413: "Request body too large",
  415: "Unsupported media type",
  422: "Unprocessable request",
  429: "Too many requests; try again later",
  502: "Upstream failure",
  503: "Took too long; try again later",
};

/** The 413 of a request body past the limit (http-hardening). */
const BODY_TOO_LARGE = "payload_too_large: the request body is too large";

export interface RouteDoc {
  summary: string;
  tags: string[];
  body?: z.ZodType;
  querystring?: z.ZodType;
  /**
   * Request headers the route reads (names lower-case). Validated like the
   * body; headers it does not name pass through untouched.
   */
  headers?: z.ZodType;
  /** Success response; omit for 204 No Content. */
  response?: z.ZodType;
  /** The success status of `response`: 200 (default) or 201 Created. */
  responseStatus?: 200 | 201;
  errors?: ErrorStatus[];
  /** A richer error body for some statuses (it still has `error`). */
  errorSchemas?: Partial<Record<ErrorStatus, z.ZodType>>;
  /** A route's own description of an error status (else the common one). */
  errorDescriptions?: Partial<Record<ErrorStatus, string>>;
  /** Public route (no session): no 401 documented. */
  public?: boolean;
  /** Admin API: instance-admin session or a scoped service bearer token. */
  admin?: boolean;
  /** Device API: a device access token (ADR 0011), no session. */
  device?: boolean;
  /** Conditional GET: answers 304 when If-None-Match holds the ETag. */
  notModified?: boolean;
}

function securityFor(doc: RouteDoc): Array<Record<string, string[]>> {
  if (doc.device) {
    return [{ bearer: [] }];
  }
  return doc.admin ? [{ session: [] }, { bearer: [] }] : [{ session: [] }];
}

/**
 * Route schema for validation (body, querystring), response serialization
 * and the generated OpenAPI document. Path parameters are validated in the
 * handlers on purpose: a malformed id must answer 404 like an unknown one, so
 * the API reveals nothing about which ids exist.
 */
export function routeSchema(doc: RouteDoc) {
  const errors = new Set<ErrorStatus | 401>(doc.errors ?? []);
  if (!doc.public) {
    errors.add(401);
  }
  // Every device API route has a request limit per device (#829).
  if (doc.device) {
    errors.add(429);
  }
  if (doc.body || doc.querystring || doc.headers) {
    errors.add(400);
  }
  const response: Record<number, z.ZodType> = doc.response
    ? { [doc.responseStatus ?? 200]: doc.response }
    : { 204: z.null().describe("No content") };
  if (doc.notModified) {
    response[304] = z
      .null()
      .describe("Not modified: If-None-Match holds the current ETag");
  }
  for (const status of errors) {
    const schema =
      status === 401 ? undefined : doc.errorSchemas?.[status as ErrorStatus];
    const own =
      status === 401
        ? undefined
        : doc.errorDescriptions?.[status as ErrorStatus];
    response[status] = (schema ?? errorResponseSchema).describe(
      // A route with a body answers 413 for a body past the limit too
      // (#923), next to its own causes.
      own && status === 413 && doc.body
        ? `${BODY_TOO_LARGE}; ${own}`
        : (own ?? ERROR_DESCRIPTIONS[status]),
    );
  }
  return {
    summary: doc.summary,
    tags: doc.tags,
    ...(doc.body ? { body: doc.body } : {}),
    ...(doc.querystring ? { querystring: doc.querystring } : {}),
    ...(doc.headers ? { headers: doc.headers } : {}),
    response,
    ...(doc.public ? {} : { security: securityFor(doc) }),
  };
}

/** Installs zod validation/serialization and the OpenAPI generator. */
export async function registerOpenApi(
  app: FastifyInstance,
  version: string,
): Promise<void> {
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "netrics API",
        version,
        description:
          "REST API of a netrics installation. Integrations and scripts " +
          "authenticate with a service-account token in `Authorization: " +
          "Bearer nt_…`; on netrics cloud they use https://api.netrics.so. " +
          "Browser clients " +
          "authenticate with the session cookie issued by /api/auth through " +
          "the web origin; mutating requests from browsers must come from " +
          "the configured web origin.",
      },
      // Paths carry their /v1 prefix, so each server URL is an origin
      // (ADR 0013, #158).
      servers: [
        { url: "https://api.netrics.so", description: "netrics cloud" },
        {
          url: "{scheme}://{host}",
          description:
            "Self-hosted: the installation's web origin, which proxies " +
            "/v1 to the API, or a separate API host if one is set up.",
          variables: {
            scheme: { enum: ["https", "http"], default: "https" },
            host: {
              default: "netrics.example.com",
              description: "Host (and port, if not the default) to reach.",
            },
          },
        },
      ],
      components: {
        securitySchemes: {
          session: {
            type: "apiKey",
            in: "cookie",
            name: "better-auth.session_token",
          },
          bearer: {
            type: "http",
            scheme: "bearer",
            description:
              "Service-account or device token (nt_…), created by the " +
              "operator CLI or device pairing.",
          },
        },
      },
    },
    transform: jsonSchemaTransform,
    transformObject: (document) =>
      "openapiObject" in document
        ? optionalNullableBodies(jsonSchemaTransformObject(document))
        : document.swaggerObject,
  });
}

interface OpenApiOperation {
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: { anyOf?: unknown[] } }>;
  };
}

/**
 * A route whose body schema is nullish (`schema.nullish()`) accepts a
 * request without a body: Fastify hands its validator null then. The
 * document says so as an optional body of the object schema, instead of a
 * required body that may be JSON null.
 */
export function optionalNullableBodies<
  T extends { paths?: Record<string, unknown> },
>(document: T): T {
  for (const path of Object.values(document.paths ?? {})) {
    for (const operation of Object.values(
      path as Record<string, OpenApiOperation>,
    )) {
      const body = operation.requestBody;
      const media = body?.content?.["application/json"];
      const variants = media?.schema?.anyOf;
      if (!body || !media || !variants || variants.length !== 2) {
        continue;
      }
      const isNull = (variant: unknown) =>
        (variant as { type?: unknown }).type === "null";
      const object = variants.find((variant) => !isNull(variant));
      if (object && variants.some(isNull)) {
        body.required = false;
        media.schema = object as { anyOf?: unknown[] };
      }
    }
  }
  return document;
}
