import type { ReactElement } from "react";

import { getT } from "@/lib/i18n/server";
import { listNames } from "@/lib/apple-ads";
import { relativeTime } from "@/lib/relative-time";
import { CustomApiConnectionRequests } from "@/components/custom-api/connection-requests";

import { ConnectionItemImages } from "../connection-item-images";
import { ConnectionRecordSkips } from "../connection-record-skips";
import { HistoryReload } from "../history-reload";
import type { ConnectionPageData } from "../load-connection";
import { SyncIntervalSettings } from "../sync-interval-settings";
import { SyncRunError } from "../sync-run-error";

function shortWindow(from: string, to: string): string {
  return `${from.slice(0, 10)} → ${to.slice(0, 10)}`;
}

/**
 * The Sync tab: the schedule, the history and its reload, the last run's
 * details and every run.
 *
 * PLACEHOLDER (plan Task 13): the sections of the old single page, moved
 * here with their legacy markup and ids unchanged (`#sync-interval`,
 * `#history-reload`, `#custom-api-requests`, `#record-skips`,
 * `#item-images`); a later task of the plan (14 to 18) rebuilds this tab
 * on @netrics/ui, with the paged run history.
 */
export async function SyncTab({
  data,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, detail, canUpdate, locale } = data;
  const { syncRuns, history } = detail;
  const customApi = connection.customApi;
  const [t, syncIntervalT, historyT] = await Promise.all([
    getT("connections.detail"),
    getT("connections.syncInterval"),
    getT("connections.history"),
  ]);
  // Streams without a time window read everything: their runs have none.
  const windowless =
    data.pinnedVersion?.document.streams.every(
      (stream) => stream.window.type === "none",
    ) ?? false;
  const incompleteNames = listNames(
    history.incompleteDatasets.map((dataset) => dataset.name),
    locale,
  );

  return (
    <>
      {canUpdate && !connection.setupPending && connection.syncInterval ? (
        <div className="card" id="sync-interval">
          <h2>{syncIntervalT("title")}</h2>
          <SyncIntervalSettings
            workspaceId={data.workspaceId}
            connectionId={connection.id}
            syncInterval={connection.syncInterval}
          />
        </div>
      ) : null}

      {data.historyNote ? (
        <div className="notice page-alert" role="status">
          {historyT(data.historyNote, { datasets: incompleteNames })}
        </div>
      ) : null}
      {data.canReloadHistory ? (
        <div className="card" id="history-reload">
          <HistoryReload
            workspaceId={data.workspaceId}
            connectionId={connection.id}
            connectionName={connection.name}
            history={history}
          />
        </div>
      ) : null}

      {connection.customApiRequests ? (
        <CustomApiConnectionRequests requests={connection.customApiRequests} />
      ) : null}
      {detail.recordSkips ? (
        <ConnectionRecordSkips streams={detail.recordSkips} />
      ) : null}
      {detail.itemImages ? (
        <ConnectionItemImages streams={detail.itemImages} />
      ) : null}

      <div className="card">
        <h2>{t("syncRuns")}</h2>
        {syncRuns.length === 0 ? (
          <p className="muted">
            {connection.setupPending ? t("nothingSyncs") : t("noRuns")}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("runs.status")}</th>
                <th>{t("runs.mode")}</th>
                <th>{t("runs.window")}</th>
                {customApi ? null : <th>{t("runs.observations")}</th>}
                <th>{t("runs.attempt")}</th>
                <th>{t("runs.error")}</th>
                <th>{t("runs.started")}</th>
                <th>{t("runs.finished")}</th>
              </tr>
            </thead>
            <tbody>
              {syncRuns.map((run) => (
                <tr key={run.id}>
                  <td>{t(`runStatus.${run.status}`)}</td>
                  <td>{t(`runMode.${run.mode}`)}</td>
                  <td className="muted">
                    {windowless
                      ? "—"
                      : shortWindow(run.requestedFrom, run.requestedTo)}
                  </td>
                  {customApi ? null : <td>{run.observationsWritten}</td>}
                  <td>{run.attempt}</td>
                  <td className="muted">
                    <SyncRunError run={run} />
                  </td>
                  <td className="muted">
                    {relativeTime(run.startedAt, locale)}
                  </td>
                  <td className="muted">
                    {relativeTime(run.finishedAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
