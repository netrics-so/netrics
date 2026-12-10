import Link from "next/link";
import type { ReactElement } from "react";

import { can } from "@netrics/domain";

import { CustomApiConnectionLogin } from "@/components/custom-api/connection-login";
import { listProjects } from "@/lib/api";
import { connectorVersionLabel } from "@/lib/custom-api";
import { getT } from "@/lib/i18n/server";

import { FinishSetup } from "../../finish-setup";
import {
  ProjectSelection,
  SyncedProjectsReadOnly,
} from "../../project-selection";
import { SearchConsoleSettings } from "../../search-console-settings";
import { StoreConnectionSettings } from "../../store-connection-settings";
import { AddAdAccountPanel } from "../add-ad-account-panel";
import { AppStoreAnalyticsPanel } from "../app-store-analytics-panel";
import { AppStoreReviewsPanel } from "../app-store-reviews-panel";
import { ConnectionActions } from "../connection-actions";
import { ConnectionProject } from "../connection-project";
import { EditConnectionForm } from "../edit-connection-form";
import { connectionSession, type ConnectionPageData } from "../load-connection";
import { SignedKeyPanel } from "../signed-key-panel";

/**
 * The Settings tab: finishing the setup, the connection's settings and
 * sign-in, the store and ad account panels, and the danger zone.
 *
 * PLACEHOLDER (plan Task 13): the sections of the old single page, moved
 * here with their legacy markup and ids unchanged (`#finish-setup`,
 * `#custom-api-login`, `#edit-connection`, `#project-selection`,
 * `#replace-key`, `#add-ad-account`, `#app-store-analytics`,
 * `#app-store-reviews`), and the danger zone (`#danger-zone`); a later
 * task of the plan (14 to 18) rebuilds this tab on @netrics/ui. Only this
 * tab loads the workspace's projects.
 */
export async function SettingsTab({
  data,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, connector, detail, role, canUpdate, workspaceId } = data;
  const { keyStrategy, keyName, appStore, storeConnection, searchConsole } =
    data;
  const customApi = connection.customApi;
  const pinnedVersion = data.pinnedVersion;
  const { forwarded } = await connectionSession();
  const [t, updateT, { projects }] = await Promise.all([
    getT("connections.detail"),
    getT("customApi.update"),
    canUpdate && !connection.setupPending
      ? listProjects(forwarded, workspaceId)
      : Promise.resolve({ projects: [] }),
  ]);

  return (
    <>
      {connection.setupPending && !customApi ? (
        <FinishSetup
          workspaceId={workspaceId}
          connection={connection}
          connector={connector}
          canUpdate={canUpdate}
          returnPath={data.basePath}
        />
      ) : null}

      {customApi && pinnedVersion && canUpdate ? (
        <CustomApiConnectionLogin
          workspaceId={workspaceId}
          connection={connection}
          method={pinnedVersion.document.auth.type}
          variables={pinnedVersion.document.variables}
        />
      ) : null}

      {customApi ? (
        <div className="card">
          <div className="row">
            <span className="label">{t("version")}</span>
            <span className="value">
              {connectorVersionLabel(connection)}
              {customApi.updateAvailable && canUpdate ? (
                <>
                  {" "}
                  <Link
                    className="button"
                    href={`${data.basePath}/custom-api-update`}
                  >
                    {updateT("review")}
                  </Link>
                </>
              ) : null}
            </span>
          </div>
        </div>
      ) : null}

      {canUpdate && !connection.setupPending ? (
        <div className="card" id="edit-connection">
          <h2>{t("editConnection")}</h2>
          {projects.length > 0 || connection.projectId !== null ? (
            <ConnectionProject
              workspaceId={workspaceId}
              connectionId={connection.id}
              projectId={connection.projectId}
              projects={projects.map(({ id, name, archivedAt }) => ({
                id,
                name,
                archivedAt,
              }))}
            />
          ) : null}
          {searchConsole ? (
            <SearchConsoleSettings
              workspaceId={workspaceId}
              connection={connection}
              connectorName={connector?.name ?? connection.connectorName}
              mode="edit"
            />
          ) : connector?.supportsResourceSelection && storeConnection ? (
            <StoreConnectionSettings
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
            />
          ) : (
            <EditConnectionForm
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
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
          )}
          {/* A token connection that syncs chosen projects (#782): the
              token and settings stay in the form above, the selection is
              changed on its own. */}
          {connector?.supportsResourceSelection &&
          !storeConnection &&
          !searchConsole &&
          connection.hasCredentials ? (
            <ProjectSelection
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
              synced={detail.resourceSelection}
              canDelete={can(role, "connections:delete")}
            />
          ) : null}
        </div>
      ) : null}

      {/* Someone who may read the connection but not change it still sees
          which projects are selected, and that none is why nothing syncs
          (#854); the form above is for those who can change it. */}
      {!canUpdate &&
      connector?.supportsResourceSelection &&
      !storeConnection &&
      !searchConsole ? (
        <SyncedProjectsReadOnly selection={detail.resourceSelection} />
      ) : null}

      {keyStrategy ? (
        <SignedKeyPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          strategy={keyStrategy}
          signedKey={connection.signedKey}
          hasCredentials={connection.hasCredentials}
          authFailed={data.authFailed}
          canUpdate={canUpdate}
        />
      ) : null}

      {data.appleAds &&
      keyStrategy &&
      connection.hasCredentials &&
      !connection.setupPending &&
      can(role, "connections:create") ? (
        <AddAdAccountPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          projectId={data.activeProjectId}
        />
      ) : null}

      {appStore && keyStrategy && !connection.setupPending ? (
        <AppStoreAnalyticsPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          strategy={keyStrategy}
          issuerId={
            connection.signedKey?.fields.find(
              (field) => field.key === "issuerId",
            )?.value ?? null
          }
          canUpdate={canUpdate}
          authFailed={data.authFailed}
        />
      ) : null}

      {appStore && keyStrategy && !connection.setupPending ? (
        <AppStoreReviewsPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          strategy={keyStrategy}
          canUpdate={canUpdate}
        />
      ) : null}

      {data.canDelete ? (
        <div className="card" id="danger-zone">
          <ConnectionActions
            workspaceId={workspaceId}
            connectionId={connection.id}
            connectionName={connection.name}
            oauthProvider={connection.oauth?.provider ?? null}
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
        </div>
      ) : null}
    </>
  );
}
