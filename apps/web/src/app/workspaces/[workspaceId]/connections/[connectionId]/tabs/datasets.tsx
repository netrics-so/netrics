import Link from "next/link";
import type { ReactElement } from "react";

import { can } from "@netrics/domain";

import {
  getConnectionDatasets,
  getConnectionRetention,
  listObservations,
  listWorkspaceMetrics,
} from "@/lib/api";
import { getConnectionDataSources } from "@/lib/data-api";
import { observationBreakdown } from "@/lib/format-metric";
import { getT } from "@/lib/i18n/server";

import { DatasetSettings } from "../dataset-settings";
import { connectionSession, type ConnectionPageData } from "../load-connection";
import { RetentionSettings } from "../retention-settings";

/**
 * The Datasets tab: which datasets the source syncs, how long it keeps
 * them, its data tables and its latest values.
 *
 * PLACEHOLDER (plan Task 13): the sections of the old single page, moved
 * here with their legacy markup and ids unchanged (`#datasets`,
 * `#retention`); a later task of the plan (14 to 18) rebuilds this tab on
 * @netrics/ui. Only this tab loads observations, retention and datasets.
 */
export async function DatasetsTab({
  data,
}: {
  data: ConnectionPageData;
  query: Record<string, string | string[] | undefined>;
}): Promise<ReactElement> {
  const { connection, connector, role, canUpdate, canReadData, locale } = data;
  const { workspaceId } = data;
  const connectionId = connection.id;
  const customApi = connection.customApi;
  const { forwarded } = await connectionSession();
  const [t, retentionT, datasetsT] = await Promise.all([
    getT("connections.detail"),
    getT("connections.retention"),
    getT("connections.datasets"),
  ]);
  const noObservations = Promise.resolve({ observations: [] });
  const [
    { observations },
    { observations: changed },
    { metrics },
    retentionResult,
    datasetsResult,
  ] = await Promise.all([
    canReadData
      ? listObservations(forwarded, workspaceId, connectionId, { limit: 100 })
      : noObservations,
    // The list leaves out values of 0 (#623): days without downloads or
    // reviews would otherwise bury the values that changed.
    canReadData
      ? listObservations(forwarded, workspaceId, connectionId, {
          limit: 100,
          nonZero: true,
        })
      : noObservations,
    listWorkspaceMetrics(forwarded, workspaceId),
    getConnectionRetention(forwarded, workspaceId, connectionId),
    getConnectionDatasets(forwarded, workspaceId, connectionId),
  ]);
  // Which datasets it syncs (#964), for connectors with optional ones.
  const datasetChoice =
    datasetsResult?.datasets.some((dataset) => dataset.optional) === true
      ? datasetsResult.datasets
      : null;
  // Dataset retention (#492), for connectors that collect data tables.
  const retention =
    retentionResult && retentionResult.retention.datasets.length > 0
      ? retentionResult.retention
      : null;
  // Metric names for the observations table (the key stays in the tooltip).
  const own = metrics.filter((metric) => metric.connectionId === connectionId);
  const metricNames = new Map(own.map((metric) => [metric.key, metric.name]));
  // Breakdown dimension names in the viewer's language, from the API.
  const dimensionNames: Record<string, string> = Object.assign(
    {},
    ...own.map((metric) => metric.dimensionNames),
  );
  // A custom API stores records in datasets, never observations (#834):
  // its page lists the datasets with their rows instead.
  const customApiDatasets =
    customApi && can(role, "data:preview")
      ? (
          await getConnectionDataSources(
            workspaceId,
            connectionId,
            forwarded,
          ).catch(() => [])
        ).filter((source) => source.kind === "source")
      : [];
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
  const dataTables =
    ((connector?.datasetsCount ?? 0) > 0 || customApi) &&
    can(role, "data:preview");
  const latest = connector?.metricsCount !== 0 && !customApi && canReadData;

  return (
    <>
      {datasetChoice && !connection.setupPending ? (
        <div className="card" id="datasets">
          <h2>{datasetsT(customApi ? "titleStreams" : "title")}</h2>
          <DatasetSettings
            workspaceId={workspaceId}
            connectionId={connectionId}
            datasets={datasetChoice}
            canUpdate={canUpdate}
            streams={customApi !== null}
          />
        </div>
      ) : null}

      {retention ? (
        <div className="card" id="retention">
          <h2>{retentionT("title")}</h2>
          <RetentionSettings
            workspaceId={workspaceId}
            connectionId={connectionId}
            retention={retention}
            canUpdate={canUpdate}
            setup={connection.setupPending}
          />
        </div>
      ) : null}

      {dataTables ? (
        <div className="card">
          <h2>{t("dataTables")}</h2>
          <p className="muted">{t("dataTablesHelp")}</p>
          {customApi ? (
            customApiDatasets.length ? (
              <ul>
                {customApiDatasets.map((dataset) => (
                  <li key={dataset.id}>
                    {dataset.name}
                    {dataset.rowCount !== null
                      ? ` · ${t("datasetRows", { count: dataset.rowCount })}`
                      : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{t("noRecords")}</p>
            )
          ) : null}
          <Link href={`/workspaces/${workspaceId}/data`}>{t("openData")}</Link>
        </div>
      ) : null}

      {latest ? (
        <div className="card">
          <h2>{t("latestObservations")}</h2>
          {observations.length === 0 ? (
            <p className="muted">{t("noObservations")}</p>
          ) : changed.length === 0 ? (
            <p className="muted">{t("onlyZeroObservations")}</p>
          ) : (
            <>
              <p className="muted">{t("zeroObservationsHidden")}</p>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("observations.metric")}</th>
                    <th>{t("observations.resource")}</th>
                    <th>{t("observations.breakdown")}</th>
                    <th>{t("observations.day")}</th>
                    <th>{t("observations.value")}</th>
                  </tr>
                </thead>
                <tbody>
                  {changed.map((observation) => (
                    <tr
                      key={`${observation.metricKey}/${observation.seriesKey}/${observation.sourceTimestamp}`}
                    >
                      <td title={observation.metricKey}>
                        {metricNames.get(observation.metricKey) ??
                          observation.metricKey}
                      </td>
                      <td
                        className="muted"
                        title={
                          observation.resourceName
                            ? observation.dimensions.resource
                            : undefined
                        }
                      >
                        {observation.resourceName ??
                          observation.dimensions.resource ??
                          "—"}
                      </td>
                      <td>
                        {observationBreakdown(observation.dimensions).map(
                          ([dimension, value]) => (
                            <div key={dimension}>
                              <span className="muted">
                                {dimensionNames[dimension] ?? dimension}
                              </span>{" "}
                              {value}
                            </div>
                          ),
                        )}
                      </td>
                      <td className="muted nowrap">
                        {observation.sourceTimestamp.slice(0, 10)}
                      </td>
                      <td className="nowrap">
                        {numbers.format(observation.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
