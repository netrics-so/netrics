import Link from "next/link";
import type { ReactElement } from "react";

import {
  customApiConfigSchema,
  parseConfigSchema,
  type ConfigField,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";

import { CustomApiConnectionLogin } from "@/components/custom-api/connection-login";
import { HashFocus } from "@/components/data-area/hash-focus";
import { getConnectionDatasets, listProjects } from "@/lib/api";
import { connectorVersionLabel } from "@/lib/custom-api";
import { getT } from "@/lib/i18n/server";
import { providerName } from "@/lib/oauth-connection";
import { APPLE_ADS_CONNECTOR_ID } from "@/lib/signed-key";

import { ConnectOAuthButton } from "../../connect-oauth-button";
import { FinishSetup } from "../../finish-setup";
import { connectionTabHref } from "../anchor-tabs";
import { ConnectionActions } from "../connection-actions";
import { EditConnectionForm } from "../edit-connection-form";
import { headerReasons } from "../header-reasons";
import { connectionSession, type ConnectionPageData } from "../load-connection";
import { connectionProblem } from "../problem";
import { ReplaceToken } from "../replace-token";
import { ProviderPanels } from "../settings-panels";

/** The anchors of this tab that take the focus when a link names them. */
const FOCUS_ANCHORS = [
  "finish-setup",
  "edit-connection",
  "sign-in",
  "custom-api-login",
  "replace-key",
  "app-store-analytics",
  "app-store-reviews",
  "danger-zone",
] as const;

/** A setting's stored value as text (never a secret: config is plain). */
function shownValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * The Settings tab (spec "Detail page": name, sign-in/credentials,
 * environment and a danger zone; plan Task 16): a column of at most
 * 720 px of Cards, in this order:
 *
 * 1. Finish setup (`#finish-setup`), while the setup is pending.
 * 2. General (`#edit-connection`): name, project and the connector's
 *    settings (a custom API's plain values, its version and environment).
 * 3. Sign-in (`#sign-in`; a custom API's login is `#custom-api-login`):
 *    the stored credential's facts, replacing a token, reconnecting an
 *    OAuth account. A signed key's panel is its sign-in (slot 4).
 * 4. The provider panels (settings-panels.tsx; Tasks 17 and 18).
 * 5. Danger zone (`#danger-zone`), for a role that may remove sources.
 *
 * Each form saves on its own and asks before the page is left while it
 * is dirty; one question for all of them (lib/leave-check). Problems of
 * the connection itself (setup, reconnect, refused credentials) are the
 * frame's one problem banner; the cards hold their own results only. A
 * role that may not change sources sees the facts (never a secret) with
 * the actions disabled and why. The anchors the header's menu and the
 * problem banner link to take the focus on arrival (HashFocus).
 */
export async function SettingsTab({
  data,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, connector, detail, canUpdate, workspaceId, locale } =
    data;
  const { keyStrategy, keyName, storeConnection, searchConsole } = data;
  const customApi = connection.customApi;
  const pinnedVersion = data.pinnedVersion;
  const settled = !connection.setupPending;
  const { forwarded } = await connectionSession();
  const [t, d, projectT, update, oauthT, common, projectsResult, datasets] =
    await Promise.all([
      getT("sources.connectionPage.settings"),
      getT("connections.detail"),
      getT("dashboardsPage.projects"),
      getT("customApi.update"),
      getT("connections.oauthButton"),
      getT("common"),
      // Null when the list failed: then no project is shown as if real.
      settled || customApi
        ? listProjects(forwarded, workspaceId).catch(() => null)
        : Promise.resolve({ projects: [] }),
      data.canDelete
        ? getConnectionDatasets(forwarded, workspaceId, connection.id).catch(
            () => null,
          )
        : Promise.resolve(null),
    ]);
  const reasons = headerReasons(
    {
      canUpdate,
      canDelete: data.canDelete,
      setupPending: connection.setupPending,
      needsReconnect: data.needsReconnect,
      oauthProvider: connection.oauth?.provider ?? null,
      customApi: customApi !== null,
    },
    locale,
  );
  // Only a role: a setup or a sign-in to repair does not block a form.
  const roleReason = canUpdate ? null : reasons.sync;
  const projectsFailed = projectsResult === null;
  const projects = projectsResult?.projects ?? [];
  const projectOptions = projects.map(({ id, name, archivedAt }) => ({
    id,
    name,
    archivedAt,
  }));
  const connectorName = connector?.name ?? connection.connectorName;

  // ── General ────────────────────────────────────────────────────────
  // Search Console and the stores edit the name in their own panel.
  const nameInPanel = searchConsole || storeConnection;
  const fields: ConfigField[] = customApi
    ? parseConfigSchema(
        customApiConfigSchema({
          variables: [...(pinnedVersion?.document.variables ?? [])],
        }),
      )
    : connector && connection.connectorId !== APPLE_ADS_CONNECTOR_ID
      ? parseConfigSchema(connector.configSchema)
      : [];
  const project = projects.find((each) => each.id === connection.projectId);
  const generalFacts: KeyValueItem[] = [
    ...(customApi
      ? [
          {
            id: "version",
            term: d("version"),
            value: connectorVersionLabel(connection),
          },
          {
            id: "environment",
            term: t("environment"),
            value: customApi.environmentName,
          },
        ]
      : []),
  ];
  const readOnlyFacts: KeyValueItem[] = [
    { id: "name", term: t("name"), value: connection.name },
    {
      id: "project",
      term: projectT("project"),
      value: projectsFailed
        ? t("projectsFailed")
        : (project?.name ?? projectT("noProject")),
    },
    ...fields.flatMap((field) => {
      const value = shownValue(connection.config[field.key]);
      return value === null
        ? []
        : [{ id: `config-${field.key}`, term: field.label, value }];
    }),
  ];
  const problem = connectionProblem({
    setupPending: connection.setupPending,
    authState: connection.state.authState,
    health: connection.state.health,
    customApiUpdate: customApi?.updateAvailable === true,
    historyNote: data.historyNote,
  });
  // The problem banner offers the review when the update is the problem.
  const reviewUpdate =
    customApi?.updateAvailable === true &&
    canUpdate &&
    problem !== "update-available";
  const editable = canUpdate && settled;
  const general =
    settled || customApi ? (
      <Card
        id="edit-connection"
        title={t("generalTitle")}
        description={t("generalDescription")}
        headingLevel={2}
        {...(reviewUpdate
          ? {
              actions: (
                <Button size="small" variant="secondary" asChild>
                  <Link href={`${data.basePath}/custom-api-update`}>
                    {update("review")}
                  </Link>
                </Button>
              ),
            }
          : {})}
      >
        {generalFacts.length > 0 ? <KeyValueList items={generalFacts} /> : null}
        {projectsFailed ? (
          <Banner
            tone="warning"
            role="status"
            title={t("projectsFailed")}
            action={
              <Button size="small" variant="secondary" asChild>
                <Link href={connectionTabHref(data.basePath, "settings")}>
                  {common("retry")}
                </Link>
              </Button>
            }
          >
            {t("projectsFailedDetail")}
          </Banner>
        ) : null}
        {editable ? (
          <EditConnectionForm
            workspaceId={workspaceId}
            connection={connection}
            connector={connector}
            projects={projectsFailed ? null : projectOptions}
            withName={!nameInPanel}
            {...(pinnedVersion
              ? { customApiVariables: pinnedVersion.document.variables }
              : {})}
            pickerResources={
              detail.resourceSelection?.map((resource) => ({
                id: resource.id,
                name: resource.name ?? resource.id,
              })) ?? null
            }
          />
        ) : (
          <KeyValueList items={readOnlyFacts} />
        )}
      </Card>
    ) : null;

  // ── Sign-in ────────────────────────────────────────────────────────
  const tokenStrategy = connector?.authStrategies.find(
    (strategy) => strategy.strategy === "token",
  );
  const oauth = connection.oauth;
  const tokenConnection =
    !customApi &&
    !oauth &&
    !keyStrategy &&
    (tokenStrategy !== undefined || connection.hasCredentials);
  const signInFacts: KeyValueItem[] = [
    {
      id: "state",
      term: d("signIn"),
      value: d(
        `signInStates.${
          connection.state.authState === "outage"
            ? "ok"
            : connection.state.authState
        }`,
      ),
    },
    oauth
      ? {
          id: "account",
          term: d("providerAccount", {
            provider: providerName(oauth.provider),
          }),
          value: oauth.accountEmail
            ? d("connectedAs", { email: oauth.accountEmail })
            : d("connected"),
        }
      : {
          id: "credentials",
          term: d("credentials"),
          value: connection.hasCredentials
            ? d("credentialsStored")
            : d("credentialsNone"),
        },
  ];
  const signIn = customApi ? (
    pinnedVersion ? (
      <CustomApiConnectionLogin
        workspaceId={workspaceId}
        connection={connection}
        method={pinnedVersion.document.auth.type}
        variables={pinnedVersion.document.variables}
        disabledReason={roleReason}
      />
    ) : null
  ) : settled && (oauth || tokenConnection) ? (
    <Card
      id="sign-in"
      title={t("signInTitle")}
      description={t("signInDescription", { connector: connectorName })}
      headingLevel={2}
    >
      <KeyValueList items={signInFacts} />
      {tokenConnection ? (
        <ReplaceToken
          workspaceId={workspaceId}
          connectionId={connection.id}
          strategy={tokenStrategy}
          initiallyOpen={data.authFailed}
          disabledReason={roleReason}
        />
      ) : oauth && !canUpdate ? (
        <Actions>
          <Button variant="secondary" disabled disabledReason={roleReason!}>
            {oauthT("reconnect", { name: providerName(oauth.provider) })}
          </Button>
        </Actions>
      ) : oauth && !data.needsReconnect ? (
        // Reconnecting a grant that needs it is the problem banner's;
        // here it is the account's change (another account, or anew),
        // a secondary action beside General's Save.
        <ConnectOAuthButton
          primary={false}
          workspaceId={workspaceId}
          connectorId={connection.connectorId}
          provider={oauth.provider}
          connectionId={connection.id}
          returnPath={data.basePath}
          offerAccountChange
        />
      ) : null}
    </Card>
  ) : null;

  return (
    // The Page sizes its direct children; the 720 px column sits inside.
    <div className="min-w-0">
      <div className="flex min-w-0 max-w-180 flex-col gap-6">
        <HashFocus ids={FOCUS_ANCHORS} />
        {connection.setupPending && !customApi ? (
          <FinishSetup
            workspaceId={workspaceId}
            connection={connection}
            connector={connector}
            canUpdate={canUpdate}
            returnPath={data.basePath}
          />
        ) : null}
        {general}
        {signIn}
        <ProviderPanels data={data} />
        {data.canDelete ? (
          <ConnectionActions
            workspaceId={workspaceId}
            connectionId={connection.id}
            connectionName={connection.name}
            oauthProvider={oauth?.provider ?? null}
            datasetKeys={datasets?.datasets.map((dataset) => dataset.key) ?? []}
            signedKey={
              keyStrategy
                ? {
                    provider: keyStrategy.provider,
                    providerName: keyName,
                    revokeUrl: keyStrategy.setup?.url ?? null,
                    keyId:
                      connection.signedKey?.fields.find(
                        (field) => field.key === "keyId",
                      )?.value ?? null,
                    sharedWith: (connection.signedKey?.sharedWith ?? []).map(
                      (other) => other.name,
                    ),
                  }
                : null
            }
            canDelete
          />
        ) : null}
      </div>
    </div>
  );
}
