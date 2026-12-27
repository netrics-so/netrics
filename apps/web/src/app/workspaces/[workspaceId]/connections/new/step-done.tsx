"use client";

import Link from "next/link";

import type { ConnectionDetail } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { displayHealth } from "@/lib/connection-health";
import { useT } from "@/lib/i18n/client";
import { startHrefs } from "@/lib/overview";
import type { ProjectFact } from "@/lib/project-scope";

/** The source syncs as planned (it is not failing). */
function healthy(connection: ConnectionDetail): boolean {
  return (
    connection.state.health === "ok" || connection.state.health === "pending"
  );
}

/**
 * Add source, the last step (plan Task 19): what was created and where
 * it stands, in plain words (the source, its connector and project, its
 * sync), then the wizard's footer with the next actions (DoneActions).
 * `fresh`: this page just created it, so it says so and that the first
 * sync has started. Any other source opened at done (an old link, a
 * reload) is told as it stands: connected, and its sync's real state.
 */
export function StepDone({
  connection,
  connectorName,
  project,
  count,
  fresh,
}: {
  connection: ConnectionDetail;
  connectorName: string;
  /** The project the source is in: by name, none, or unknown. */
  project: ProjectFact;
  /** Sources created at once (Apple Ads: one per ad account). */
  count: number;
  /** Created by this page just now. */
  fresh: boolean;
}) {
  const t = useT("sources.addSource");
  const health = useT("health.states");
  const many = fresh && count > 1;
  const synced = connection.state.lastSuccessAt !== null;
  const sync = !healthy(connection)
    ? t("syncNotStarted", { state: health(displayHealth(connection.state)) })
    : synced
      ? t("syncDone")
      : fresh
        ? t("syncStarted")
        : t("syncWaiting");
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
          : fresh
            ? t("doneDescription", {
                name: connection.name,
                connector: connectorName,
              })
            : t("doneDescriptionExisting", {
                name: connection.name,
                connector: connectorName,
              })
      }
      headingLevel={2}
    >
      <KeyValueList
        aria-label={t("factsLabel")}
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
            value:
              project === "none"
                ? t("factProjectNone")
                : project === "unknown"
                  ? t("factProjectUnknown")
                  : project.name,
          },
          {
            id: "sync",
            term: synced ? t("factLastSync") : t("factFirstSync"),
            value: sync,
          },
        ]}
      />
    </Card>
  );
}

/**
 * Done's three next actions: open the source (primary; the Connected
 * list when several were created), add another, build a dashboard. The
 * last is step 2 of the Overview's "Get started" (startHrefs): the New
 * dashboard flyout on "One slide per connected source" once the
 * workspace has a real source, blank with demo data only.
 */
export function DoneActions({
  workspaceId,
  connectionId,
  count,
  realSource,
  onFollow,
}: {
  workspaceId: string;
  connectionId: string;
  count: number;
  /** The workspace has a source that is not demo data (this one or another). */
  realSource: boolean;
  /** One of them was followed: done is left, its run is over. */
  onFollow?: () => void;
}) {
  const t = useT("sources.addSource");
  const base = `/workspaces/${workspaceId}`;
  return (
    <>
      <Button variant="secondary" asChild>
        <Link
          href={
            startHrefs(workspaceId, {
              realSources: realSource ? 1 : 0,
              newestDashboardId: null,
            }).dashboard
          }
          onClick={onFollow}
        >
          {t("buildDashboard")}
        </Link>
      </Button>
      <Button variant="secondary" icon="plus" asChild>
        <Link href={`${base}/connections/new`} onClick={onFollow}>
          {t("addAnother")}
        </Link>
      </Button>
      <Button asChild>
        <Link
          onClick={onFollow}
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
