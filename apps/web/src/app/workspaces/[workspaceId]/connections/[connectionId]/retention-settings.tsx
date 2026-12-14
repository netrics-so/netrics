"use client";

import { useRef, useState, type FormEvent, type RefObject } from "react";

import type {
  ConnectionDatasetRetention,
  ConnectionRetention,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { apiErrorMessage, updateConnectionRetention } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";
import { useSourcesChanged } from "@/lib/sources-changed";

import {
  RetentionFields,
  shortensRetention,
  type RetentionValues,
} from "../retention-fields";

/*
 * A connection's dataset retention (#492) on the Datasets tab (plan Task
 * 14): each dataset row shows how long its data is kept, and its row
 * menu opens this flyout for that one dataset. Saving sends the whole
 * choice with this dataset changed (the API replaces the connection's
 * choice) and applies at once; a shorter period first says that older
 * data goes. Under the table, who chose the retention and when.
 */

/** Dataset key → days, as the connection asks for them. */
export function retentionValues(
  retention: ConnectionRetention,
): RetentionValues {
  return Object.fromEntries(retention.datasets.map((d) => [d.key, d.days]));
}

/** Who chose the retention and when, or that the presets apply. */
export function useRetentionRecorded() {
  const t = useT("connections.retention");
  const locale = useLocale();
  // The day it was chosen, in the viewer's zone (#749).
  const timeZone = useViewerTimeZone();
  return (retention: ConnectionRetention): string => {
    const date = retention.chosenAt
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeZone,
        }).format(new Date(retention.chosenAt))
      : null;
    if (retention.basis === "preset" || date === null) return t("preset");
    if (retention.basis === "migrated") return t("migrated", { date });
    return retention.chosenBy
      ? t("chosenBy", { name: retention.chosenBy.name, date })
      : t("chosenOn", { date });
  };
}

/**
 * The lines under the datasets table: who chose the retention and when,
 * and the workspace's maximum when it sets one.
 */
export function RetentionNote({
  retention,
}: {
  retention: ConnectionRetention;
}) {
  const t = useT("connections.retention");
  const recorded = useRetentionRecorded();
  return (
    <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
      {recorded(retention)}
      {retention.workspaceMaxDays !== null ? (
        <> {t("workspaceMax", { days: retention.workspaceMaxDays })}</>
      ) : null}
    </p>
  );
}

/**
 * The retention of one dataset, in a flyout: keep its data for a number
 * of days or until deleted, with the connector's default and the
 * workspace's maximum. A failed save keeps the input and says why; a
 * double click saves once.
 */
export function RetentionFlyout({
  workspaceId,
  connectionId,
  retention,
  dataset,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  workspaceId: string;
  connectionId: string;
  retention: ConnectionRetention;
  /** The dataset whose retention changes. */
  dataset: ConnectionDatasetRetention;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const t = useT("connections.retention");
  const page = useT("sources.connectionPage.datasets");
  const common = useT("common");
  const locale = useLocale();
  const notify = useNotify();
  const sourcesChanged = useSourcesChanged();
  const saved = retentionValues(retention);
  const [values, setValues] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const dirty = values[dataset.key] !== saved[dataset.key];
  const shortens = shortensRetention(
    { [dataset.key]: saved[dataset.key] ?? null },
    { [dataset.key]: values[dataset.key] ?? null },
  );
  const formId = `retention-${dataset.key}-form`;

  const close = () => {
    setValues(saved);
    setError(null);
    onOpenChange(false);
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setPending(true);
    try {
      await updateConnectionRetention(workspaceId, connectionId, {
        datasets: { ...saved, [dataset.key]: values[dataset.key] ?? null },
      });
      notify({ kind: "success", title: t("saved") });
      onOpenChange(false);
      sourcesChanged();
    } catch (cause) {
      // The input stays; the reason shows in the flyout.
      setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <GuardedFlyout
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={page("retentionTitle", { name: dataset.name })}
      description={page("retentionDescription")}
      closeLabel={page("close")}
      dirty={dirty}
      onDiscardRequest={close}
      {...(returnFocusTo ? { returnFocusTo } : {})}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            {common("cancel")}
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {t("save")}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex min-w-0 flex-col gap-5"
        onSubmit={onSubmit}
      >
        <RetentionFields
          idPrefix="retention"
          datasets={[dataset]}
          values={values}
          workspaceMaxDays={retention.workspaceMaxDays}
          disabled={pending}
          onChange={(next) => {
            setValues(next);
            setError(null);
          }}
        />
        {shortens ? (
          <Banner tone="warning" title={t("shortenWarning")} role="note" />
        ) : null}
        {error ? (
          <Banner tone="error" title={page("retentionSaveFailed")} role="alert">
            {error}
          </Banner>
        ) : null}
      </form>
    </GuardedFlyout>
  );
}
