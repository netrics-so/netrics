import type { ReactElement } from "react";

import { parseConfigSchema } from "@netrics/contracts";
import { can } from "@netrics/domain";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { getT } from "@/lib/i18n/server";

import { ProjectSelection, SyncedProjectsReadOnly } from "../project-selection";
import { SearchConsoleSettings } from "../search-console-settings";
import { StoreConnectionSettings } from "../store-connection-settings";
import { AddAdAccountPanel } from "./add-ad-account-panel";
import { AppStoreAnalyticsPanel } from "./app-store-analytics-panel";
import { AppStoreReviewsPanel } from "./app-store-reviews-panel";
import { configFacts } from "./config-facts";
import type { ConnectionPageData } from "./load-connection";
import { SignedKeyPanel } from "./signed-key-panel";

/**
 * The provider panels of a connection's Settings (plan Task 16 builds the
 * slot; Tasks 17 and 18 rebuild the panels in it): between Sign-in and
 * the danger zone, in this order, each one Card of its own (a panel that
 * is not a Card yet is wrapped in one here):
 *
 * 1. The chosen projects of a token connection that syncs chosen
 *    resources (`#project-selection`): ProjectSelection for editors,
 *    SyncedProjectsReadOnly for everyone else.
 * 2. Search Console's property or a store's settings and apps
 *    (`#provider-settings`, Task 18): the connector's settings live here
 *    only (General holds name and project). SearchConsoleSettings /
 *    StoreConnectionSettings for editors; the stored values as facts for
 *    everyone else.
 * 3. An uploaded key (`#replace-key`): SignedKeyPanel (Task 17, a Card
 *    with its state as a chip and "Replace key" in a flyout).
 * 4. Another Apple Ads account (`#add-ad-account`): AddAdAccountPanel
 *    (Task 18, a Card; the accounts the key reads in a table).
 * 5. App Store analytics and reviews (`#app-store-analytics`,
 *    `#app-store-reviews`): AppStoreAnalyticsPanel, AppStoreReviewsPanel
 *    (Task 17, Cards like the key's; their key forms in flyouts).
 *
 * While the setup is pending only the key panel shows (FinishSetup holds
 * the rest).
 */
export async function ProviderPanels({
  data,
}: {
  data: ConnectionPageData;
}): Promise<ReactElement | null> {
  const { connection, connector, detail, role, canUpdate, workspaceId } = data;
  const { keyStrategy, appStore, storeConnection, searchConsole } = data;
  const [t, apps, sc] = await Promise.all([
    getT("sources.connectionPage.settings"),
    getT("connections.apps"),
    getT("connections.searchConsole"),
  ]);
  const settled = !connection.setupPending;
  const chosenProjects =
    settled &&
    connector?.supportsResourceSelection === true &&
    !storeConnection &&
    !searchConsole;
  const connectorName = connector?.name ?? connection.connectorName;
  const storedFacts = configFacts(
    connector ? parseConfigSchema(connector.configSchema) : [],
    connection.config,
  );

  return (
    <>
      {chosenProjects && canUpdate && connection.hasCredentials ? (
        // A token connection that syncs chosen projects (#782): the token
        // is in Sign-in, the selection is changed on its own.
        <Card>
          <ProjectSelection
            workspaceId={workspaceId}
            connection={connection}
            connector={connector}
            synced={detail.resourceSelection}
            canDelete={can(role, "connections:delete")}
          />
        </Card>
      ) : chosenProjects && !canUpdate ? (
        // Who may read it but not change it still sees which projects are
        // selected, and that none is why nothing syncs (#854).
        <SyncedProjectsReadOnly
          selection={detail.resourceSelection}
          connectorId={connection.connectorId}
        />
      ) : null}

      {settled && (searchConsole || (storeConnection && connector)) ? (
        <Card
          id="provider-settings"
          title={t("providerTitle", { connector: connectorName })}
          description={
            searchConsole
              ? sc("description")
              : canUpdate
                ? apps("intro")
                : // Facts to read, not steps to take.
                  apps("readOnlyDescription")
          }
          headingLevel={2}
        >
          {!canUpdate ? (
            // Read, not changed: the stored settings, never a secret.
            storedFacts.length > 0 ? (
              <KeyValueList items={storedFacts} />
            ) : (
              <p className="m-0 text-sm text-ink-muted">{t("providerEmpty")}</p>
            )
          ) : searchConsole ? (
            <SearchConsoleSettings
              workspaceId={workspaceId}
              connection={connection}
              connectorName={connectorName}
              mode="edit"
            />
          ) : connector ? (
            <StoreConnectionSettings
              workspaceId={workspaceId}
              connection={connection}
              connector={connector}
              mode="edit"
            />
          ) : null}
        </Card>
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

      {settled &&
      data.appleAds &&
      keyStrategy &&
      connection.hasCredentials &&
      can(role, "connections:create") ? (
        <AddAdAccountPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          projectId={data.activeProjectId}
        />
      ) : null}

      {settled && appStore && keyStrategy ? (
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

      {settled && appStore && keyStrategy ? (
        <AppStoreReviewsPanel
          workspaceId={workspaceId}
          connectionId={connection.id}
          strategy={keyStrategy}
          canUpdate={canUpdate}
        />
      ) : null}
    </>
  );
}
