"use client";

import Link from "next/link";

import type { ConnectionDetail } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { useT } from "@/lib/i18n/client";

/** The first sync runs unless the source is already failing. */
function syncStarted(connection: ConnectionDetail): boolean {
  return (
    connection.state.health === "ok" || connection.state.health === "pending"
  );
}

/**
 * Add source, the last step (plan Task 19): what was created, in plain
 * words (the source, its connector and project), and whether its first
 * sync has started, or why not. Its next actions are the wizard's footer
 * (DoneActions).
 */
export function StepDone({
  connection,
  connectorName,
  projectName,
  count,
}: {
  connection: ConnectionDetail;
  connectorName: string;
  /** The project the source is in, null for none. */
  projectName: string | null;
  /** Sources created at once (Apple Ads: one per ad account). */
  count: number;
}) {
  const t = useT("sources.addSource");
  const health = useT("health.states");
  const many = count > 1;
  return (
    <Card
      title={
        many
          ? t("doneTitleMany", { count })
          : t("doneTitle", { name: connection.name })
      }
      description={
        many
          ? t("doneDescriptionMany", { count, connector: connectorName })
          : t("doneDescription", {
              name: connection.name,
              connector: connectorName,
            })
      }
      headingLevel={2}
    >
      <KeyValueList
        items={[
          ...(many
            ? []
            : [
                {
                  id: "source",
                  term: t("factSource"),
                  value: connection.name,
                },
              ]),
          { id: "connector", term: t("factConnector"), value: connectorName },
          {
            id: "project",
            term: t("factProject"),
            value: projectName ?? t("factProjectNone"),
          },
          {
            id: "sync",
            term: t("factFirstSync"),
            value: syncStarted(connection)
              ? t("syncStarted")
              : t("syncNotStarted", {
                  state: health(connection.state.health),
                }),
          },
        ]}
      />
    </Card>
  );
}

/**
 * Done's three next actions: open the source (primary; the Connected
 * list when several were created), add another, build a dashboard.
 */
export function DoneActions({
  workspaceId,
  connectionId,
  count,
}: {
  workspaceId: string;
  connectionId: string;
  count: number;
}) {
  const t = useT("sources.addSource");
  const base = `/workspaces/${workspaceId}`;
  return (
    <>
      <Button variant="secondary" asChild>
        <Link href={`${base}/dashboards`}>{t("buildDashboard")}</Link>
      </Button>
      <Button variant="secondary" icon="plus" asChild>
        <Link href={`${base}/connections/new`}>{t("addAnother")}</Link>
      </Button>
      <Button asChild>
        <Link
          href={
            count > 1
              ? `${base}/sources`
              : `${base}/connections/${connectionId}`
          }
        >
          {count > 1 ? t("openSources") : t("openSource")}
        </Link>
      </Button>
    </>
  );
}
