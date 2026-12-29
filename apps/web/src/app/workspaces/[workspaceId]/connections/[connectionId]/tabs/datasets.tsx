import Link from "next/link";
import type { ReactElement } from "react";

import { can } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import {
  getConnectionDatasets,
  getConnectionRetention,
  listObservations,
  listWorkspaceMetrics,
} from "@/lib/api";
import { dataHref } from "@/lib/build-links";
import { getConnectionDataSources } from "@/lib/data-api";
import { observationBreakdown } from "@/lib/format-metric";
import { getT } from "@/lib/i18n/server";
import { requireSession } from "@/lib/session";

import { DatasetsTable } from "../datasets-table";
import { editReason } from "../header-reasons";
import { type ConnectionPageData } from "../load-connection";
import { ObservationsTable, type ObservationRow } from "../observations-table";

/**
 * The Datasets tab (spec "Detail page", plan Task 14): the source's data
 * tables (a custom API's streams) in one table, each with its switch,
 * rows and retention, a link to Data & measures, and the latest values
 * of its metrics. Only this tab loads observations, retention and
 * datasets.
 *
 * - The datasets card (`#datasets`, the old anchor of the dataset
 *   choice and, through `#retention`, of the retention) shows for every
 *   source: one without data tables says so inside the table.
 * - Rows are counts, for a role that may preview data (editors and up);
 *   a viewer sees the column left out. Latest observations are data
 *   values (#1015): editors and up only, and never for a custom API,
 *   which stores records in datasets, not observations (#834).
 * - Who may change what is the frame's rule (`editReason`): a viewer
 *   and an unfinished setup see every switch read-only, with the reason.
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
  const { forwarded } = await requireSession();
  const [t, page, datasetsT] = await Promise.all([
    getT("connections.detail"),
    getT("sources.connectionPage.datasets"),
    getT("connections.datasets"),
  ]);
  const latest = connector?.metricsCount !== 0 && !customApi && canReadData;
  const preview = can(role, "data:preview");
  const noObservations = Promise.resolve({ observations: [] });
  const [
    { observations },
    { observations: changed },
    metrics,
    retentionResult,
    datasetsResult,
    sources,
  ] = await Promise.all([
    latest
      ? listObservations(forwarded, workspaceId, connectionId, { limit: 100 })
      : noObservations,
    // The list leaves out values of 0 (#623): days without downloads or
    // reviews would otherwise bury the values that changed.
    latest
      ? listObservations(forwarded, workspaceId, connectionId, {
          limit: 100,
          nonZero: true,
        })
      : noObservations,
    latest
      ? listWorkspaceMetrics(forwarded, workspaceId).then((r) => r.metrics)
      : Promise.resolve([]),
    getConnectionRetention(forwarded, workspaceId, connectionId),
    getConnectionDatasets(forwarded, workspaceId, connectionId),
    // Rows per dataset: counts of stored rows, for who may preview data.
    // Null when the request failed: the table says so instead of "—".
    preview
      ? getConnectionDataSources(workspaceId, connectionId, forwarded).catch(
          () => null,
        )
      : Promise.resolve([]),
  ]);
  const datasets = datasetsResult?.datasets ?? [];
  // Dataset retention (#492), for connectors that collect data tables.
  const retention =
    retentionResult && retentionResult.retention.datasets.length > 0
      ? retentionResult.retention
      : null;
  const rowCountsFailed = preview && sources === null;
  const rowCounts =
    preview && sources !== null
      ? Object.fromEntries(
          datasets.flatMap((dataset) => {
            const source = sources.find((s) => s.id === dataset.sourceId);
            return source && source.rowCount !== null
              ? [[dataset.key, source.rowCount]]
              : [];
          }),
        )
      : null;

  // Metric names for the observations table (the key is the second line).
  const own = metrics.filter((metric) => metric.connectionId === connectionId);
  const metricNames = new Map(own.map((metric) => [metric.key, metric.name]));
  // Breakdown dimension names in the viewer's language, from the API.
  const dimensionNames: Record<string, string> = Object.assign(
    {},
    ...own.map((metric) => metric.dimensionNames),
  );
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
  const observationRows: ObservationRow[] = changed.map((observation) => ({
    id: `${observation.metricKey}/${observation.seriesKey}/${observation.sourceTimestamp}`,
    metric: metricNames.get(observation.metricKey) ?? observation.metricKey,
    metricKey: observation.metricKey,
    resource:
      observation.resourceName ?? observation.dimensions.resource ?? null,
    breakdown: observationBreakdown(observation.dimensions)
      .map(
        ([dimension, value]) =>
          `${dimensionNames[dimension] ?? dimension} ${value}`,
      )
      .join(" · "),
    day: observation.sourceTimestamp.slice(0, 10),
    value: numbers.format(observation.value),
  }));
  const streams = customApi !== null;
  const dataLink =
    preview && datasets.length > 0 ? (
      <Button variant="secondary" size="small" asChild>
        <Link href={dataHref(workspaceId)} prefetch={false}>
          {t("openData")}
        </Link>
      </Button>
    ) : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Card
        id="datasets"
        title={page(streams ? "titleStreams" : "title")}
        description={
          datasets.length > 0
            ? datasetsT(streams ? "introStreams" : "intro")
            : undefined
        }
        headingLevel={2}
        actions={dataLink}
      >
        {/* The old page's retention anchor lands on the same table. */}
        <span id="retention" />
        <DatasetsTable
          workspaceId={workspaceId}
          connectionId={connectionId}
          datasets={datasets}
          retention={retention}
          canUpdate={canUpdate}
          streams={streams}
          readOnlyReason={editReason(
            { canUpdate, setupPending: connection.setupPending },
            locale,
          )}
          rowCounts={rowCounts}
          rowCountsFailed={rowCountsFailed}
          incompleteKeys={data.detail.history.incompleteDatasets.map(
            (dataset) => dataset.key,
          )}
          latestShown={latest}
        />
      </Card>

      {latest ? (
        <Card
          title={t("latestObservations")}
          {...(changed.length > 0
            ? { description: t("zeroObservationsHidden") }
            : {})}
          headingLevel={2}
        >
          <ObservationsTable
            rows={observationRows}
            emptyText={
              observations.length === 0
                ? t("noObservations")
                : t("onlyZeroObservations")
            }
          />
        </Card>
      ) : null}
    </div>
  );
}
