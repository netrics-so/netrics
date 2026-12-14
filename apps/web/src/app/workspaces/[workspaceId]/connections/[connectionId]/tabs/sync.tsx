import { redirect } from "next/navigation";
import type { ReactElement } from "react";

import { Banner } from "@netrics/ui/components/banner";
import { Card } from "@netrics/ui/components/card";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";

import { CustomApiConnectionRequests } from "@/components/custom-api/connection-requests";
import { RelativeTime } from "@/components/data-area/relative-time";
import { UrlStateProvider } from "@/components/data-area/use-url-state";
import { listNames } from "@/lib/apple-ads";
import { listWorkspaceSyncRuns } from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import { intervalLabel } from "@/lib/relative-time";
import { requireSession } from "@/lib/session";

import { ConnectionItemImages } from "../connection-item-images";
import { ConnectionRecordSkips } from "../connection-record-skips";
import { ConnectionRunsTable } from "../connection-runs-table";
import { editReason, headerReasons } from "../header-reasons";
import { HistoryReload } from "../history-reload";
import { type ConnectionPageData } from "../load-connection";
import {
  clampedRunsPage,
  connectionRunsHref,
  RUNS_PAGE_SIZE,
  runsPageOf,
} from "../runs-page";
import { SyncIntervalSettings } from "../sync-interval-settings";

/**
 * The Sync tab (spec "Detail page": schedule and the full run history,
 * paged; plan Task 14):
 *
 * - Schedule (`#sync-interval`): how often it syncs (the value carries
 *   `data-testid="sync-interval-value"`), where that comes from, the
 *   next sync and the last successful one, and the interval's control.
 *   There is no pause (Finding 4).
 * - History (`#history-reload`), for a connector that can read its
 *   history again: the history note and Reload history, which follows
 *   the frame's rule for its reason (header-reasons.ts).
 * - A custom API's requests, skipped records and item images.
 * - Every run, 25 to a page on the server (`?tab=sync&page=N`); a page
 *   past the end goes to the last one. The count and the table come from
 *   one response.
 */
export async function SyncTab({
  data,
  query,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, detail, canUpdate, locale, workspaceId } = data;
  const { history } = detail;
  const { forwarded } = await requireSession();
  const page = runsPageOf(query);
  const [t, d, intervalT, historyT, formats, runs] = await Promise.all([
    getT("sources.connectionPage"),
    getT("connections.detail"),
    getT("connections.syncInterval"),
    getT("connections.history"),
    getT("formats.nextSync"),
    listWorkspaceSyncRuns(forwarded, workspaceId, {
      connectionId: connection.id,
      page,
      pageSize: RUNS_PAGE_SIZE,
    }),
  ]);
  const last = clampedRunsPage(page, runs.total, RUNS_PAGE_SIZE);
  if (last !== null) redirect(connectionRunsHref(data.basePath, last));

  const reasons = headerReasons(
    {
      canUpdate,
      canDelete: data.canDelete,
      setupPending: connection.setupPending,
      needsReconnect: data.needsReconnect,
      oauthProvider: connection.oauth?.provider ?? null,
      customApi: connection.customApi !== null,
    },
    locale,
  );

  // Schedule: the interval and where it comes from, the next and the
  // last sync. The scheduler skips a connection whose sign-in fails.
  const interval = intervalLabel(connection.state.pollIntervalSeconds, locale);
  const intervalSource = connection.syncInterval
    ? t(
        connection.syncInterval.chosenSeconds === null
          ? "tiles.intervalDefault"
          : connection.syncInterval.belowMinimum
            ? "tiles.intervalRaised"
            : "tiles.intervalChosen",
      )
    : undefined;
  const pausedUntil =
    connection.state.authState === "needs_reauthorization"
      ? formats("pausedReconnect")
      : connection.state.authState === "auth_failed"
        ? formats("pausedCredentials")
        : null;
  const schedule: KeyValueItem[] = [
    {
      id: "interval",
      term: t("sync.every"),
      value: <span data-testid="sync-interval-value">{interval}</span>,
      ...(intervalSource ? { description: intervalSource } : {}),
    },
    {
      id: "next",
      term: t("tiles.nextSync"),
      value: pausedUntil ? (
        t("tiles.paused")
      ) : (
        <RelativeTime
          value={connection.setupPending ? null : connection.state.nextDueAt}
          locale={locale}
        />
      ),
      ...(pausedUntil ? { description: pausedUntil } : {}),
    },
    {
      id: "last",
      term: t("tiles.lastSuccess"),
      value: (
        <RelativeTime value={connection.state.lastSuccessAt} locale={locale} />
      ),
    },
  ];

  const incompleteNames = listNames(
    history.incompleteDatasets.map((dataset) => dataset.name),
    locale,
  );
  const historyTone =
    data.historyNote === "loading" ? ("info" as const) : ("warning" as const);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Card
        id="sync-interval"
        title={t("sync.scheduleTitle")}
        description={intervalT("intro")}
        headingLevel={2}
      >
        <div className="flex min-w-0 flex-col gap-5">
          <KeyValueList items={schedule} />
          {connection.syncInterval ? (
            <SyncIntervalSettings
              workspaceId={workspaceId}
              connectionId={connection.id}
              syncInterval={connection.syncInterval}
              disabledReason={editReason(
                { canUpdate, setupPending: connection.setupPending },
                locale,
              )}
            />
          ) : null}
        </div>
      </Card>

      {history.supportsBackfill ? (
        <Card
          id="history-reload"
          title={t("sync.historyTitle")}
          description={t("sync.historyDescription", {
            days: history.backfillDays,
          })}
          headingLevel={2}
        >
          <div className="flex min-w-0 flex-col gap-4">
            {data.historyNote ? (
              <Banner
                tone={historyTone}
                role="status"
                title={historyT(data.historyNote, {
                  datasets: incompleteNames,
                })}
              />
            ) : null}
            <HistoryReload
              workspaceId={workspaceId}
              connectionId={connection.id}
              connectionName={connection.name}
              history={history}
              blockedReason={reasons.reloadHistory}
            />
          </div>
        </Card>
      ) : data.historyNote ? (
        <Banner
          tone={historyTone}
          role="status"
          title={historyT(data.historyNote, { datasets: incompleteNames })}
        />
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

      <Card
        id="sync-runs"
        title={t("sync.runsTitle")}
        description={t("sync.runsDescription")}
        headingLevel={2}
      >
        <UrlStateProvider>
          <ConnectionRunsTable
            basePath={data.basePath}
            runs={runs.runs}
            page={page}
            total={runs.total}
            pageSize={RUNS_PAGE_SIZE}
            rowCounts={connection.customApi === null}
            emptyText={
              connection.setupPending ? d("nothingSyncs") : d("noRuns")
            }
          />
        </UrlStateProvider>
      </Card>
    </div>
  );
}
