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

// Paths whose last segments are a secret: the library's password reset
// link (/api/auth/reset-password/<token>) and an invitation's preview and
// accept routes (/v1/invitations/<token>[/accept]). A workspace's own
// invitation routes (/v1/workspaces/<id>/invitations/<id>) carry an id, not
// a secret, and keep it.
const SECRET_PATH_SEGMENTS: ReadonlyArray<RegExp> = [
  /^(\/api\/auth\/reset-password\/)[^/]+/,
  /^(\/v1\/invitations\/)[^/]+/,
];

/**
 * A request URL as a log line may hold it: the path with any secret
 * segment replaced, and the query's parameter names with every value
 * replaced (`?token=…&next=…` becomes `?token=[redacted]&next=[redacted]`).
 * A query value is never logged: links carry tokens, codes and addresses
 * there, and which of them a route takes changes with the route.
 */
export function redactUrl(url: string): string {
  const at = url.indexOf("?");
  let path = at < 0 ? url : url.slice(0, at);
  for (const pattern of SECRET_PATH_SEGMENTS) {
    path = path.replace(pattern, `$1${REDACTED}`);
  }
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
