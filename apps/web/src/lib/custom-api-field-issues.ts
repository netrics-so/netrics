// Where the custom API builder's open issues are (plan Tasks 22 and 23):
// each issue of the steps (stepIssues) at the field that holds it, so the
// field shows it (aria-describedby) and "Before you continue" links to
// it. The rules are stepIssues'; this only places them.

import {
  CUSTOM_API_LIMITS,
  customApiAuthSchema,
  customApiEnvironmentSchema,
  customApiUrlHasCredentials,
  customApiPaginationSchema,
  customApiWindowSchema,
} from "@netrics/contracts";

import {
  bodyProblems,
  credentialNames,
  duplicateEnvironmentNames,
  headerNameInvalid,
  hostOf,
  issueValues,
  requestCheckIssues,
  stepIssues,
  templateIssues,
  usesWindow,
  type BuilderState,
  type BuilderStep,
} from "./custom-api-builder";

export interface FieldIssue {
  /** The id of the control (the one Field labels). */
  field: string;
  /** The step's issue this is part of (a stepIssues key). */
  key: string;
  /**
   * What the field says (a key of the customApi catalog): the issue's own
   * words, or a narrower one for the field.
   */
  message: string;
  /**
   * The field holds a value that is wrong (shown at once); an empty
   * required field is shown once it was left.
   */
  filled: boolean;
  /** Values for the message ({min}, {max}). */
  values?: Record<string, number | string>;
}

/** A zod issue of a setting's schema (the SDK's own rule). */
interface SchemaIssue {
  code: string;
  path: PropertyKey[];
  minimum?: unknown;
  maximum?: unknown;
  origin?: unknown;
  expected?: unknown;
}

/** Settings whose value is a place in the response or the body. */
const PATH_SETTINGS = new Set([
  "cursorPath",
  "path",
  "bodyPath",
  "offsetBodyPath",
  "limitBodyPath",
]);

/**
 * What a setting's schema problem says at its field (plan Task 23 fix
 * round): an empty value asks for one (once left); a value out of the
 * schema's range names the range the schema allows (its own bounds, so
 * the words never drift from the rule); a parameter name with a control
 * character and a place that is no path say so.
 */
export function schemaMessage(
  issue: SchemaIssue,
): Pick<FieldIssue, "message" | "filled" | "values"> {
  const number = (value: unknown) => Number(value);
  if (issue.code === "invalid_type" && issue.expected === "int")
    return { message: "fieldErrors.wholeNumber", filled: true };
  if (issue.code === "too_small" && issue.origin === "number")
    return {
      message: "fieldErrors.atLeast",
      filled: true,
      values: { min: number(issue.minimum) },
    };
  if (issue.code === "too_big" && issue.origin === "number")
    return {
      message: "fieldErrors.atMost",
      filled: true,
      values: { max: number(issue.maximum) },
    };
  if (issue.code === "too_big" && issue.origin === "string")
    return {
      message: "fieldErrors.tooLong",
      filled: true,
      values: { max: number(issue.maximum) },
    };
  if (issue.code === "custom")
    return PATH_SETTINGS.has(String(issue.path[0] ?? ""))
      ? { message: "fieldErrors.pickValue", filled: true }
      : { message: "fieldErrors.controlCharacters", filled: true };
  // Missing, or an empty text.
  return { message: "fieldErrors.required", filled: false };
}

/** The ids of the builder's fields, shared by the steps and the checks. */
export const FIELD_IDS = {
  name: "custom-api-name",
  environmentName: (index: number) => `custom-api-env-name-${index}`,
  baseUrl: (index: number) => `custom-api-base-url-${index}`,
  secret: (name: string) => `custom-api-secret-${name}`,
  secretVariable: (name: string) => `custom-api-secret-variable-${name}`,
  path: "custom-api-path",
  rowName: (kind: "query" | "headers", index: number) =>
    `custom-api-${kind}-${index}-name`,
  rowValue: (kind: "query" | "headers", index: number) =>
    `custom-api-${kind}-${index}-value`,
  variableLabel: (index: number) => `custom-api-variable-${index}-label`,
  variableValue: (index: number) => `custom-api-variable-${index}-value`,
  bodyJson: "custom-api-body-json",
  graphqlQuery: "custom-api-graphql-query",
  graphqlVariables: "custom-api-graphql-variables",
  // Response (plan Task 23).
  recordsTree: "custom-api-records-tree",
  /** The field mapping's own scroll region (a long list). */
  fieldMapping: "custom-api-field-mapping",
  fieldsTree: "custom-api-fields-tree",
  imageHosts: "custom-api-image-hosts",
  /** A mapped field's details (the field mapping's editor). */
  fieldDetail: (
    fieldId: string,
    part: "name" | "unit" | "currency" | "retention",
  ) => `custom-api-field-${fieldId}-${part}`,
  // Paging and time window.
  pagingMethod: "custom-api-paging",
  pageParam: "custom-api-page-param",
  pageSizeParam: "custom-api-page-size-param",
  pageSize: "custom-api-page-size",
  pageValueParam: (value: "cursor" | "offset" | "limit") =>
    `custom-api-${value}-param`,
  pageValueBodyPath: (value: "cursor" | "offset" | "limit") =>
    `custom-api-${value}-body-path`,
  limit: "custom-api-limit",
  firstPage: "custom-api-first-page",
  cursorPath: "custom-api-cursor-path",
  nextPath: "custom-api-next-path",
  window: "custom-api-window",
  stepDays: "custom-api-step-days",
  lookbackDays: "custom-api-lookback-days",
  windowFormat: "custom-api-window-format",
  // Schedule and review.
  refresh: "custom-api-refresh",
  backfill: "custom-api-backfill",
  readOnlySave: "custom-api-read-only-save",
} as const;

/** The Login step's settings fields, by the auth setting they edit. */
const AUTH_FIELDS: Record<string, string> = {
  name: "custom-api-key-name",
  headerName: "custom-api-bearer-header",
  prefix: "custom-api-bearer-prefix",
  authorizeUrl: "custom-api-authorize-url",
  tokenUrl: "custom-api-token-url",
  revokeUrl: "custom-api-revoke-url",
  scopes: "custom-api-scopes",
};
const URL_SETTINGS = new Set(["authorizeUrl", "tokenUrl", "revokeUrl"]);

function basicsFields(state: BuilderState): FieldIssue[] {
  const out: FieldIssue[] = [];
  if (!state.name.trim())
    out.push({
      field: FIELD_IDS.name,
      key: "issues.nameRequired",
      message: "issues.nameRequired",
      filled: false,
    });
  const duplicates = duplicateEnvironmentNames(state);
  const ids = new Set<string>();
  state.environments.forEach((environment, index) => {
    const url = environment.baseUrl.trim();
    const host = /^https:\/\//i.test(url) ? hostOf(url) : null;
    if (customApiUrlHasCredentials(url))
      out.push({
        field: FIELD_IDS.baseUrl(index),
        key: "issues.baseUrlCredentials",
        message: "issues.baseUrlCredentials",
        filled: true,
      });
    else if (!host)
      out.push({
        field: FIELD_IDS.baseUrl(index),
        key: "issues.baseUrlHttps",
        message: "issues.baseUrlHttps",
        filled: url !== "",
      });
    else if (!customApiEnvironmentSchema.shape.baseUrl.safeParse(url).success)
      out.push({
        field: FIELD_IDS.baseUrl(index),
        key: "issues.baseUrlInvalid",
        message: "issues.baseUrlInvalid",
        filled: true,
      });
    if (!environment.name.trim())
      out.push({
        field: FIELD_IDS.environmentName(index),
        key: "issues.environmentName",
        message: "issues.environmentName",
        filled: false,
      });
    else if (duplicates.has(index) || ids.has(environment.id))
      out.push({
        field: FIELD_IDS.environmentName(index),
        key: "issues.environmentDuplicate",
        message: "fieldErrors.environmentDuplicate",
        filled: true,
      });
    ids.add(environment.id);
  });
  return out;
}

function loginFields(
  state: BuilderState,
  typed: Readonly<Record<string, string>>,
): FieldIssue[] {
  const out: FieldIssue[] = [];
  const parsed = customApiAuthSchema.safeParse(state.auth);
  if (!parsed.success) {
    const seen = new Set<string>();
    for (const issue of parsed.error.issues) {
      const setting = String(issue.path[0] ?? "");
      const field = AUTH_FIELDS[setting];
      if (!field || seen.has(field)) continue;
      seen.add(field);
      const value = (state.auth as unknown as Record<string, unknown>)[setting];
      const filled = Array.isArray(value)
        ? value.length > 0
        : typeof value === "string" && value.trim() !== "";
      out.push({
        field,
        key: "issues.loginSettings",
        message: !filled
          ? "fieldErrors.required"
          : URL_SETTINGS.has(setting)
            ? typeof value === "string" && customApiUrlHasCredentials(value)
              ? "fieldErrors.urlCredentials"
              : "fieldErrors.httpsUrl"
            : "issues.loginSettings",
        filled,
      });
    }
  }
  const stored = new Set(state.secretsSet);
  for (const name of credentialNames(state.auth))
    if (!stored.has(name) && !typed[name])
      out.push({
        field: FIELD_IDS.secret(name),
        key: "issues.secretMissing",
        message: "fieldErrors.secretMissing",
        filled: false,
      });
  return out;
}

function requestFields(
  state: BuilderState,
  typed: Readonly<Record<string, string>>,
): FieldIssue[] {
  const out: FieldIssue[] = [];
  const add = (field: string, key: string, filled: boolean, message = key) =>
    out.push({ field, key, message, filled });
  const path = state.stream.path.trim();
  if (!path.startsWith("/"))
    add(FIELD_IDS.path, "issues.pathSlash", path !== "");
  for (const key of templateIssues(state.stream.path, state))
    add(FIELD_IDS.path, key, true);
  for (const kind of ["query", "headers"] as const)
    state.stream[kind].forEach((row, index) => {
      const name = row.key.trim();
      if (!name) add(FIELD_IDS.rowName(kind, index), "issues.rowName", false);
      else if (kind === "headers" && name.toLowerCase() === "authorization")
        add(FIELD_IDS.rowName(kind, index), "issues.authHeader", true);
      else if (kind === "headers" && headerNameInvalid(name))
        add(FIELD_IDS.rowName(kind, index), "issues.headerInvalid", true);
      for (const key of templateIssues(row.value, state))
        add(FIELD_IDS.rowValue(kind, index), key, true);
    });
  const ids = new Set<string>();
  const stored = new Set(state.secretsSet);
  state.variables.forEach((variable, index) => {
    if (!variable.label.trim() || !variable.id)
      add(FIELD_IDS.variableLabel(index), "issues.variableLabel", false);
    else if (ids.has(variable.id))
      add(FIELD_IDS.variableLabel(index), "issues.variableDuplicate", true);
    ids.add(variable.id);
    if (variable.secret && variable.id && !stored.has(variable.id))
      if (!typed[variable.id])
        add(
          FIELD_IDS.secretVariable(variable.id),
          "issues.secretValueMissing",
          false,
          "fieldErrors.secretMissing",
        );
    if (!variable.secret && variable.id && !variable.value.trim())
      add(FIELD_IDS.variableValue(index), "issues.variableValue", false);
  });
  const problems = bodyProblems(state);
  if (problems.json === "syntax")
    add(
      FIELD_IDS.bodyJson,
      "issues.bodyJson",
      true,
      "request.bodyErrors.syntax",
    );
  if (problems.json === "limits")
    add(
      FIELD_IDS.bodyJson,
      "issues.bodyLimits",
      true,
      "request.bodyErrors.limits",
    );
  if (problems.query === "empty")
    add(
      FIELD_IDS.graphqlQuery,
      "issues.graphqlQuery",
      false,
      "request.bodyErrors.empty",
    );
  if (problems.query === "limits")
    add(FIELD_IDS.graphqlQuery, "issues.bodyLimits", true);
  if (problems.variables === "syntax" || problems.variables === "object")
    add(
      FIELD_IDS.graphqlVariables,
      "issues.graphqlVariables",
      true,
      `request.bodyErrors.variables.${problems.variables}`,
    );
  if (problems.variables === "limits")
    add(
      FIELD_IDS.graphqlVariables,
      "issues.bodyLimits",
      true,
      "request.bodyErrors.variables.limits",
    );
  if (state.stream.method === "POST")
    for (const issue of requestCheckIssues(state)) {
      const where = issue.path.join(".");
      const field = where.startsWith("request.body.variables")
        ? FIELD_IDS.graphqlVariables
        : where.startsWith("request.body")
          ? FIELD_IDS.bodyJson
          : issue.code === "placeholder_page_in_post_path"
            ? FIELD_IDS.path
            : null;
      if (field) add(field, `issues.codes.${issue.code}`, true);
    }
  return out;
}

/**
 * The issues of a step at their fields (Basics, Login and Request; the
 * other steps have none placed yet). `typed`: secrets typed and not yet
 * saved, which Continue saves (no issue at their field).
 */

/**
 * The field of a pagination setting (a property of the pagination
 * object), or null. The page values' parameter and body path have one
 * field each, by value (cursor, offset, limit).
 */
export function pagingField(
  state: BuilderState,
  property: string,
): string | null {
  const type = state.stream.pagination.type;
  switch (property) {
    case "param":
      return type === "page_number"
        ? FIELD_IDS.pageParam
        : type === "cursor"
          ? FIELD_IDS.pageValueParam("cursor")
          : null;
    case "sizeParam":
      return FIELD_IDS.pageSizeParam;
    case "size":
      return FIELD_IDS.pageSize;
    case "offsetParam":
      return FIELD_IDS.pageValueParam("offset");
    case "limitParam":
      return FIELD_IDS.pageValueParam("limit");
    case "bodyPath":
      return FIELD_IDS.pageValueBodyPath("cursor");
    case "offsetBodyPath":
      return FIELD_IDS.pageValueBodyPath("offset");
    case "limitBodyPath":
      return FIELD_IDS.pageValueBodyPath("limit");
    case "limit":
      return FIELD_IDS.limit;
    case "firstPage":
      return FIELD_IDS.firstPage;
    case "cursorPath":
      return FIELD_IDS.cursorPath;
    case "path":
      return type === "next_url" ? FIELD_IDS.nextPath : null;
    default:
      return null;
  }
}

/** The field of a time window setting, or null. */
function windowField(property: string): string | null {
  switch (property) {
    case "stepDays":
      return FIELD_IDS.stepDays;
    case "lookbackDays":
      return FIELD_IDS.lookbackDays;
    case "paramFormat":
      return FIELD_IDS.windowFormat;
    default:
      return null;
  }
}

/** Paging and time window (plan Task 23): each setting's problem at it. */
function pagingFields(state: BuilderState): FieldIssue[] {
  const out: FieldIssue[] = [];
  const pagination = customApiPaginationSchema.safeParse(
    state.stream.pagination,
  );
  if (!pagination.success)
    for (const issue of pagination.error.issues) {
      const field = pagingField(state, String(issue.path[0] ?? ""));
      if (field)
        out.push({
          field,
          key: "issues.pagingSettings",
          ...schemaMessage(issue),
        });
    }
  const window = customApiWindowSchema.safeParse(state.stream.window);
  if (!window.success)
    for (const issue of window.error.issues) {
      const field = windowField(String(issue.path[0] ?? ""));
      if (field)
        out.push({
          field,
          key: "issues.windowSettings",
          ...schemaMessage(issue),
        });
    }
  if (state.stream.window.type === "none" && usesWindow(state))
    out.push({
      field: FIELD_IDS.window,
      key: "issues.windowNeeded",
      message: "issues.windowNeeded",
      filled: true,
    });
  // The SDK's paging rules, at the setting they are about.
  for (const issue of requestCheckIssues(state)) {
    if (issue.path[0] !== "pagination") continue;
    const field = pagingField(state, String(issue.path[1] ?? ""));
    if (field)
      out.push({
        field,
        key: `issues.codes.${issue.code}`,
        message: `issues.codes.${issue.code}`,
        filled: true,
      });
  }
  return out;
}

/**
 * Response: more fields than a data set keeps, and marks that do not fit
 * their field (a saved definition's), at the mapping.
 */
function responseFields(state: BuilderState): FieldIssue[] {
  const keys = stepIssues(state, "response").filter((key) =>
    [
      "issues.tooManyFields",
      "issues.timeFieldNotDate",
      "issues.keyFieldJson",
    ].includes(key),
  );
  const values = issueValues(state);
  return keys.map((key) => ({
    field: FIELD_IDS.fieldMapping,
    key,
    message: key,
    filled: true,
    values,
  }));
}

/** Schedule and review: the refresh interval and the read-only question. */
function reviewFields(state: BuilderState): FieldIssue[] {
  const out: FieldIssue[] = [];
  const minutes = state.defaults.refreshMinutes;
  if (
    !Number.isInteger(minutes) ||
    minutes < CUSTOM_API_LIMITS.refreshMinutesMin ||
    minutes > CUSTOM_API_LIMITS.refreshMinutesMax
  )
    out.push({
      field: FIELD_IDS.refresh,
      key: "issues.refreshRange",
      message: "issues.refreshRange",
      filled: true,
    });
  // History to load lives here, though the window is Paging's: its
  // problem blocks the save (the definition is invalid) and shows at it.
  const window = customApiWindowSchema.safeParse(state.stream.window);
  if (!window.success)
    for (const issue of window.error.issues)
      if (issue.path[0] === "backfillDays")
        out.push({
          field: FIELD_IDS.backfill,
          key: "issues.definitionInvalid",
          ...schemaMessage(issue),
        });
  return out;
}

export function fieldIssues(
  state: BuilderState,
  step: BuilderStep,
  typed: Readonly<Record<string, string>> = {},
): FieldIssue[] {
  switch (step) {
    case "basics":
      return basicsFields(state);
    case "login":
      return loginFields(state, typed);
    case "request":
      return requestFields(state, typed);
    case "response":
      return responseFields(state);
    case "paging":
      return pagingFields(state);
    case "review":
      return reviewFields(state);
    default:
      return [];
  }
}

/**
 * The field a refused request's issue names (its document path, such as
 * "auth.tokenUrl" or "environments.1.baseUrl"), or null when no field of
 * the builder holds it (Basics, Login, Request, Paging and the refresh
 * interval).
 */
export function fieldOfPath(path: string, state: BuilderState): string | null {
  const parts = path.split(".");
  if (parts[0] === "name" && parts.length === 1) return FIELD_IDS.name;
  if (parts[0] === "environments") {
    const index = Number(parts[1]);
    if (!Number.isInteger(index) || !state.environments[index]) return null;
    if (parts[2] === "baseUrl") return FIELD_IDS.baseUrl(index);
    if (parts[2] === "name" && state.environments.length > 1)
      return FIELD_IDS.environmentName(index);
    return null;
  }
  if (parts[0] === "auth") {
    const setting = parts[1] ?? "";
    if (setting === "credentials" || setting === "secrets") {
      const name = parts[2];
      return name && credentialNames(state.auth).includes(name)
        ? FIELD_IDS.secret(name)
        : null;
    }
    return AUTH_FIELDS[setting] ?? null;
  }
  if (
    parts[0] === "streams" &&
    parts[2] === "request" &&
    parts[3] === "path" &&
    parts.length === 4
  )
    return FIELD_IDS.path;
  // A request header by its name (a header a draft may not keep, #1188):
  // the first row with that name.
  if (
    parts[0] === "streams" &&
    parts[2] === "request" &&
    parts[3] === "headers"
  ) {
    const name = parts.slice(4).join(".").toLowerCase();
    const index = state.stream.headers.findIndex(
      (row) => row.key.trim().toLowerCase() === name,
    );
    return index < 0 || !name ? null : FIELD_IDS.rowName("headers", index);
  }
  if (parts[0] === "variables" && parts[2] === "value" && parts.length === 3) {
    const index = Number(parts[1]);
    return Number.isInteger(index) && state.variables[index]
      ? FIELD_IDS.variableValue(index)
      : null;
  }
  if (parts[0] === "streams" && parts[2] === "fields" && parts[4]) {
    // A field's details (the field mapping, plan Task 23).
    const field = state.stream.fields[Number(parts[3])];
    if (!field || parts.length !== 5) return null;
    const part = (
      {
        name: "name",
        unit: "unit",
        currencyField: "currency",
        retentionDays: "retention",
      } as const
    )[parts[4] as "name"];
    return part ? FIELD_IDS.fieldDetail(field.id, part) : null;
  }
  if (parts[0] === "streams" && parts[2] === "pagination" && parts[3])
    return pagingField(state, parts[3]);
  if (parts[0] === "streams" && parts[2] === "window" && parts[3])
    return windowField(parts[3]);
  if (parts[0] === "defaults" && parts[1] === "refreshMinutes")
    return FIELD_IDS.refresh;
  return null;
}
