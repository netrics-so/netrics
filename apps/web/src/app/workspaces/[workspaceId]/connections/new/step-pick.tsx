"use client";

import { useMemo } from "react";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Section } from "@netrics/ui/components/section";

import { AppPicker } from "../app-picker";
import { ConfigOptionsPicker } from "../config-options-picker";
import { FinishSetup } from "../finish-setup";
import { ReconnectBanner } from "../reconnect-banner";
import { RetentionFields } from "../retention-fields";
import type { Draft } from "./draft";
import { listConfigOptions } from "@/lib/api";
import { resourcesFromConfig } from "@/lib/config-resources";
import {
  coerceConfigValues,
  explicitEmptyKeys,
  parseConfigSchema,
} from "@/lib/config-schema";
import { useT } from "@/lib/i18n/client";
import {
  APP_STORE_CONNECT_PROVIDER,
  signedKeyStrategyOf,
} from "@/lib/signed-key";

/**
 * Add source, step 3 (plan Task 19), for a connector whose check passed:
 * what to sync. The resources the check found (all ticked; the App
 * Store's apps in the shared AppPicker; an HTTP check's entries listed,
 * not chosen), the settings chosen per resource (#891) and each
 * dataset's retention (#492). The wizard's footer creates the source.
 */
export function StepPick({
  workspaceId,
  connector,
  draft,
  onChange,
  onSettlingChange,
  pending,
  error,
  resourceError,
}: {
  workspaceId: string;
  connector: ConnectorCatalogEntry;
  draft: Draft;
  /** A choice changes no credential: the check stands. */
  onChange: (change: Partial<Draft>) => void;
  /** A picker's restored choices wait for a listing (#937 review). */
  onSettlingChange: (key: string, busy: boolean) => void;
  pending: boolean;
  /** Why the source was not created (the create request failed). */
  error: string | null;
  /** Nothing ticked: said at the list. */
  resourceError: string | null;
}) {
  const t = useT("sources.addSource");
  const retentionT = useT("connections.retention");
  const preview = draft.preview!;
  const keyStrategy = signedKeyStrategyOf(connector);
  const appStore = keyStrategy?.provider === APP_STORE_CONNECT_PROVIDER;
  const fixedResources = resourcesFromConfig(connector.id);
  const fields = useMemo(
    () => parseConfigSchema(connector.configSchema),
    [connector],
  );
  const pickedFields = useMemo(
    () =>
      (connector.configOptions ?? []).flatMap((entry) => {
        const field = fields.find((candidate) => candidate.key === entry.key);
        return field ? [{ field, maxSelected: entry.maxSelected }] : [];
      }),
    [connector, fields],
  );
  const explicitEmpty = useMemo(
    () => explicitEmptyKeys(pickedFields.map((picked) => picked.field)),
    [pickedFields],
  );
  const name = keyStrategy?.providerName ?? connector.name;
  const ticked = (id: string) => draft.selectedResources?.has(id) ?? true;
  const resources = preview.resources;

  function toggle(id: string, on: boolean) {
    const next = new Set(
      draft.selectedResources ?? resources.map((resource) => resource.id),
    );
    if (on) next.add(id);
    else next.delete(id);
    onChange({ selectedResources: next });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Banner
        tone="info"
        role="status"
        title={t("checkPassed", { connector: name })}
      >
        {preview.check.message ? (
          <p className="m-0 break-words">{preview.check.message}</p>
        ) : null}
      </Banner>
      <Card title={t("pickTitle")} headingLevel={2}>
        {appStore ? (
          <AppPicker
            resources={resources}
            value={draft.appSelection}
            onChange={(appSelection) => onChange({ appSelection })}
            disabled={pending}
          />
        ) : resources.length === 0 ? (
          <p className="m-0 text-sm leading-5 text-ink-muted">
            {t("noResources", { connector: name })}
          </p>
        ) : fixedResources ? (
          <div className="flex min-w-0 flex-col gap-2">
            <p className="m-0 text-sm leading-5 text-ink-muted">
              {t("configResources", { count: resources.length })}
            </p>
            <ul className="m-0 flex min-w-0 list-none flex-col gap-1 p-0 text-sm leading-5">
              {resources.map((resource) => (
                <li key={resource.id} className="break-words">
                  {resource.name}{" "}
                  <span className="text-ink-muted">({resource.kind})</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <FieldGroup
            label={t("resourcesLabel")}
            description={t("resourcesDescription")}
            {...(resourceError ? { error: resourceError } : {})}
            disabled={pending}
          >
            <div className="flex min-w-0 flex-col gap-1">
              {resources.map((resource) => (
                <Checkbox
                  key={resource.id}
                  label={resource.name}
                  description={resource.kind}
                  checked={ticked(resource.id)}
                  disabled={pending}
                  onCheckedChange={(on) => toggle(resource.id, on)}
                />
              ))}
            </div>
          </FieldGroup>
        )}
        {!appStore && !fixedResources && resources.length > 0
          ? pickedFields.map(({ field, maxSelected }) => (
              <ConfigOptionsPicker
                key={field.key}
                field={field}
                maxSelected={maxSelected}
                resources={resources
                  .filter((resource) => ticked(resource.id))
                  .map(({ id, name: resourceName }) => ({
                    id,
                    name: resourceName,
                  }))}
                value={draft.configValues[field.key] ?? ""}
                disabled={pending}
                // An unticked resource is not connected: its choices go.
                dropOutsideResources
                leftOutResources={resources
                  .filter((resource) => !ticked(resource.id))
                  .map((resource) => resource.id)}
                initialPicked={draft.pickedOwners[field.key] ?? null}
                onSettlingChange={(busy) => onSettlingChange(field.key, busy)}
                onPickedChange={(next) =>
                  onChange({
                    pickedOwners: { ...draft.pickedOwners, [field.key]: next },
                  })
                }
                onChange={(value) =>
                  onChange({
                    configValues: { ...draft.configValues, [field.key]: value },
                  })
                }
                load={(resourceId) =>
                  listConfigOptions(workspaceId, {
                    connectorId: connector.id,
                    // Pickers take a token (no signed key has one).
                    config: coerceConfigValues(
                      fields,
                      draft.configValues,
                      explicitEmpty,
                    ),
                    ...(keyStrategy === null && draft.token !== ""
                      ? { credentials: { token: draft.token } }
                      : {}),
                    key: field.key,
                    resourceId,
                  })
                }
              />
            ))
          : null}
      </Card>
      {connector.datasets?.length ? (
        <Section
          title={retentionT("setupTitle")}
          description={retentionT("setupIntro")}
        >
          <RetentionFields
            idPrefix="setup-retention"
            datasets={connector.datasets}
            values={draft.retention}
            disabled={pending}
            onChange={(retention) => onChange({ retention })}
          />
        </Section>
      ) : null}
      {error ? (
        <Banner tone="error" role="alert" title={t("createFailed")}>
          <p className="m-0">{t("createFailedDescription")}</p>
          <p className="m-0 text-[13px] leading-5 break-words">{error}</p>
        </Banner>
      ) : null}
    </div>
  );
}

/**
 * Pick for a source made at the provider's sign-in (OAuth, ADR 0012): it
 * holds the sign-in, not yet its settings, and syncs nothing until they
 * are saved. FinishSetup's form saves them and goes to done.
 */
export function StepFinishSetup({
  workspaceId,
  connection,
  connector,
  canUpdate,
  projectUnassigned,
  finishedHref,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  connector: ConnectorCatalogEntry | undefined;
  canUpdate: boolean;
  /** The project was archived meanwhile (`?projectNotice=unassigned`). */
  projectUnassigned: boolean;
  finishedHref: string;
}) {
  const t = useT("sources.addSource");
  const returnPath = `/workspaces/${workspaceId}/connections/${connection.id}`;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {projectUnassigned ? (
        <Banner tone="info" role="status" title={t("projectUnassigned")} />
      ) : null}
      <ReconnectBanner
        workspaceId={workspaceId}
        connection={connection}
        canUpdate={canUpdate}
        returnPath={returnPath}
      />
      <FinishSetup
        workspaceId={workspaceId}
        connection={connection}
        connector={connector}
        canUpdate={canUpdate}
        returnPath={returnPath}
        reconnect={false}
        finishedHref={finishedHref}
      />
    </div>
  );
}
