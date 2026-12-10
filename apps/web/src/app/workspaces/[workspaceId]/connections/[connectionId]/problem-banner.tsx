import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import Link from "next/link";

import { listNames } from "@/lib/apple-ads";
import { getT } from "@/lib/i18n/server";
import { reauthorizationCopy } from "@/lib/oauth-connection";

import { ConnectOAuthButton } from "../connect-oauth-button";
import { connectionTabHref, type ConnectionTab } from "./anchor-tabs";
import type { ConnectionPageData } from "./load-connection";
import { connectionProblem } from "./problem";
import type { ReconnectFailure } from "./query-results";
import { ReconnectFailureDetail } from "./reconnect-failure";

/** A fix button: a link to the tab and panel where it is fixed. */
function Fix({
  data,
  tab,
  anchor,
  children,
}: {
  data: ConnectionPageData;
  tab: ConnectionTab;
  anchor: string;
  children: string;
}) {
  return (
    <Button size="small" variant="secondary" asChild>
      <Link href={connectionTabHref(data.basePath, tab, anchor)}>
        {children}
      </Link>
    </Button>
  );
}

/**
 * The one problem of a connection's page, as a Banner under its header
 * (spec "Detail page"), on every tab, with the button that fixes it where
 * the member's role can (connectionProblem picks which). Nothing when
 * nothing needs attention, and no history note on the Sync tab, which
 * shows it above the history (one note on a screen, not two).
 */
export async function ProblemBanner({
  data,
  tab,
  reconnectFailure = null,
}: {
  data: ConnectionPageData;
  /** The tab shown: Sync has the history note above the history itself. */
  tab: ConnectionTab;
  /**
   * A failed OAuth return to show inside the reconnect banner (one error
   * banner, the reason readable until dismissed).
   */
  reconnectFailure?: ReconnectFailure | null;
}) {
  const { connection, canUpdate, locale } = data;
  const customApi = connection.customApi;
  const problem = connectionProblem({
    setupPending: connection.setupPending,
    authState: connection.state.authState,
    customApiUpdate: customApi?.updateAvailable === true,
    historyNote: data.historyNote,
  });
  if (problem === null || (problem === "history" && tab === "sync"))
    return null;
  const [t, detail, finishSetup, oauth, ads, update, history] =
    await Promise.all([
      getT("sources.connectionPage.problems"),
      getT("connections.detail"),
      getT("connections.finishSetup"),
      getT("connections.oauth"),
      getT("connections.appleAds"),
      getT("customApi.update"),
      getT("connections.history"),
    ]);

  if (problem === "setup")
    return (
      <Banner
        tone="warning"
        title={t("setupTitle")}
        action={
          canUpdate ? (
            <Fix
              data={data}
              tab="settings"
              anchor={customApi ? "custom-api-login" : "finish-setup"}
            >
              {t("setupAction")}
            </Fix>
          ) : undefined
        }
      >
        {!canUpdate
          ? finishSetup("roleCannot")
          : customApi
            ? t("setupDetailCustomApi")
            : data.needsReconnect
              ? t("setupDetailReconnect")
              : t("setupDetail")}
      </Banner>
    );

  if (problem === "reconnect") {
    if (customApi)
      // A custom API's OAuth sign-in lives in its login panel.
      return (
        <Banner
          tone="error"
          title={detail("pausedCredentials")}
          action={
            canUpdate ? (
              <Fix data={data} tab="settings" anchor="custom-api-login">
                {t("signInAgain")}
              </Fix>
            ) : undefined
          }
        >
          {canUpdate ? null : detail("askUpdateCredentials")}
          {reconnectFailure ? (
            <ReconnectFailureDetail failure={reconnectFailure} />
          ) : null}
        </Banner>
      );
    if (!connection.oauth)
      // Only OAuth grants need re-authorisation (the sync engine and the
      // token refresh set it); without one there is no panel to link to.
      return (
        <Banner tone="error" title={detail("pausedCredentials")}>
          {canUpdate ? null : detail("askUpdateCredentials")}
          {reconnectFailure ? (
            <ReconnectFailureDetail failure={reconnectFailure} />
          ) : null}
        </Banner>
      );
    const copy = reauthorizationCopy(
      connection.state.authReason,
      locale,
      connection.oauth.provider,
    );
    return (
      <Banner tone="error" title={copy.title}>
        <p className="m-0">{copy.detail}</p>
        {canUpdate ? (
          <div className="mt-2 flex flex-col gap-2">
            <ConnectOAuthButton
              workspaceId={data.workspaceId}
              connectorId={connection.connectorId}
              provider={connection.oauth.provider}
              connectionId={connection.id}
              returnPath={data.basePath}
              offerAccountChange
            />
          </div>
        ) : (
          <p className="m-0">{oauth("askToReconnect")}</p>
        )}
        {reconnectFailure ? (
          <ReconnectFailureDetail failure={reconnectFailure} />
        ) : null}
      </Banner>
    );
  }

  if (problem === "auth-failed") {
    const { keyStrategy, appleAds } = data;
    const fix = !canUpdate
      ? null
      : keyStrategy
        ? {
            anchor: "replace-key",
            label: appleAds
              ? ads("setUpNewKey")
              : t("fixKey", { name: data.keyName }),
            detail: appleAds
              ? ads("setUpNewKeyDetail")
              : detail("uploadNewKeyDetail"),
          }
        : connection.oauth
          ? null
          : customApi
            ? {
                anchor: "custom-api-login",
                label: t("fixLogin"),
                detail: detail("enterTokenDetail"),
              }
            : {
                anchor: "edit-connection",
                label: t("fixToken"),
                detail: detail("enterTokenDetail"),
              };
    // What to do where no button can do it here.
    const advice = keyStrategy
      ? canUpdate
        ? null
        : detail("askUploadKey", { name: data.keyName })
      : connection.oauth
        ? detail(
            data.searchConsole
              ? "restoreSearchConsole"
              : "checkProviderPermissions",
          )
        : canUpdate
          ? null
          : detail("askUpdateCredentials");
    return (
      <Banner
        tone="error"
        title={detail("pausedCredentials")}
        action={
          fix ? (
            <Fix data={data} tab="settings" anchor={fix.anchor}>
              {fix.label}
            </Fix>
          ) : undefined
        }
      >
        {data.authMessage ? <p className="m-0">{data.authMessage}</p> : null}
        {fix ? <p className="m-0">{fix.detail}</p> : null}
        {advice ? <p className="m-0">{advice}</p> : null}
      </Banner>
    );
  }

  if (problem === "update-available" && customApi)
    return (
      <Banner
        tone="info"
        title={update("banner", {
          name: data.pinnedVersion?.document.name ?? connection.name,
          version: customApi.currentVersion,
        })}
        action={
          canUpdate ? (
            <Button size="small" variant="secondary" asChild>
              <Link href={`${data.basePath}/custom-api-update`}>
                {update("review")}
              </Link>
            </Button>
          ) : undefined
        }
      />
    );

  if (problem === "history" && data.historyNote) {
    const reload =
      data.canReloadHistory &&
      (data.historyNote === "failed" || data.historyNote === "incomplete");
    return (
      <Banner
        tone="info"
        title={history(data.historyNote, {
          datasets: listNames(
            data.detail.history.incompleteDatasets.map((d) => d.name),
            locale,
          ),
        })}
        action={
          reload ? (
            <Fix data={data} tab="sync" anchor="history-reload">
              {t("reloadHistory")}
            </Fix>
          ) : undefined
        }
      />
    );
  }
  return null;
}
