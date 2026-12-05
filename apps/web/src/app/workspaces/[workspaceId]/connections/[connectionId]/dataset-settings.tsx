"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type {
  ConnectionDataset,
  ConnectionDatasetImpact,
  DataImpact,
} from "@netrics/contracts";

import { ImpactList } from "@/components/data/publish-impact-dialog";
import {
  apiErrorMessage,
  connectionDatasetImpact,
  getConnectionDatasetsInBrowser,
  removeConnectionDatasetData,
  updateConnectionDatasets,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

interface DatasetSettingsProps {
  workspaceId: string;
  connectionId: string;
  datasets: ConnectionDataset[];
  canUpdate: boolean;
  /** A custom API connection: its datasets are the definition's streams. */
  streams?: boolean;
}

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

/**
 * Which datasets a connection syncs (#964): a switch per optional dataset
 * (every stream of a custom API). Turning one off first shows what reads
 * it; turning one on again applies at once and reloads its history after
 * the next sync. A dataset turned off with stored data can have that data
 * removed at once (#1023), after a confirmation that shows what reads it.
 */
export function DatasetSettings({
  workspaceId,
  connectionId,
  datasets: initial,
  canUpdate,
  streams = false,
}: DatasetSettingsProps) {
  const t = useT("connections.datasets");
  const locale = useLocale();
  const router = useRouter();
  const [datasets, setDatasets] = useState(initial);
  const [pending, setPending] = useState(false);
  // A refreshed page (router.refresh) brings the server's choice (#1023):
  // another tab may have changed it.
  const [shown, setShown] = useState(initial);
  if (shown !== initial && !pending) {
    setShown(initial);
    setDatasets(initial);
  }
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    dataset: ConnectionDataset;
    impact: DataImpact | "loading" | "failed";
    /** Turning it off, or removing its stored data (#1023). */
    action: "off" | "remove";
  } | null>(null);

  const disabledKeys = (list: ConnectionDataset[]) =>
    list.filter((d) => !d.enabled).map((d) => d.key);

  async function save(dataset: ConnectionDataset, enabled: boolean) {
    setError(null);
    setNotice(null);
    setPending(true);
    // The choice is a whole list: built from what the server has now, so
    // a change made in another tab since this page loaded is kept (#1023).
    let current = datasets;
    try {
      current = (
        await getConnectionDatasetsInBrowser(workspaceId, connectionId)
      ).datasets;
      const next = disabledKeys(current).filter((key) => key !== dataset.key);
      const saved = await updateConnectionDatasets(
        workspaceId,
        connectionId,
        enabled ? next : [...next, dataset.key],
      );
      setDatasets(saved.datasets);
      setNotice(t(enabled ? "turnedOn" : "turnedOff", { name: dataset.name }));
      router.refresh();
    } catch (cause) {
      // Show the server's choice the save was refused against.
      setDatasets(current);
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  async function removeData(dataset: ConnectionDataset) {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const saved = await removeConnectionDatasetData(
        workspaceId,
        connectionId,
        dataset.key,
      );
      setDatasets(saved.datasets);
      setNotice(t("removed", { name: dataset.name }));
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  /** Asks first, with what reads the dataset. */
  function confirm(dataset: ConnectionDataset, action: "off" | "remove") {
    setConfirming({ dataset, impact: "loading", action });
    connectionDatasetImpact(workspaceId, connectionId, [dataset.key]).then(
      (impact) =>
        setConfirming((current) =>
          current?.dataset.key === dataset.key && current.action === action
            ? { ...current, impact: asDataImpact(impact, connectionId) }
            : current,
        ),
      () =>
        setConfirming((current) =>
          current?.dataset.key === dataset.key && current.action === action
            ? { ...current, impact: "failed" }
            : current,
        ),
    );
  }

  function toggle(dataset: ConnectionDataset, enabled: boolean) {
    if (enabled) {
      void save(dataset, true);
      return;
    }
    confirm(dataset, "off");
  }

  const onCount = datasets.filter((d) => d.enabled).length;
  return (
    <div className="stack">
      <p className="muted">{t(streams ? "introStreams" : "intro")}</p>
      <ul className="dataset-switches" aria-label={t("listLabel")}>
        {datasets.map((dataset) => {
          // A custom API keeps one stream on: it would sync nothing.
          const lastOn = streams && dataset.enabled && onCount === 1;
          return (
            <li key={dataset.key} data-testid={`dataset-${dataset.key}`}>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={dataset.enabled}
                  disabled={
                    !canUpdate || !dataset.optional || pending || lastOn
                  }
                  onChange={(event) => toggle(dataset, event.target.checked)}
                />{" "}
                {dataset.name}
              </label>
              <span className="page-meta">
                {" "}
                {!dataset.optional
                  ? t("required")
                  : dataset.enabled
                    ? lastOn
                      ? t("lastStream")
                      : t("synced")
                    : dataset.hasData
                      ? t("offWithData")
                      : t("off")}
              </span>
              {canUpdate && !dataset.enabled && dataset.removable ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="link-button"
                    disabled={pending}
                    onClick={() => confirm(dataset, "remove")}
                  >
                    {t("removeData")}
                  </button>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!canUpdate ? <p className="muted">{t("readOnly")}</p> : null}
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
      {confirming ? (
        <ConfirmDialog
          name={confirming.dataset.name}
          impact={confirming.impact}
          action={confirming.action}
          onConfirm={() => {
            const { dataset, action } = confirming;
            setConfirming(null);
            void (action === "remove"
              ? removeData(dataset)
              : save(dataset, false));
          }}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * Asks before a dataset is turned off, or its stored data removed
 * (#1023), with what reads it. Never blocks: the action stays enabled
 * while the list loads and when it failed.
 */
function ConfirmDialog({
  name,
  impact,
  action,
  onConfirm,
  onCancel,
}: {
  name: string;
  impact: DataImpact | "loading" | "failed";
  action: "off" | "remove";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const remove = action === "remove";
  const t = useT("connections.datasets");
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="studio-dialog publish-impact"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={titleId}>
        {t(remove ? "removeTitle" : "confirmTitle", { name })}
      </h2>
      <p>{t(remove ? "removeText" : "confirmText")}</p>
      {impact === "loading" ? (
        <p role="status" className="muted">
          {t("impactLoading")}
        </p>
      ) : impact === "failed" ? (
        <p role="alert" className="notice">
          {t(remove ? "removeImpactFailed" : "impactFailed")}
        </p>
      ) : (
        <ImpactList impact={impact} changedWidgetIds={new Set()} />
      )}
      <div className="actions">
        <button
          type="button"
          className={remove ? "danger" : "primary"}
          onClick={onConfirm}
        >
          {t(remove ? "removeConfirm" : "confirm")}
        </button>
        <button type="button" onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </dialog>
  );
}
