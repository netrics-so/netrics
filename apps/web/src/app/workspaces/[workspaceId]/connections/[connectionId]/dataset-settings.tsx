"use client";

import { useRef, useState } from "react";

import type {
  ConnectionDataset,
  ConnectionDatasetImpact,
  DataImpact,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Modal } from "@netrics/ui/components/modal";

import { ImpactList } from "@/components/data/editor/publish-impact";
import {
  apiErrorMessage,
  connectionDatasetImpact,
  getConnectionDatasetsInBrowser,
  removeConnectionDatasetData,
  toggleConnectionDataset,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

/*
 * Which datasets a connection syncs (#964) and removing a turned-off
 * one's stored data (#1023): the logic behind the Datasets tab's
 * switches and row menu (plan Task 14), apart from the table.
 *
 * - Turning one off first asks, with what reads it (the impact
 *   confirmation); turning one on applies at once and reloads its history
 *   after the next sync.
 * - Removing stored data asks too, with the same list, as a destructive
 *   question (the focus starts on Cancel).
 * - The switch shows the new state while the request runs; a refused
 *   change puts it back to the server's choice and says why (useNotify).
 * - One change at a time: a second click while one runs (a double click)
 *   sends nothing.
 * - Only this dataset changes, against the server's choice as it applies
 *   it (#1023): a change in another tab, even one at the same moment, is
 *   kept.
 */

type Action = "off" | "remove";

type Asking = {
  dataset: ConnectionDataset;
  action: Action;
  impact: DataImpact | "loading" | "failed";
  resolve: (confirmed: boolean) => void;
};

/** The impact list reads a dataset impact as a model's (no pinned notes). */
function asDataImpact(
  impact: ConnectionDatasetImpact,
  connectionId: string,
): DataImpact {
  return {
    ...impact,
    target: { kind: "model", id: connectionId },
    measures: [],
    changedMeasureIds: null,
  };
}

export function useDatasetChoice({
  workspaceId,
  connectionId,
  datasets: initial,
}: {
  workspaceId: string;
  connectionId: string;
  datasets: ConnectionDataset[];
}) {
  const t = useT("connections.datasets");
  const locale = useLocale();
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const [datasets, setDatasets] = useState(initial);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const busy = useRef(false);
  // A refreshed page (router.refresh) brings the server's choice (#1023):
  // another tab may have changed it.
  const [shown, setShown] = useState(initial);
  if (shown !== initial && pendingKey === null) {
    setShown(initial);
    setDatasets(initial);
  }
  const [asking, setAsking] = useState<Asking | null>(null);

  /** Asks first, with what reads the dataset; true on confirm. */
  function ask(dataset: ConnectionDataset, action: Action) {
    return new Promise<boolean>((resolve) => {
      setAsking({ dataset, action, impact: "loading", resolve });
      connectionDatasetImpact(workspaceId, connectionId, [dataset.key]).then(
        (impact) =>
          setAsking((current) =>
            current?.resolve === resolve
              ? { ...current, impact: asDataImpact(impact, connectionId) }
              : current,
          ),
        () =>
          setAsking((current) =>
            current?.resolve === resolve
              ? { ...current, impact: "failed" }
              : current,
          ),
      );
    });
  }

  function answer(confirmed: boolean) {
    asking?.resolve(confirmed);
    setAsking(null);
  }

  /** Runs one change at a time; the rest is ignored while it runs. */
  async function exclusive(key: string, run: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPendingKey(key);
    try {
      await run();
    } finally {
      busy.current = false;
      setPendingKey(null);
    }
  }

  function toggle(dataset: ConnectionDataset, enabled: boolean) {
    void exclusive(dataset.key, async () => {
      if (!enabled && !(await ask(dataset, "off"))) return;
      // Shown at once; put back if refused.
      setDatasets((current) =>
        current.map((d) => (d.key === dataset.key ? { ...d, enabled } : d)),
      );
      try {
        const saved = await toggleConnectionDataset(
          workspaceId,
          connectionId,
          dataset.key,
          enabled,
        );
        setDatasets(saved.datasets);
        notify({
          kind: "success",
          title: t(enabled ? "turnedOn" : "turnedOff", { name: dataset.name }),
        });
        sourcesChanged();
      } catch (cause) {
        notify({ kind: "error", title: apiErrorMessage(cause, locale) });
        // The choice the change was refused against, else the one before.
        setDatasets((current) =>
          current.map((d) =>
            d.key === dataset.key ? { ...d, enabled: !enabled } : d,
          ),
        );
        await getConnectionDatasetsInBrowser(workspaceId, connectionId).then(
          (current) => setDatasets(current.datasets),
          () => undefined,
        );
      }
    });
  }

  function removeData(dataset: ConnectionDataset) {
    void exclusive(dataset.key, async () => {
      if (!(await ask(dataset, "remove"))) return;
      try {
        const saved = await removeConnectionDatasetData(
          workspaceId,
          connectionId,
          dataset.key,
        );
        setDatasets(saved.datasets);
        notify({
          kind: "success",
          title: t("removed", { name: dataset.name }),
        });
        sourcesChanged();
      } catch (cause) {
        notify({ kind: "error", title: apiErrorMessage(cause, locale) });
      }
    });
  }

  const dialog = asking ? (
    <DatasetImpactModal
      name={asking.dataset.name}
      action={asking.action}
      impact={asking.impact}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
    />
  ) : null;

  return { datasets, pendingKey, toggle, removeData, dialog };
}

/**
 * Asks before a dataset is turned off, or its stored data removed
 * (#1023), with what reads it. Never blocks: the action stays enabled
 * while the list loads and when it failed. Removing is destructive: the
 * danger tone, and the focus starts on Cancel.
 */
export function DatasetImpactModal({
  name,
  action,
  impact,
  onConfirm,
  onCancel,
}: {
  name: string;
  action: Action;
  impact: DataImpact | "loading" | "failed";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT("connections.datasets");
  const remove = action === "remove";
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t(remove ? "removeTitle" : "confirmTitle", { name })}
      description={t(remove ? "removeText" : "confirmText")}
      tone={remove ? "danger" : "default"}
      icon={remove ? "warning" : undefined}
      initialFocus={remove ? cancel : confirm}
      footer={
        <>
          <Button ref={cancel} variant="secondary" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button
            ref={confirm}
            variant={remove ? "danger" : "primary"}
            onClick={onConfirm}
          >
            {t(remove ? "removeConfirm" : "confirm")}
          </Button>
        </>
      }
    >
      {impact === "loading" ? (
        <p role="status" className="m-0 text-ink-muted">
          {t("impactLoading")}
        </p>
      ) : impact === "failed" ? (
        <Banner
          tone="warning"
          role="alert"
          title={t(remove ? "removeImpactFailed" : "impactFailed")}
        />
      ) : (
        <ImpactList impact={impact} changedWidgetIds={new Set()} />
      )}
    </Modal>
  );
}
