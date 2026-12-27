"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

import {
  customApiConfigSchema,
  type ConnectionDetail,
  type ConnectorCatalogEntry,
  type CustomApiVariable,
  type UpdateConnectionRequest,
} from "@netrics/contracts";

import { ConfigFields } from "../config-fields";
import {
  ConfigOptionsPicker,
  type PickerResource,
} from "../config-options-picker";
import { TokenField } from "../token-field";
import { ConnectionProject, type ProjectOption } from "./connection-project";
import {
  ApiError,
  apiErrorMessage,
  listStoredConfigOptions,
  previewStoredConnection,
  providerFailureMessage,
  updateConnection,
} from "@/lib/api";
import {
  coerceConfigValues,
  explicitEmptyKeys,
  initialConfigValues,
  parseConfigSchema,
  type ConfigField,
} from "@/lib/config-schema";
import {
  APPLE_ADS_CONNECTOR_ID,
  fieldOfMessage,
  signedKeyStrategyOf,
} from "@/lib/signed-key";
import { useLocale, useT } from "@/lib/i18n/client";
import { useKeepFocus } from "@/lib/keep-focus";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

interface EditConnectionFormProps {
  workspaceId: string;
  connection: ConnectionDetail;
  connector: ConnectorCatalogEntry | undefined;
  /** A custom API connection's pinned version's variables (#830). */
  customApiVariables?: readonly CustomApiVariable[];
  /**
   * The resources the connection syncs, for config fields chosen per
   * resource (#891); null when it syncs every resource, which are then
   * listed on request.
   */
  pickerResources?: readonly PickerResource[] | null;
  /**
   * "settings" (default): the General card of the Settings tab: name,
   * project and the connector's settings; Save once something changed.
   * "finish": finishing a setup (FinishSetup): name, token and settings,
   * savable as they are (saving is what finishes it).
   */
  mode?: "settings" | "finish";
  /** The workspace's projects, for the project select (settings mode). */
  projects?: readonly ProjectOption[] | null;
  /**
   * Off where the connector's own card on Settings edits its settings
   * (Search Console, the stores): General then holds the name and the
   * project only, so each field is on the tab once (plan Task 18).
   */
  withConfig?: boolean;
  /**
   * "finish" only: where the finished setup goes (Add source's done
   * step). Without it the page refreshes, and the finished connection's
   * page takes over.
   */
  finishedHref?: string;
}

/** Where a refused save is shown: at a field, or for the whole form. */
export type SaveFailure = {
  field: "name" | "token" | "project" | `config:${string}` | null;
  message: string;
};

/** The element id of a refused field (the one that takes the focus). */
function fieldId(field: SaveFailure["field"]): string | null {
  if (field === null) return null;
  if (field === "name") return "edit-name";
  if (field === "project") return "connection-project";
  if (field === "token") return "edit-token";
  return `config-${field.slice("config:".length)}`;
}

/**
 * Ties a refused save to the field it is about: a setting the provider's
 * message names, the token when one was typed and the provider refused
 * the sign-in, the project or the name when only that changed; else the
 * form as a whole.
 */
export function saveFailure(
  cause: unknown,
  message: string,
  changed: { name: boolean; project: boolean; token: boolean },
  fields: readonly ConfigField[],
): SaveFailure {
  const setting = fieldOfMessage(message, [], fields);
  if (setting) return { field: `config:${setting}`, message };
  const code = cause instanceof ApiError ? cause.code : "";
  const signIn =
    cause instanceof ApiError &&
    (cause.details.errorCode !== undefined || /credential|token/.test(code));
  if (changed.token && signIn) return { field: "token", message };
  if (changed.project && /project/.test(code))
    return { field: "project", message };
  const only = [changed.name, changed.project, changed.token].filter(Boolean);
  if (only.length === 1 && changed.name) return { field: "name", message };
  if (only.length === 1 && changed.project)
    return { field: "project", message };
  if (only.length === 1 && changed.token) return { field: "token", message };
  return { field: null, message };
}

/**
 * A custom API connection's config fields (#830): its pinned version's
 * plain (non-secret) values, from the schema the API validates against.
 */
export function customApiConfigFields(
  variables: readonly CustomApiVariable[],
): ConfigField[] {
  return parseConfigSchema(
    customApiConfigSchema({ variables: [...variables] }),
  );
}

/**
 * What "Save changes" sends. A custom API connection sends its values only
 * when they changed: a config change is checked against the API (with a
 * fresh token for OAuth), which a name change should not need.
 */
export function editConnectionRequest(input: {
  connection: ConnectionDetail;
  name: string;
  fields: ConfigField[];
  configValues: Record<string, string>;
  token: string;
  fixedConfig: boolean;
  /** Picked fields sent empty when cleared (#937). */
  explicitEmpty?: ReadonlySet<string>;
}): UpdateConnectionRequest {
  const { connection } = input;
  const customApi = connection.customApi != null;
  const config = coerceConfigValues(
    input.fields,
    input.configValues,
    input.explicitEmpty,
  );
  const configChanged = input.fields.some(
    (field) => config[field.key] !== connection.config[field.key],
  );
  const sendConfig =
    !input.fixedConfig &&
    (customApi ? input.fields.length > 0 && configChanged : true);
  return {
    ...(input.name.trim() !== connection.name
      ? { name: input.name.trim() }
      : {}),
    ...(sendConfig ? { config } : {}),
    ...(input.token !== "" ? { credentials: { token: input.token } } : {}),
  };
}

export function EditConnectionForm({
  workspaceId,
  connection,
  connector,
  customApiVariables,
  pickerResources = null,
  mode = "settings",
  projects = null,
  withConfig = true,
  finishedHref,
}: EditConnectionFormProps) {
  const locale = useLocale();
  const t = useT("connections.edit");
  const common = useT("common");
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const finishing = mode === "finish";
  // An Apple Ads connection's config is its ad account as Apple named it
  // (#375): shown on the page, chosen in the setup, never typed here.
  const fixedConfig = connection.connectorId === APPLE_ADS_CONNECTOR_ID;
  // A custom API (#808): its login is changed by the login panel; its
  // name and plain values (#830) are edited here.
  const customApi = connection.customApi != null;
  const fields = useMemo(
    () =>
      customApi
        ? customApiConfigFields(customApiVariables ?? [])
        : connector && !fixedConfig && withConfig
          ? parseConfigSchema(connector.configSchema)
          : [],
    [connector, fixedConfig, customApi, customApiVariables, withConfig],
  );
  // Fields chosen in a picker (#891), not typed; a connection without
  // credentials (none stored) cannot list choices and keeps the text field.
  const pickedFields = useMemo(
    () =>
      customApi || fixedConfig || !connection.hasCredentials
        ? []
        : (connector?.configOptions ?? []).flatMap((entry) => {
            const field = fields.find(
              (candidate) => candidate.key === entry.key,
            );
            return field ? [{ field, maxSelected: entry.maxSelected }] : [];
          }),
    [connector, fields, customApi, fixedConfig, connection.hasCredentials],
  );
  const typedFields = useMemo(
    () =>
      fields.filter(
        (field) => !pickedFields.some((picked) => picked.field === field),
      ),
    [fields, pickedFields],
  );
  // A cleared picker is sent empty, not left out (#937).
  const explicitEmpty = useMemo(
    () => explicitEmptyKeys(pickedFields.map((picked) => picked.field)),
    [pickedFields],
  );
  // What is saved: the form is dirty while it differs (lib/leave-guard),
  // and Save in Settings waits for a change.
  const [saved, setSaved] = useState(() => ({
    name: connection.name,
    projectId: connection.projectId,
    config: initialConfigValues(fields, connection.config),
  }));
  const [name, setName] = useState(saved.name);
  const [projectId, setProjectId] = useState(saved.projectId);
  const [configValues, setConfigValues] = useState<Record<string, string>>(
    () => saved.config,
  );
  const [token, setToken] = useState("");
  // Saved credential updates: the lists use the stored credential, so a
  // token being typed changes nothing until it is saved (#891 review).
  const [credentialRevision, setCredentialRevision] = useState(0);
  // What the pickers' lists depend on (#891 review): the typed settings
  // (host, project IDs) and the stored credential, never the picked fields.
  const discoveryKey = JSON.stringify([
    typedFields.map((field) => configValues[field.key] ?? ""),
    credentialRevision,
  ]);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const focus = useKeepFocus();

  const tokenStrategy = connector?.authStrategies.find(
    (strategy) => strategy.strategy === "token",
  );
  // The token is replaced in Settings' Sign-in card; only finishing a
  // setup asks for it here. An OAuth connection's credentials are its
  // grant (ADR 0012); a signed key (ADR 0014) has its own panel.
  const wantsToken =
    finishing &&
    !customApi &&
    connection.oauth === null &&
    signedKeyStrategyOf(connector) === null &&
    (tokenStrategy !== undefined || connection.hasCredentials);
  const needsToken = connection.state.authState === "auth_failed";

  const nameChanged = name.trim() !== saved.name;
  const projectChanged = projects !== null && projectId !== saved.projectId;
  const configChanged = fields.some(
    (field) =>
      (configValues[field.key] ?? "") !== (saved.config[field.key] ?? ""),
  );
  const dirty = nameChanged || projectChanged || configChanged || token !== "";
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });
  const canSave = finishing || dirty;

  const errorOf = (field: SaveFailure["field"]) =>
    failure && failure.field === field ? failure.message : undefined;
  const configErrors = Object.fromEntries(
    fields.map((field) => [field.key, errorOf(`config:${field.key}`)]),
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !canSave) return;
    busy.current = true;
    setFailure(null);
    focus.remember();
    let refused: SaveFailure | null = null;
    setPending(true);
    try {
      const request = editConnectionRequest({
        connection: { ...connection, name: saved.name },
        name,
        fields,
        configValues,
        token,
        fixedConfig: fixedConfig || !withConfig,
        explicitEmpty,
      });
      // In Settings, settings the person did not touch are not sent: a
      // name change needs no new check at the provider.
      const { config, ...rest } = request;
      await updateConnection(workspaceId, connection.id, {
        ...rest,
        ...(config && (finishing || configChanged) ? { config } : {}),
        ...(projectChanged ? { projectId } : {}),
      });
      if (token !== "") setCredentialRevision((current) => current + 1);
      setToken("");
      setSaved({
        name: name.trim(),
        projectId,
        config: configValues,
      });
      setName(name.trim());
      notify({ kind: "success", title: t("updated") });
      sourcesChanged(
        finishing && finishedHref
          ? { href: finishedHref, replace: true }
          : undefined,
      );
    } catch (cause) {
      const message = apiErrorMessage(cause, locale);
      refused = saveFailure(
        cause,
        message,
        { name: nameChanged, project: projectChanged, token: token !== "" },
        fields,
      );
      setFailure(refused);
    } finally {
      busy.current = false;
      setPending(false);
      // Back where the keyboard was, or on the field that was refused.
      focus.restore(fieldId(refused?.field ?? null));
    }
  }

  const onConfigChange = (key: string, value: string) => {
    setFailure(null);
    setConfigValues((current) => ({ ...current, [key]: value }));
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={onSubmit}
      aria-label={finishing ? undefined : t("formLabel")}
      // The server checks the values; its reasons show at the fields.
      noValidate
    >
      <Field
        label={t("name")}
        {...(errorOf("name") ? { error: errorOf("name")! } : {})}
      >
        <Input
          id="edit-name"
          type="text"
          required
          maxLength={100}
          autoComplete="off"
          value={name}
          disabled={pending}
          onChange={(event) => {
            setFailure(null);
            setName(event.target.value);
          }}
        />
      </Field>
      {projects !== null ? (
        <ConnectionProject
          projects={projects}
          value={projectId}
          disabled={pending}
          error={errorOf("project")}
          onChange={(next) => {
            setFailure(null);
            setProjectId(next);
          }}
        />
      ) : null}
      {wantsToken ? (
        <TokenField
          id="edit-token"
          strategy={tokenStrategy}
          value={token}
          disabled={pending}
          replacing={connection.hasCredentials}
          guideOpen={needsToken}
          error={errorOf("token")}
          onChange={(value) => {
            setFailure(null);
            setToken(value);
          }}
        />
      ) : null}
      {customApi ? (
        fields.length > 0 ? (
          <ConfigFields
            fields={fields}
            values={configValues}
            disabled={pending}
            errors={configErrors}
            onChange={onConfigChange}
          />
        ) : null
      ) : fixedConfig || !withConfig ? null : connector ? (
        <>
          {typedFields.length > 0 || finishing ? (
            <ConfigFields
              fields={typedFields}
              values={configValues}
              disabled={pending}
              errors={configErrors}
              onChange={onConfigChange}
            />
          ) : null}
          {pickedFields.map(({ field, maxSelected }) => (
            <ConfigOptionsPicker
              key={field.key}
              field={field}
              maxSelected={maxSelected}
              resources={pickerResources}
              loadResources={async () => {
                const preview = await previewStoredConnection(
                  workspaceId,
                  connection.id,
                  {
                    config: coerceConfigValues(
                      fields,
                      configValues,
                      explicitEmpty,
                    ),
                  },
                );
                if (!preview.check.ok) {
                  throw new Error(
                    providerFailureMessage(preview.check, locale) ??
                      t("checkFailed"),
                  );
                }
                const selection = preview.selection
                  ? new Set(preview.selection)
                  : null;
                return preview.resources
                  .filter((resource) => selection?.has(resource.id) ?? true)
                  .map(({ id, name }) => ({ id, name }));
              }}
              value={configValues[field.key] ?? ""}
              disabled={pending}
              discoveryKey={discoveryKey}
              onChange={(value) => onConfigChange(field.key, value)}
              load={(resourceId) =>
                listStoredConfigOptions(workspaceId, connection.id, {
                  config: coerceConfigValues(
                    fields,
                    configValues,
                    explicitEmpty,
                  ),
                  key: field.key,
                  resourceId,
                })
              }
            />
          ))}
        </>
      ) : (
        <p className="m-0 text-sm text-ink-muted">
          {t("connectorMissing", { connector: connection.connectorId })}
        </p>
      )}
      {failure && failure.field === null ? (
        <Banner tone="error" role="alert" title={t("saveFailed")}>
          {failure.message}
        </Banner>
      ) : null}
      <Actions>
        <Button
          type="submit"
          loading={pending}
          disabled={!canSave}
          {...(!canSave ? { disabledReason: t("nothingChanged") } : {})}
        >
          {t("saveChanges")}
        </Button>
      </Actions>
      {leaveDialog}
    </form>
  );
}
