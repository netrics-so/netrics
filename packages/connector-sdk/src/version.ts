import { connectorManifestSchema, type ConnectorManifest } from "./manifest.js";
import { satisfiesRange } from "./semver.js";

// 0.2.1: the additive "oauth2" auth strategy (ADR 0012).
// 0.2.2: the additive "signed-key" auth strategy and
// ConnectorResponse.bytes() for binary bodies (ADR 0014).
// 0.2.3: the "currency_minor" unit, whose metrics declare a "currency"
// dimension (ADR 0014).
// 0.2.4: the optional manifest field resourceNoun (#208).
// 0.2.5: the optional Connector.resourceIcons capability (#226).
// 0.2.6: the optional manifest field translations (ADR 0016, #257).
// 0.2.7: the optional manifest fields category and brandColor (#306).
// 0.2.8: optional SyncResult.reviews and reviewWindows (ADR 0019 §11).
// All are additive: ^0.2.0 connectors keep loading.
// 0.2.9: optional typed source datasets and durable dataset pages (ADR 0022).
// 0.2.10: optional durable dataset staging and page provenance (ADR 0023).
// 0.2.11: optional incremental staging, datasetStaging.begin (ADR 0024).
// 0.2.12: optional SyncResult.receivedDatasets (#666).
// 0.2.13: optional manifest freshnessStreams and done-SyncResult freshness
// (ADR 0025, #702).
// 0.2.14: optional runtime.log, a structured connector logger (#638).
// 0.2.15: optional done-SyncResult nextFrom, the next incremental window
// start; the host no longer reads a window from the cursor (#758).
// 0.2.16: RateLimitedError, a provider limit with a known reset: the host
// defers the connection's jobs to it instead of retrying (#781).
// 0.2.17: optional dataset field role "image" (dataset contract v1, ADR 0026).
// 0.2.18: optional reason codes next to messages: CheckResult.code and
// ConnectorError (#795). Connectors that set none keep working.
// 0.2.19: the optional manifest field discoversBeforeFirstSync: discovery
// is cheap and safe before the first sync, so the host may name the
// resources before a first run's pages (#782).
// 0.2.20: the optional manifest field configuredHosts: config keys whose
// value is a host the connection may reach, such as a self-hosted
// provider (#873).
// 0.2.21: runtime.fetch takes HEAD and per-request timeoutMs,
// maxResponseBytes and discardBody; egress refusals carry a reason;
// configuredHosts may name a URL in each item of an array (`key[].url`),
// followed on redirects to the same host only; credential-less connectors
// may change their configured hosts (#874).
// 0.2.22: optional SyncRequest.previousCursor: a fresh backfill's first
// page carries the stored cursor it does not resume from (#893).
// 0.2.23: optional done-SyncResult skipped, a run that requested nothing
// on purpose: the host keeps the connection's next due time; egress errors
// raised while reading a body carry the response's status (#898).
// 0.2.24: the optional manifest field configOptions and the optional
// Connector.configOptions capability: a config field chosen in a picker
// from choices listed per resource (#891).
// 0.2.25: optional Resource.domains, the web domains a discovered resource
// answers on or names as its own (#987).
// 0.2.26: the optional manifest field logo, a static SVG the host shows in
// place of the initials tile (#965).
// 0.2.27: the optional dataset field member format, how widgets show a
// numeric field (presentation only, ADR 0032 §8, #959).
// 0.2.28: the optional manifest field optionalDatasets, the optional
// SyncRequest.datasets and ConnectorRuntime.datasets: a connection may
// turn off optional datasets; a run then reads only the datasets the
// request names, and check and discover see them on the runtime (#964).
export const SDK_VERSION = "0.2.28";

/**
 * Validates a manifest against the contract schema and verifies that its
 * declared sdkVersion range accepts the SDK version of this runtime.
 */
export function assertManifestCompatible(manifest: unknown): ConnectorManifest {
  const parsed = connectorManifestSchema.parse(manifest);
  if (!satisfiesRange(SDK_VERSION, parsed.sdkVersion)) {
    throw new Error(
      `Connector "${parsed.id}@${parsed.version}" requires SDK version "${parsed.sdkVersion}", ` +
        `which does not accept the runtime SDK version ${SDK_VERSION}`,
    );
  }
  return parsed;
}
