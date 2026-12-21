"use client";

import Link from "next/link";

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

import type { StoreInstall } from "../use-store-install";

/** The ids the wizard focuses (an error, an item of "Before you create it"). */
export const NAME_FIELD = "store-install-name";
export const SOURCES_FIELD = "store-install-sources";

const CONNECTORS = {
  "app-store-connect": "App Store Connect",
  "google-play": "Google Play",
} as const;

/*
 * Step 1, Sources: the dashboard's name and the store sources it reads,
 * with "Refresh apps". A source whose setup is unfinished is listed but
 * cannot be chosen (the install endpoint refuses it), with its "Finish
 * setting up" link for a role that may. Without any store source the
 * step is an EmptyState that leads to Add source (for a role that may
 * add one) and says how to come back here afterwards.
 */
export function SourcesStep({
  install,
  workspaceId,
  canAddSource,
  canFixSources,
}: {
  install: StoreInstall;
  workspaceId: string;
  canAddSource: boolean;
  canFixSources: boolean;
}) {
  const t = useT("storeInstall");
  const { options, optionsState, state, fieldError } = install;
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

  const nameMissing = !state.name.trim();
  const groupError =
    fieldError?.field === "sources" ? fieldError.message : undefined;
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
          value={state.name}
          required
          maxLength={100}
          autoComplete="off"
          onChange={(event) => install.setName(event.target.value)}
        />
      </Field>
      <FieldGroup
        id={SOURCES_FIELD}
        label={t("sources.label")}
        description={t("sources.help")}
        {...(groupError ? { error: groupError } : {})}
      >
        <div className="flex min-w-0 flex-col gap-1">
          {options.connections.map((connection) => (
            <div key={connection.id} className="flex min-w-0 flex-col">
              <Checkbox
                label={connection.name}
                description={t("sources.appsKnown", {
                  connector: CONNECTORS[connection.connectorId],
                  count: connection.apps.length,
                })}
                checked={
                  !connection.setupPending &&
                  state.selected.includes(connection.id)
                }
                onCheckedChange={(checked) =>
                  install.toggleSource(connection.id, checked)
                }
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
          ))}
        </div>
      </FieldGroup>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <Button
          variant="secondary"
          icon="refresh"
          loading={install.refreshing}
          disabled={install.chosen.length === 0}
          onClick={() => void install.refreshApps()}
        >
          {t("sources.refresh")}
        </Button>
        <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
          {install.refreshFailed
            ? t("apps.refreshFailed")
            : install.refreshed
              ? t("sources.refreshed")
              : t("sources.refreshHelp")}
        </p>
      </div>
    </div>
  );
}
