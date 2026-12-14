"use client";

import type { ConnectionHistory } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { useRef, useState } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { TextWithTime } from "@/components/data-area/text-with-time";
import { apiErrorMessage, requestHistoryReload } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";
import { useSourcesChanged } from "@/lib/sources-changed";

interface HistoryReloadProps {
  workspaceId: string;
  connectionId: string;
  connectionName: string;
  history: ConnectionHistory;
  /**
   * Why this member cannot reload it now (a role, a setup, a sign-in to
   * repair): the frame's one rule (header-reasons.ts), so the header's
   * menu item and this button never disagree. Null when they can.
   */
  blockedReason: string | null;
}

/**
 * "Reload history" (#617) on the Sync tab (plan Task 14): reads the
 * connector's whole backfill window again, after a confirmation that says
 * what it does and that it takes a while. Disabled, with the reason,
 * while a backfill waits or runs, until the rate limit allows the next
 * one, and where the frame's rule blocks it. The result is a notice; the
 * page then shows the history loading. A double click asks once.
 */
export function HistoryReload({
  workspaceId,
  connectionId,
  connectionName,
  history,
  blockedReason,
}: HistoryReloadProps) {
  const locale = useLocale();
  const t = useT("connections.history");
  const page = useT("sources.connectionPage.sync");
  const common = useT("common");
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const confirmation = useConfirmation();
  const [pending, setPending] = useState(false);
  const [queued, setQueued] = useState(false);
  const busy = useRef(false);

  const zone = useViewerTimeZone();
  const loading = history.backfill !== "idle" || queued;
  const availableAt = history.reloadAvailableAt;
  // The same on the server and in the browser: the absolute time, in
  // the viewer's zone, named.
  const at = availableAt
    ? {
        date: new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeZone: zone,
        }).format(Date.parse(availableAt)),
        time: `${new Intl.DateTimeFormat(locale, {
          timeStyle: "short",
          timeZone: zone,
        }).format(Date.parse(availableAt))} ${zone}`,
      }
    : null;
  const reason =
    blockedReason ??
    (loading
      ? page("historyBusy")
      : at !== null
        ? t("availableAgainOn", at)
        : null);

  async function reload() {
    if (reason !== null || busy.current) return;
    busy.current = true;
    try {
      const confirmed = await confirmation.ask({
        title: t("confirmTitle", { name: connectionName }),
        text: t("confirmBody", { days: history.backfillDays }),
        confirm: t("confirm"),
        cancel: common("cancel"),
      });
      if (!confirmed) return;
      setPending(true);
      await requestHistoryReload(workspaceId, connectionId);
      setQueued(true);
      notify({ kind: "success", title: t("queued") });
      sourcesChanged();
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <Button
        variant="secondary"
        icon="refresh"
        loading={pending}
        disabled={reason !== null}
        {...(reason !== null ? { disabledReason: reason } : {})}
        onClick={() => void reload()}
      >
        {t("reload")}
      </Button>
      {/* The reason in words too, never only in a tooltip. */}
      {availableAt !== null && !loading && blockedReason === null ? (
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          <TextWithTime
            format={(when) => t("availableAgain", { when })}
            value={availableAt}
            locale={locale}
          />
        </p>
      ) : null}
      {confirmation.dialog}
    </div>
  );
}
