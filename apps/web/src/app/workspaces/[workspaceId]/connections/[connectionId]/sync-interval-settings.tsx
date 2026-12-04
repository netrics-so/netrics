"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import type { ConnectionSyncInterval } from "@netrics/contracts";

import {
  durationLabel,
  resolveSyncInterval,
  SyncIntervalSelect,
  syncIntervalChoiceOf,
  type SyncIntervalChoice,
} from "@/components/sync-interval-select";
import { apiErrorMessage, updateConnection } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { nextSyncLabel } from "@/lib/sync-schedule";

/**
 * A connection's sync interval (#962): the default, a preset or custom
 * minutes, within the connector's and the instance's bounds. Saving moves
 * the next sync with it (the server decides when).
 */
export function SyncIntervalSettings({
  workspaceId,
  connectionId,
  syncInterval,
}: {
  workspaceId: string;
  connectionId: string;
  syncInterval: ConnectionSyncInterval;
}) {
  const t = useT("connections.syncInterval");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  // A chosen interval a newer minimum overrides starts at that minimum.
  const [choice, setChoice] = useState<SyncIntervalChoice>(() =>
    syncIntervalChoiceOf(
      syncInterval.chosenSeconds === null
        ? null
        : Math.max(syncInterval.chosenSeconds, syncInterval.minSeconds),
      syncInterval,
    ),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const resolved = resolveSyncInterval(choice, syncInterval);
    if (!resolved.ok) {
      setError(
        t(resolved.problem, {
          min: durationLabel(syncInterval.minSeconds, locale),
          max: durationLabel(syncInterval.maxSeconds, locale),
        }),
      );
      return;
    }
    setPending(true);
    try {
      const { connection } = await updateConnection(workspaceId, connectionId, {
        syncIntervalSeconds: resolved.seconds,
      });
      setChoice(
        syncIntervalChoiceOf(
          connection.syncInterval?.chosenSeconds ?? resolved.seconds,
          connection.syncInterval ?? syncInterval,
        ),
      );
      setNotice(t("saved", { next: nextSyncLabel(connection.state, locale) }));
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="stack sync-interval-settings"
      onSubmit={onSubmit}
      // The bounds are checked here, with the reason in the viewer's language.
      noValidate
      data-testid="sync-interval-settings"
    >
      <p className="muted">{t("intro")}</p>
      {syncInterval.belowMinimum && syncInterval.chosenSeconds !== null ? (
        <div className="notice" role="note" data-testid="sync-interval-raised">
          {t("belowMinimum", {
            chosen: durationLabel(syncInterval.chosenSeconds, locale),
            min: durationLabel(syncInterval.minSeconds, locale),
          })}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="sync-interval-choice">{t("label")}</label>
        <SyncIntervalSelect
          id="sync-interval-choice"
          limits={syncInterval}
          choice={choice}
          onChange={(next) => {
            setChoice(next);
            setNotice(null);
          }}
          disabled={pending}
        />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={pending}>
          {pending ? common("saving") : t("save")}
        </button>
      </div>
      {notice ? (
        <div className="notice" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="error" role="alert">
          {error}
        </div>
      ) : null}
    </form>
  );
}
