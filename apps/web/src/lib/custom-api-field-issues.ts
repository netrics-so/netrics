// Where the custom API builder's open issues are (plan Task 22): each
// issue of the Basics, Login and Request steps (stepIssues) at the field
// that holds it, so the field shows it (aria-describedby) and "Before you
// continue" links to it. The rules are stepIssues'; this only places them.

import {
  customApiAuthSchema,
  customApiEnvironmentSchema,
} from "@netrics/contracts";

import {
  bodyProblems,
  credentialNames,
  duplicateEnvironmentNames,
  headerNameInvalid,
  hostOf,
  requestCheckIssues,
  templateIssues,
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
    if (!host)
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
            ? "fieldErrors.httpsUrl"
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
    default:
      return [];
  }
}

/**
 * The field a refused request's issue names (its document path, such as
 * "auth.tokenUrl" or "environments.1.baseUrl"), or null when no field of
 * the Basics, Login or Request step holds it.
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
  return null;
}
