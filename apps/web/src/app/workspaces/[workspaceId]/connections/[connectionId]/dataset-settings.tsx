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
 * the next sync.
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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    dataset: ConnectionDataset;
    impact: DataImpact | "loading" | "failed";
  } | null>(null);

  const disabledKeys = (list: ConnectionDataset[]) =>
    list.filter((d) => !d.enabled).map((d) => d.key);

  async function save(dataset: ConnectionDataset, enabled: boolean) {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const next = disabledKeys(datasets).filter((key) => key !== dataset.key);
      const saved = await updateConnectionDatasets(
        workspaceId,
        connectionId,
        enabled ? next : [...next, dataset.key],
      );
      setDatasets(saved.datasets);
      setNotice(t(enabled ? "turnedOn" : "turnedOff", { name: dataset.name }));
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  function toggle(dataset: ConnectionDataset, enabled: boolean) {
    if (enabled) {
      void save(dataset, true);
      return;
    }
    setConfirming({ dataset, impact: "loading" });
    connectionDatasetImpact(workspaceId, connectionId, [dataset.key]).then(
      (impact) =>
        setConfirming((current) =>
          current?.dataset.key === dataset.key
            ? { dataset, impact: asDataImpact(impact, connectionId) }
            : current,
        ),
      () =>
        setConfirming((current) =>
          current?.dataset.key === dataset.key
            ? { dataset, impact: "failed" }
            : current,
        ),
    );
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
        <TurnOffDialog
          name={confirming.dataset.name}
          impact={confirming.impact}
          onConfirm={() => {
            const { dataset } = confirming;
            setConfirming(null);
            void save(dataset, false);
          }}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * Asks before a dataset is turned off, with what reads it. Never blocks:
 * Turn off stays enabled while the list loads and when it failed.
 */
function TurnOffDialog({
  name,
  impact,
  onConfirm,
  onCancel,
}: {
  name: string;
  impact: DataImpact | "loading" | "failed";
  onConfirm: () => void;
  onCancel: () => void;
}) {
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
      <h2 id={titleId}>{t("confirmTitle", { name })}</h2>
      <p>{t("confirmText")}</p>
      {impact === "loading" ? (
        <p role="status" className="muted">
          {t("impactLoading")}
        </p>
      ) : impact === "failed" ? (
        <p role="alert" className="notice">
          {t("impactFailed")}
        </p>
      ) : (
        <ImpactList impact={impact} changedWidgetIds={new Set()} />
      )}
      <div className="actions">
        <button type="button" className="primary" onClick={onConfirm}>
          {t("confirm")}
        </button>
        <button type="button" onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </dialog>
  );
}
