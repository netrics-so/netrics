import { stdSerializers } from "pino";

// Log serializers for every process (API, worker, scheduler). drizzle-orm
// wraps a failed query in an error whose message ends in "params: …" and
// which carries the bound values in `params`; postgres.js errors carry
// `parameters`. Those values are user content (an uploaded image's bytes,
// its name, anything else a query writes) and never belong in a log line
// (#217). The SQL text and the SQLSTATE stay, so failures remain readable.

const VALUE_KEYS = new Set(["params", "parameters"]);
const MESSAGE_PARAMS = /\nparams:[\s\S]*$/;
const STACK_PARAMS = /\nparams:[\s\S]*?(?=\n {4}at |$)/;
const MAX_DEPTH = 8;

function scrub(value: unknown, depth: number): unknown {
  if (value === null || typeof value !== "object" || depth > MAX_DEPTH) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrub(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (VALUE_KEYS.has(key)) {
      continue;
    }
    if (key === "message" && typeof field === "string") {
      clean[key] = field.replace(MESSAGE_PARAMS, "");
    } else if (key === "stack" && typeof field === "string") {
      clean[key] = field.replace(STACK_PARAMS, "");
    } else {
      clean[key] = scrub(field, depth + 1);
    }
  }
  return clean;
}

export interface SerializedError {
  type: string;
  message: string;
  stack: string;
  [key: string]: unknown;
}

/** pino's error serializer without bound query values. */
export function errorSerializer(error: Error): SerializedError {
  return scrub(stdSerializers.err(error), 0) as SerializedError;
}

/**
 * The parts of a request a log line may hold. Fastify passes its request
 * (with `host` and `ip`); its types name the raw IncomingMessage, which
 * fits too.
 */
export interface RequestLike {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  host?: string;
  ip?: string;
  socket?: { remotePort?: number } | null;
}

export interface SerializedRequest {
  method?: string;
  url?: string;
  version?: string;
  host?: string;
  remoteAddress?: string;
  remotePort?: number;
  [key: string]: unknown;
}

export const REDACTED = "[redacted]";

/** What a request URL the serializer cannot read is logged as. */
export const UNPARSEABLE = "[unparseable]";

// Paths whose segment after a prefix is a secret: the library's password
// reset link (/api/auth/reset-password/<token>) and an invitation's preview
// and accept routes (/v1/invitations/<token>[/accept]). A workspace's own
// invitation routes (/v1/workspaces/<id>/invitations/<id>) carry an id, not
// a secret, and keep it. Matched on the decoded segments of the path
// without empty ones, so an absolute-form target, a doubled slash or a
// percent-encoded letter or slash names the same route.
const SECRET_AFTER: ReadonlyArray<ReadonlyArray<string>> = [
  ["api", "auth", "reset-password"],
  ["v1", "invitations"],
];

const ABSOLUTE_FORM = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i;

/** The path's segments, decoded and without empty ones; null if unreadable. */
function pathSegments(path: string): string[] | null {
  const local = path.replace(ABSOLUTE_FORM, "");
  if (!local.startsWith("/")) {
    return null;
  }
  try {
    return decodeURIComponent(local)
      .split("/")
      .filter((segment) => segment.length > 0);
  } catch {
    // A malformed percent-escape.
    return null;
  }
}

/**
 * A request URL as a log line may hold it: the path (decoded, without the
 * scheme and host of an absolute-form target and without empty segments)
 * with any secret segment replaced, and the query's parameter names with
 * every value replaced (`?token=…&next=…` becomes
 * `?token=[redacted]&next=[redacted]`). A query value is never logged:
 * links carry tokens, codes and addresses there, and which of them a route
 * takes changes with the route. A URL whose path cannot be read is logged
 * as `[unparseable]`, never as it came.
 */
export function redactUrl(url: string): string {
  const at = url.indexOf("?");
  const rawPath = at < 0 ? url : url.slice(0, at);
  const hash = rawPath.indexOf("#");
  const segments = pathSegments(hash < 0 ? rawPath : rawPath.slice(0, hash));
  if (segments === null) {
    return UNPARSEABLE;
  }
  for (const prefix of SECRET_AFTER) {
    const matches = prefix.every(
      (part, i) => segments[i]?.toLowerCase() === part,
    );
    if (matches && segments.length > prefix.length) {
      segments[prefix.length] = REDACTED;
    }
  }
  const path = `/${segments.join("/")}${hash < 0 ? "" : `#${REDACTED}`}`;
  if (at < 0) {
    return path;
  }
  const names = url
    .slice(at + 1)
    .split("&")
    .filter((pair) => pair.length > 0)
    .map((pair) => {
      // A part without "=" is a value on its own (`?<token>`).
      const equals = pair.indexOf("=");
      return equals < 0 ? REDACTED : `${pair.slice(0, equals)}=${REDACTED}`;
    });
  return names.length > 0 ? `${path}?${names.join("&")}` : path;
}

/** Fastify's request serializer with the URL redacted (redactUrl). */
export function requestSerializer(request: RequestLike): SerializedRequest {
  const version = request.headers?.["accept-version"];
  return {
    method: request.method,
    url: request.url === undefined ? undefined : redactUrl(request.url),
    version: Array.isArray(version) ? version[0] : version,
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

export const logSerializers = { err: errorSerializer, req: requestSerializer };
