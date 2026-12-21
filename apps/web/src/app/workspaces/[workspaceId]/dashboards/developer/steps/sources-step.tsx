"use client";

import Link from "next/link";

import { DEVELOPER_TEMPLATE_CONNECTIONS_MAX } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { addSourceHref, connectionHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";

import type { DeveloperInstall } from "../use-developer-install";

/** The ids the wizard focuses (an error, an item of "Before you create it"). */
export const NAME_FIELD = "developer-install-name";
export const SOURCES_FIELD = "developer-install-sources";

/*
 * Step 1, Sources: the dashboard's name and the sources it reads, a
 * checkbox row each (connector, resources, project). A source being set
 * up is listed but cannot be chosen (the install endpoint refuses it),
 * with "Finish setting up" for a role that may. More than the limit is
 * the group's error. Without any source the step is an EmptyState that
 * leads to Add source (for a role that may add one) and says how to come
 * back here.
 */
export function SourcesStep({
  install,
  workspaceId,
  canAddSource,
  canFixSources,
}: {
  install: DeveloperInstall;
  workspaceId: string;
  canAddSource: boolean;
  canFixSources: boolean;
}) {
  const t = useT("developerInstall");
  const connectors = useT("developerTemplate");
  const { options, optionsState } = install;
  const heading = <Heading>{t("sources.title")}</Heading>;

  if (!options)
    return optionsState === "failed" ? (
      <div className="flex min-w-0 flex-col gap-6">
        {heading}
        <Banner
          tone="error"
          role="alert"
          title={t("sources.loadFailed")}
          action={
            <Button
              variant="secondary"
              size="small"
              icon="refresh"
              onClick={() => void install.reloadOptions()}
            >
              {t("sources.retry")}
            </Button>
          }
        />
      </div>
    ) : (
      <div className="flex min-w-0 flex-col gap-6" aria-busy="true">
        {heading}
        <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
          {t("sources.loading")}
        </p>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-2/3" />
      </div>
    );

  if (!options.connections.length)
    return (
      <EmptyState
        icon="plug"
        title={t("sources.emptyTitle")}
        description={
          canAddSource ? t("sources.emptyText") : t("sources.emptyNoRole")
        }
        action={
          canAddSource ? (
            <Button icon="plus" asChild>
              <Link href={addSourceHref(workspaceId)}>
                {t("sources.addSource")}
              </Link>
            </Button>
          ) : null
        }
      />
    );

  const projectName = new Map(
    options.projects.map((project) => [project.id, project.name]),
  );
  const nameMissing = !install.name.trim();
  const groupError = install.limitError ?? install.fieldError;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {heading}
      <Field
        label={t("sources.name")}
        description={t("sources.nameHelp")}
        {...(nameMissing ? { error: t("sources.nameMissing") } : {})}
      >
        <Input
          id={NAME_FIELD}
          value={install.name}
          required
          maxLength={100}
          autoComplete="off"
          onChange={(event) => install.setName(event.target.value)}
        />
      </Field>
      <FieldGroup
        id={SOURCES_FIELD}
        label={t("sources.label")}
        description={t("sources.help", {
          count: install.chosen.size,
          max: DEVELOPER_TEMPLATE_CONNECTIONS_MAX,
        })}
        {...(groupError ? { error: groupError } : {})}
      >
        <div className="flex min-w-0 flex-col gap-1">
          {options.connections.map((connection) => {
            const project =
              connection.projectId && projectName.has(connection.projectId)
                ? t("sources.inProject", {
                    name: projectName.get(connection.projectId)!,
                  })
                : t("sources.noProject");
            return (
              <div key={connection.id} className="flex min-w-0 flex-col">
                <Checkbox
                  label={connection.name}
                  description={t("sources.row", {
                    connector: connectors(
                      `connectors.${connection.connectorId}`,
                    ),
                    count: connection.resources.length,
                    project,
                  })}
                  checked={install.chosen.has(connection.id)}
                  onCheckedChange={() => install.toggle(connection.id)}
                  {...(connection.setupPending
                    ? {
                        disabled: true,
                        disabledReason: t("sources.pendingReason"),
                        badges: (
                          <StatusChip tone="warning">
                            {t("sources.pending")}
                          </StatusChip>
                        ),
                      }
                    : {})}
                />
                {connection.setupPending && canFixSources ? (
                  <div className="flex pb-2 pl-8">
                    <Button variant="secondary" size="small" asChild>
                      <Link href={connectionHref(workspaceId, connection.id)}>
                        {t("sources.finishSetup", { name: connection.name })}
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </FieldGroup>
    </div>
  );
}
