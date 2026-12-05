import {
  assertManifestCompatible,
  type ConnectorManifest,
} from "@netrics/connector-sdk";
import { describe, expect, it } from "vitest";

import { appStoreConnectManifest } from "./app-store-connect/index.js";
import { appleAdsManifest } from "./apple-ads/index.js";
import { demoManifest } from "./demo/index.js";
import { searchConsoleManifest } from "./google-search-console/index.js";
import { googlePlayManifest } from "./google-play/index.js";
import { hetznerCloudManifest } from "./hetzner-cloud/index.js";
import { httpCheckManifest } from "./http-check/index.js";
import { posthogManifest } from "./posthog/index.js";
import { railwayManifest } from "./railway/index.js";
import { vercelManifest } from "./vercel/index.js";

// #1024: an amount with a currency field declares its unit (currency or
// currency_minor), so arithmetic on it keeps its currency. The stored
// schemas were given unit "currency" by migration 0108, which is what the
// connectors declare now: the same dataset version stays the same schema.

const FIRST_PARTY: ConnectorManifest[] = [
  demoManifest,
  vercelManifest,
  searchConsoleManifest,
  appStoreConnectManifest,
  appleAdsManifest,
  googlePlayManifest,
  railwayManifest,
  posthogManifest,
  hetznerCloudManifest,
  httpCheckManifest,
];

describe.each(FIRST_PARTY.map((manifest) => [manifest.id, manifest] as const))(
  "%s datasets",
  (_id, manifest) => {
    it("declare a unit on every amount with a currency field", () => {
      expect(() => assertManifestCompatible(manifest)).not.toThrow();
      const missing = (manifest.datasets ?? []).flatMap((dataset) =>
        dataset.fields
          .filter((field) => field.currencyField && !field.unit)
          .map((field) => `${dataset.key}.${field.id}`),
      );
      expect(missing).toEqual([]);
    });
  },
);
