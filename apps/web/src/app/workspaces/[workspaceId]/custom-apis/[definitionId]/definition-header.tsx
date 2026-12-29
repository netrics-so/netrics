"use client";

import { Button } from "@netrics/ui/components/button";
import { Breadcrumb, PageHeader } from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";

import {
  definitionPageActions,
  useDefinitionActions,
  type DefinitionAccess,
  type DefinitionRef,
} from "@/components/custom-api/definition-actions";
import { customApisHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";

/**
 * A custom API's header (plan Task 20): back to Custom APIs, its name,
 * its version (and "Archived") as chips, how many connections use it;
 * Connect as the primary action, then Export, Restore a version and
 * Archive in the menu, the same actions and words as the list's row
 * menu, each disabled with its reason where it cannot be used.
 */
export function DefinitionHeader({
  workspaceId,
  definition,
  connectionCount,
  access,
}: {
  workspaceId: string;
  definition: DefinitionRef;
  connectionCount: number;
  access: DefinitionAccess;
}) {
  const t = useT("customApi");
  const { actionsFor, dialog } = useDefinitionActions(workspaceId, access);
  const actions = actionsFor(definition);
  const connect = actions.find((action) => action.id === "connect")!;
  const connections = t("detail.description", { count: connectionCount });
  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("detail.breadcrumbLabel")}
            items={[
              <Link key="list" href={customApisHref(workspaceId)}>
                {t("list.title")}
              </Link>,
            ]}
          />
        }
        title={definition.name}
        status={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <StatusChip tone="neutral">
              {t("list.version", { version: definition.currentVersion })}
            </StatusChip>
            {definition.archivedAt !== null ? (
              <StatusChip tone="neutral">
                {t("list.status.archived")}
              </StatusChip>
            ) : null}
          </span>
        }
        description={
          definition.archivedAt !== null
            ? t("detail.archivedDescription", { connections })
            : connections
        }
        primaryAction={
          connect.href ? (
            <Button icon="plug" asChild>
              <Link href={connect.href}>{connect.label}</Link>
            </Button>
          ) : (
            <Button
              icon="plug"
              disabled
              {...(connect.disabledReason
                ? { disabledReason: connect.disabledReason }
                : {})}
            >
              {connect.label}
            </Button>
          )
        }
        menuActions={definitionPageActions(
          actions.filter((action) => action.id !== "connect"),
        )}
        moreLabel={t("menu.more")}
      />
      {dialog}
    </>
  );
}
