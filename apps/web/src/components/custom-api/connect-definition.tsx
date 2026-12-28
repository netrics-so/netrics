"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import type {
  ConnectionDetail,
  CustomApiDefinitionResponse,
} from "@netrics/contracts";
import { SYNC_INTERVAL_MAX_SECONDS, type Locale } from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { SecretInput } from "@netrics/ui/components/secret-input";

import {
  errorDetail,
  LoadErrorBanner,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
// The sync interval's rules: presets, custom minutes, bounds.
import {
  durationLabel,
  resolveSyncInterval,
  syncIntervalPresets,
  type SyncIntervalChoice,
  type SyncIntervalLimits,
} from "@/lib/sync-interval";
import { updateConnection } from "@/lib/api";
import {
  connectDefinition,
  CustomApiRequestError,
  startCustomOAuth,
} from "@/lib/custom-api";
import { credentialNames, PLAIN_CREDENTIALS } from "@/lib/custom-api-builder";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { projectChoices } from "@/lib/project-scope";
import { useSourcesChanged } from "@/lib/sources-changed";

import { useCredentialEntries } from "./step-login";

type Definition = CustomApiDefinitionResponse["definition"];

export type ConnectClient = {
  connectDefinition: typeof connectDefinition;
  startCustomOAuth: typeof startCustomOAuth;
  updateConnection: typeof updateConnection;
};

/** What "Connect" sends: values split into plain, secret and the login's credentials. */
export function connectRequest(
  definition: Definition,
  input: {
    name: string;
    environmentId: string;
    values: Readonly<Record<string, string>>;
    secrets: Readonly<Record<string, string>>;
    projectId: string | null;
    /** An interval of the connection's own (#962); null: the definition's. */
    refreshMinutes?: number | null;
  },
) {
  const document = definition.document;
  const variables: Record<string, string> = {};
  const secretVariables: Record<string, string> = {};
  for (const variable of document.variables) {
    if (variable.secret) {
      const value = input.secrets[variable.id];
      if (value) secretVariables[variable.id] = value;
    } else {
      const value = input.values[variable.id]?.trim();
      if (value) variables[variable.id] = value;
    }
  }
  const credentials: Record<string, string> = {};
  for (const name of credentialNames(document.auth)) {
    const value = input.secrets[name];
    if (value) credentials[name] = value;
  }
  return {
    name: input.name.trim(),
    environmentId: input.environmentId,
    variables,
    secretVariables,
    credentials,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.refreshMinutes ? { refreshMinutes: input.refreshMinutes } : {}),
  };
}

/** NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES when an older API does not say. */
const DEFAULT_MIN_REFRESH_MINUTES = 15;

/**
 * A custom API connection's interval bounds (#962): the instance minimum,
 * at most 7 days, the definition's interval (never below the minimum) as
 * the default.
 */
export function connectIntervalLimits(
  definition: Definition,
  minRefreshMinutes: number = DEFAULT_MIN_REFRESH_MINUTES,
): SyncIntervalLimits {
  const minSeconds = minRefreshMinutes * 60;
  return {
    minSeconds,
    maxSeconds: SYNC_INTERVAL_MAX_SECONDS,
    defaultSeconds: Math.max(
      definition.document.defaults.refreshMinutes * 60,
      minSeconds,
    ),
  };
}

/**
 * Creates the connection (unless an earlier attempt did) and, for OAuth
 * (authorization code), starts its sign-in.
 */
export async function connectAndSignIn(
  api: ConnectClient,
  input: {
    workspaceId: string;
    definitionId: string;
    /** Created by an earlier attempt: not created again. */
    connectionId: string | null;
    oauth: boolean;
    body: ReturnType<typeof connectRequest>;
    onCreated: (connection: ConnectionDetail) => void;
  },
): Promise<{
  connectionId: string;
  connection: ConnectionDetail | null;
  authorizationUrl: string | null;
}> {
  let connectionId = input.connectionId;
  let connection: ConnectionDetail;
  if (connectionId !== null) {
    // A retry: the connection takes the form as it is now. An OAuth
    // connection keeps its environment (its grant is bound to it, C-G4); a
    // new client ID there leaves it needing the sign-in that follows
    // (purpose reauthorize).
    const { body } = input;
    ({ connection } = await api.updateConnection(
      input.workspaceId,
      connectionId,
      {
        name: body.name,
        config: body.variables,
        projectId: body.projectId ?? null,
        ...(input.oauth ? {} : { customApiEnvironmentId: body.environmentId }),
        ...(Object.keys(body.credentials).length
          ? { credentials: body.credentials }
          : {}),
        ...(!input.oauth && Object.keys(body.secretVariables).length
          ? { secretVariables: body.secretVariables }
          : {}),
        syncIntervalSeconds: body.refreshMinutes
          ? body.refreshMinutes * 60
          : null,
      },
    ));
  } else {
    ({ connection } = await api.connectDefinition(
      input.workspaceId,
      input.definitionId,
      input.body,
    ));
    connectionId = connection.id;
    input.onCreated(connection);
  }
  if (!input.oauth) return { connectionId, connection, authorizationUrl: null };
  const { authorizationUrl } = await api.startCustomOAuth(
    input.workspaceId,
    connectionId,
  );
  return { connectionId, connection, authorizationUrl };
}

/** The fields a refusal can name. */
export type ConnectField =
  "name" | "environment" | `value:${string}` | `secret:${string}`;

/**
 * Where a refused connect shows (plan Task 20): at the field it names
 * (the login, a connection value, the environment, the name), else as
 * the form's banner. `fields` are the form's fields in their order.
 */
export function connectProblem(
  cause: unknown,
  locale: Locale,
  fields: {
    environment: boolean;
    values: string[];
    secretValues: string[];
    credentials: string[];
  },
): { field: ConnectField; text: string } | { banner: ErrorDetail } {
  const detail = errorDetail(cause, locale);
  const code = cause instanceof CustomApiRequestError ? cause.code : null;
  const issue = cause instanceof CustomApiRequestError ? cause.issues[0] : null;
  if (issue?.path === "name") return { field: "name", text: detail.text };
  const secret = (name: string | undefined) =>
    name === undefined
      ? null
      : ({ field: `secret:${name}`, text: detail.text } as const);
  if (
    code === "custom_api_credentials_invalid" ||
    code === "custom_api_token_failed"
  ) {
    // The secret credential (a client secret, not its plain client ID).
    const found = secret(
      fields.credentials.find((name) => !PLAIN_CREDENTIALS.has(name)) ??
        fields.credentials[0] ??
        fields.secretValues[0],
    );
    if (found) return found;
  }
  if (code === "custom_api_variables_invalid") {
    const named = issue?.path.split(".").at(-1);
    if (named && fields.values.includes(named))
      return { field: `value:${named}`, text: detail.text };
    if (named && fields.secretValues.includes(named))
      return { field: `secret:${named}`, text: detail.text };
    if (fields.values[0])
      return { field: `value:${fields.values[0]}`, text: detail.text };
    const found = secret(fields.secretValues[0]);
    if (found) return found;
  }
  if (
    fields.environment &&
    (code === "custom_api_environment_not_found" ||
      code === "custom_api_environment_needs_credentials")
  )
    return { field: "environment", text: detail.text };
  return { banner: detail };
}

const NO_PROJECT = "none";

const choiceValue = (choice: SyncIntervalChoice) =>
  choice.kind === "preset" ? String(choice.seconds) : choice.kind;

/**
 * Connect an existing custom API (#807, plan Task 20): the connection's
 * name, its environment, the values and the login of this connection
 * (secrets in the shared masked field, write-only), a project and how
 * often it syncs. Built from @netrics/ui in a 720 px column.
 *
 * What is typed is unsaved work: leaving asks once (useLeaveGuard). A
 * refusal shows at the field it names, else as the form's banner, and
 * keeps everything typed; a retry of a created connection updates it
 * instead of creating a second one. A double click sends once.
 * Connected: `onConnected` gets the connection (the page shows Add
 * source's done step); OAuth (authorization code) goes on to the
 * provider's sign-in.
 */
export function ConnectDefinition({
  workspaceId,
  definition,
  projects,
  minRefreshMinutes,
  onConnected,
  api = { connectDefinition, startCustomOAuth, updateConnection },
}: {
  workspaceId: string;
  definition: Definition;
  /** The instance minimum of a connection's interval, in minutes. */
  minRefreshMinutes?: number;
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  onConnected?: (connection: ConnectionDetail) => void;
  api?: ConnectClient;
}) {
  const t = useT("customApi");
  const sourcesChanged = useSourcesChanged();
  const intervals = useT("connections.syncInterval");
  const common = useT("common");
  const locale = useLocale();
  const document = definition.document;
  const environments = document.environments;
  const [environmentId, setEnvironmentId] = useState(environments[0]!.id);
  const environmentName =
    environments.find((e) => e.id === environmentId)?.name ?? "";
  const [name, setName] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [projectId, setProjectId] = useState<string | null>(
    definition.projectId,
  );
  const limits = connectIntervalLimits(definition, minRefreshMinutes);
  const [refresh, setRefresh] = useState<SyncIntervalChoice>({
    kind: "default",
  });
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [finished, setFinished] = useState(false);
  const [signIn, setSignIn] = useState<string | null>(null);
  const busy = useRef(false);
  // The connection created by an earlier attempt whose sign-in did not
  // start: a retry signs it in instead of creating another one.
  const [created, setCreated] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{
    field: ConnectField | "refresh";
    text: string;
  } | null>(null);
  const [banner, setBanner] = useState<ErrorDetail | null>(null);
  const leaveDialog = useLeaveGuard(
    touched && !finished,
    common("leaveUnsaved"),
    { history: true },
  );
  // Off to the provider once the guard has let go.
  useEffect(() => {
    if (signIn) window.location.assign(signIn);
  }, [signIn]);

  const credentialEntries = useCredentialEntries(document.auth);
  const plainValues = document.variables.filter((v) => !v.secret);
  const secretEntries = [
    ...document.variables
      .filter((v) => v.secret)
      .map((v) => ({ name: v.id, label: v.label })),
    ...credentialEntries,
  ];
  const shownName =
    name ??
    (environments.length > 1
      ? `${definition.name} (${environmentName})`
      : definition.name);
  const oauthCode = document.auth.type === "oauth_authorization_code";
  const label = (seconds: number) => durationLabel(seconds, locale);
  const errorOf = (field: ConnectField | "refresh") =>
    fieldError?.field === field ? { error: fieldError.text } : {};
  const edit = () => {
    setTouched(true);
    setFieldError(null);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setFieldError(null);
    setBanner(null);
    const resolved = resolveSyncInterval(refresh, limits);
    if (!resolved.ok) {
      setFieldError({
        field: "refresh",
        text: intervals(resolved.problem, {
          min: label(limits.minSeconds),
          max: label(limits.maxSeconds),
        }),
      });
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await connectAndSignIn(api, {
        workspaceId,
        definitionId: definition.id,
        connectionId: created,
        oauth: oauthCode,
        body: connectRequest(definition, {
          name: shownName,
          environmentId,
          values,
          secrets,
          projectId,
          refreshMinutes:
            resolved.seconds === null ? null : resolved.seconds / 60,
        }),
        onCreated: (connection) => setCreated(connection.id),
      });
      setFinished(true);
      if (result.authorizationUrl) {
        // The provider's sign-in loads the app anew when it returns.
        setSignIn(result.authorizationUrl);
        return;
      }
      // The page stays (Add source's done step): the shell counts the
      // new source.
      sourcesChanged();
      if (result.connection) onConnected?.(result.connection);
    } catch (cause) {
      const problem = connectProblem(cause, locale, {
        environment: environments.length > 1 && !(oauthCode && created),
        values: plainValues.map((v) => v.id),
        secretValues: document.variables
          .filter((v) => v.secret)
          .map((v) => v.id),
        credentials: credentialEntries.map((entry) => entry.name),
      });
      if ("banner" in problem) setBanner(problem.banner);
      else setFieldError(problem);
      busy.current = false;
      setPending(false);
    }
  }

  const refreshOptions = [
    {
      value: "default",
      label: t("connect.refreshDefault", {
        interval: label(limits.defaultSeconds),
      }),
    },
    ...syncIntervalPresets(limits).map((seconds) => ({
      value: String(seconds),
      label: label(seconds),
    })),
    { value: "custom", label: t("connect.refreshCustom") },
  ];
  const bounds = t("connect.refreshHelp", {
    min: label(limits.minSeconds),
    max: label(limits.maxSeconds),
  });

  return (
    <Card>
      <form
        className="flex min-w-0 flex-col gap-5"
        aria-label={t("connect.formLabel")}
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {banner ? (
          <LoadErrorBanner
            title={t("connect.failedTitle")}
            description={t("connect.failedDescription")}
            detail={banner}
            alert
          />
        ) : null}
        <Field label={t("connect.name")} {...errorOf("name")}>
          <Input
            id="custom-api-connect-name"
            value={shownName}
            maxLength={100}
            disabled={pending}
            onChange={(event) => {
              edit();
              setName(event.target.value);
            }}
          />
        </Field>
        {environments.length > 1 ? (
          <Field
            label={t("connect.environment")}
            {...(oauthCode && created !== null
              ? { description: t("connect.environmentLocked") }
              : {})}
            {...errorOf("environment")}
          >
            <Select
              id="custom-api-connect-environment"
              options={environments.map((environment) => ({
                value: environment.id,
                label: t("connect.environmentOption", {
                  name: environment.name,
                  url: environment.baseUrl,
                }),
              }))}
              value={environmentId}
              // An OAuth connection, once created, keeps its environment.
              readOnly={oauthCode && created !== null}
              disabled={pending}
              onValueChange={(value) => {
                edit();
                setEnvironmentId(value);
              }}
            />
          </Field>
        ) : null}
        {plainValues.length ? (
          <FieldGroup label={t("connect.values")}>
            <div className="flex min-w-0 flex-col gap-4">
              {plainValues.map((variable) => (
                <Field
                  key={variable.id}
                  label={variable.label}
                  {...errorOf(`value:${variable.id}`)}
                >
                  <Input
                    id={`custom-api-connect-${variable.id}`}
                    value={values[variable.id] ?? ""}
                    disabled={pending}
                    autoComplete="off"
                    onChange={(event) => {
                      edit();
                      setValues((current) => ({
                        ...current,
                        [variable.id]: event.target.value,
                      }));
                    }}
                  />
                </Field>
              ))}
            </div>
          </FieldGroup>
        ) : null}
        {secretEntries.length ? (
          <FieldGroup
            label={t("connect.login")}
            description={t("connect.loginDescription")}
          >
            <div className="flex min-w-0 flex-col gap-4">
              {secretEntries.map((entry) => {
                const props = {
                  id: `custom-api-connect-secret-${entry.name}`,
                  value: secrets[entry.name] ?? "",
                  disabled: pending,
                  onChange: (event: { target: { value: string } }) => {
                    edit();
                    setSecrets((current) => ({
                      ...current,
                      [entry.name]: event.target.value,
                    }));
                  },
                };
                return (
                  <Field
                    key={entry.name}
                    label={entry.label}
                    {...errorOf(`secret:${entry.name}`)}
                  >
                    {PLAIN_CREDENTIALS.has(entry.name) ? (
                      <Input {...props} autoComplete="off" spellCheck={false} />
                    ) : (
                      <SecretInput
                        {...props}
                        revealLabel={common("showSecret", {
                          label: entry.label,
                        })}
                      />
                    )}
                  </Field>
                );
              })}
            </div>
          </FieldGroup>
        ) : null}
        {projects.length ? (
          <Field label={t("connect.project")}>
            <Select
              id="custom-api-connect-project"
              options={[
                { value: NO_PROJECT, label: t("connect.noProject") },
                ...projectChoices(projects, projectId).map((project) => ({
                  value: project.id,
                  label:
                    project.archivedAt === null
                      ? project.name
                      : t("connect.archivedProject", { name: project.name }),
                })),
              ]}
              value={projectId ?? NO_PROJECT}
              disabled={pending}
              onValueChange={(value) => {
                edit();
                setProjectId(value === NO_PROJECT ? null : value);
              }}
            />
          </Field>
        ) : null}
        <div className="grid min-w-0 gap-3 phone:grid-cols-2">
          <Field
            label={t("connect.refresh")}
            description={bounds}
            {...(refresh.kind !== "custom" ? errorOf("refresh") : {})}
          >
            <Select
              id="custom-api-connect-refresh"
              options={refreshOptions}
              value={choiceValue(refresh)}
              disabled={pending}
              onValueChange={(value) => {
                edit();
                if (value === "default") setRefresh({ kind: "default" });
                else if (value === "custom")
                  setRefresh({
                    kind: "custom",
                    minutes: String(
                      Math.ceil(
                        (refresh.kind === "preset"
                          ? refresh.seconds
                          : limits.defaultSeconds) / 60,
                      ),
                    ),
                  });
                else setRefresh({ kind: "preset", seconds: Number(value) });
              }}
            />
          </Field>
          {refresh.kind === "custom" ? (
            <Field label={t("connect.refreshMinutes")} {...errorOf("refresh")}>
              <Input
                id="custom-api-connect-refresh-minutes"
                type="number"
                inputMode="numeric"
                min={Math.ceil(limits.minSeconds / 60)}
                max={Math.floor(limits.maxSeconds / 60)}
                step={1}
                value={refresh.minutes}
                disabled={pending}
                onChange={(event) => {
                  edit();
                  setRefresh({ kind: "custom", minutes: event.target.value });
                }}
              />
            </Field>
          ) : null}
        </div>
        {oauthCode ? (
          <Banner tone="info" role="note" title={t("connect.signInNext")} />
        ) : null}
        <Actions align="end">
          <Button type="submit" icon="plug" loading={pending || finished}>
            {t("connect.submit")}
          </Button>
        </Actions>
      </form>
      {leaveDialog}
    </Card>
  );
}
