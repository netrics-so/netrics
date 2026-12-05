import { describe, expect, it } from "vitest";

import {
  datasetSelection,
  freshnessStreamOff,
  isOptionalDataset,
  readsDataset,
} from "./selection.js";
import { syncRequestSchema } from "./transport.js";
import { SDK_VERSION, assertManifestCompatible } from "./version.js";

function dataset(key: string) {
  return {
    key,
    name: key,
    version: 1,
    keyFields: ["id"],
    grain: `one ${key} row`,
    mode: "snapshot",
    fields: [
      {
        id: "id",
        name: "Id",
        type: "string",
        nullable: false,
        classification: "internal",
      },
    ],
  };
}

function manifest(extra: Record<string, unknown> = {}) {
  return {
    id: "acme-datasets",
    version: "1.0.0",
    sdkVersion: `^${SDK_VERSION}`,
    name: "Acme datasets",
    description: "Fixture manifest for dataset selection.",
    authStrategies: [{ strategy: "none" }],
    configSchema: { type: "object" },
    datasets: [dataset("orders"), dataset("costs"), dataset("events")],
    metrics: [],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: false,
    outboundDomains: ["api.acme.test"],
    ...extra,
  };
}

describe("optionalDatasets (SDK 0.2.28, #964)", () => {
  it("is optional: a manifest without it has every dataset required", () => {
    const parsed = assertManifestCompatible(manifest());
    expect(parsed.optionalDatasets).toBeUndefined();
    expect(isOptionalDataset(parsed, "costs")).toBe(false);
  });

  it("accepts declared dataset keys and refuses unknown or repeated ones", () => {
    expect(
      assertManifestCompatible(manifest({ optionalDatasets: ["costs"] }))
        .optionalDatasets,
    ).toEqual(["costs"]);
    expect(() =>
      assertManifestCompatible(manifest({ optionalDatasets: ["missing"] })),
    ).toThrow(/not a declared dataset/);
    expect(() =>
      assertManifestCompatible(
        manifest({ optionalDatasets: ["costs", "costs"] }),
      ),
    ).toThrow(/unique/);
  });
});

describe("SyncRequest.datasets (SDK 0.2.28, #964)", () => {
  const window = {
    mode: "incremental",
    from: "2026-12-01T00:00:00.000Z",
    to: "2026-12-02T00:00:00.000Z",
  } as const;

  it("is optional, and a request without it reads every dataset", () => {
    const request = syncRequestSchema.parse(window);
    expect(request.datasets).toBeUndefined();
    expect(readsDataset(request, "costs")).toBe(true);
  });

  it("names the datasets a run reads", () => {
    const request = syncRequestSchema.parse({
      ...window,
      datasets: ["orders", "events"],
    });
    expect(readsDataset(request, "orders")).toBe(true);
    expect(readsDataset(request, "costs")).toBe(false);
  });
});

describe("datasetSelection", () => {
  const parsed = assertManifestCompatible(
    manifest({ optionalDatasets: ["costs", "events"] }),
  );

  it("names nothing when nothing optional is turned off", () => {
    expect(datasetSelection(parsed, [])).toEqual({
      off: [],
      reads: undefined,
    });
    // A required or unknown key in a stored choice turns nothing off.
    expect(datasetSelection(parsed, ["orders", "gone"])).toEqual({
      off: [],
      reads: undefined,
    });
  });

  it("reads the declared datasets that are not turned off, in manifest order", () => {
    expect(datasetSelection(parsed, ["events", "costs"])).toEqual({
      off: ["costs", "events"],
      reads: ["orders"],
    });
  });
});

describe("freshnessStreamOff", () => {
  it("is off only when every dataset is off and it names no metric", () => {
    const off = new Set(["costs"]);
    expect(freshnessStreamOff({ datasets: ["costs"] }, off)).toBe(true);
    expect(freshnessStreamOff({ datasets: ["costs", "orders"] }, off)).toBe(
      false,
    );
    expect(
      freshnessStreamOff({ datasets: ["costs"], metrics: ["m"] }, off),
    ).toBe(false);
    expect(freshnessStreamOff({ metrics: ["m"] }, off)).toBe(false);
    expect(freshnessStreamOff({ datasets: ["costs"] }, ["costs"])).toBe(true);
  });
});
