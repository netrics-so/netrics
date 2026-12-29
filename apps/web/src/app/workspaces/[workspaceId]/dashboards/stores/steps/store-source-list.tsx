"use client";

import Link from "next/link";

import type { StoreTemplateOptions } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { connectionHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";

const CONNECTORS = {
  "app-store-connect": "App Store Connect",
  "google-play": "Google Play",
} as const;

/*
 * The App Portfolio's store sources as one box each (its connector and
 * how many apps are known), for the wizard's Sources step and the
 * installed page's Apps tab. A source whose setup is unfinished cannot be
 * chosen: it says so, with "Finish setting up" for a role that may.
 */
export function StoreSourceList({
  workspaceId,
  connections,
  checked,
  onToggle,
  canFixSources,
  held = null,
}: {
  workspaceId: string;
  connections: StoreTemplateOptions["connections"];
  /** Whether a source's box is ticked. */
  checked: (connection: StoreTemplateOptions["connections"][number]) => boolean;
  onToggle: (connectionId: string, checked: boolean) => void;
  /** The role may finish a source's setup. */
  canFixSources: boolean;
  /**
   * Every set-up source's box is disabled, with this reason when it has
   * one (an empty string: disabled without one); null: they can change.
   */
  held?: string | null;
}) {
  const t = useT("storeInstall");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {connections.map((connection) => (
        <div key={connection.id} className="flex min-w-0 flex-col">
          <Checkbox
            label={connection.name}
            description={t("sources.appsKnown", {
              connector: CONNECTORS[connection.connectorId],
              count: connection.apps.length,
            })}
            checked={checked(connection)}
            onCheckedChange={(value) => onToggle(connection.id, value)}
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
              : held !== null
                ? { disabled: true, ...(held ? { disabledReason: held } : {}) }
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
  );
}
