import type { FreshnessStream } from "./freshness.js";
import type { ConnectorManifest } from "./manifest.js";

// Datasets a connection turned off (SDK 0.2.28, #964): a manifest names
// the datasets that may be turned off (`optionalDatasets`), the host stores
// a connection's choice and names the datasets a run reads in
// `SyncRequest.datasets`.

/**
 * Whether this run reads the dataset `key`: every dataset when the
 * request names none (hosts before 0.2.28, or nothing turned off). Takes
 * a SyncRequest or, in check and discover, the ConnectorRuntime.
 */
export function readsDataset(
  request: { readonly datasets?: readonly string[] | undefined },
  key: string,
): boolean {
  return request.datasets === undefined || request.datasets.includes(key);
}

/** Whether a connection may turn the dataset `key` off. */
export function isOptionalDataset(
  manifest: Pick<ConnectorManifest, "optionalDatasets">,
  key: string,
): boolean {
  return (manifest.optionalDatasets ?? []).includes(key);
}

/**
 * What a connection's stored choice turns off, against the manifest it
 * runs now: only declared, optional datasets count (a connector update
 * that makes a dataset required, or drops it, turns it back on). `reads`
 * is the request's `datasets`: undefined when nothing is turned off.
 */
export function datasetSelection(
  manifest: Pick<ConnectorManifest, "datasets" | "optionalDatasets">,
  turnedOff: Iterable<string>,
): { off: string[]; reads: string[] | undefined } {
  const chosen = new Set(turnedOff);
  const declared = (manifest.datasets ?? []).map((dataset) => dataset.key);
  const off = declared.filter(
    (key) => chosen.has(key) && isOptionalDataset(manifest, key),
  );
  return {
    off,
    reads: off.length
      ? declared.filter((key) => !off.includes(key))
      : undefined,
  };
}

/**
 * A freshness stream nothing of which is synced: it names datasets, all
 * of them are turned off, and it names no metric. Its stored rows say
 * nothing about what the connection syncs now.
 */
export function freshnessStreamOff(
  stream: Pick<FreshnessStream, "datasets" | "metrics">,
  off: ReadonlySet<string> | readonly string[],
): boolean {
  const turnedOff = off instanceof Set ? off : new Set(off as string[]);
  return (
    (stream.datasets?.length ?? 0) > 0 &&
    !(stream.metrics?.length ?? 0) &&
    stream.datasets!.every((key) => turnedOff.has(key))
  );
}
