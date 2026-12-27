import { describe, expect, it } from "vitest";
import { z } from "zod";

import * as subpath from "@netrics/connector-sdk/custom-api";

import * as contracts from "./index.js";

describe("custom API contracts", () => {
  it("imports from @netrics/contracts", () => {
    for (const name of [
      "CUSTOM_API_SCHEMA_VERSION",
      "CUSTOM_API_LIMITS",
      "CUSTOM_API_ISSUE_CODES",
      "CustomApiDefinitionError",
      "customApiDefinitionSchema",
      "customApiIssues",
      "upgradeCustomApiDefinition",
      "customApiEnvironmentSchema",
      "customApiVariableSchema",
      "customApiAuthSchema",
      "customApiFieldSchema",
      "customApiPaginationSchema",
      "customApiWindowSchema",
      "customApiStreamSchema",
    ] as const) {
      expect(contracts[name], name).toBeDefined();
      expect(contracts[name], name).toBe(subpath[name]);
    }
  });
});

describe("a definition's connections (#1161)", () => {
  const connection = {
    id: "5b3c2a1e-0f4d-4c2b-9a8e-7d6c5b4a3f21",
    name: "Shop",
    connectorId: "custom-api",
    connectorName: "Shop API",
    connectorVersion: "1",
    projectId: null,
    hasCredentials: true,
    oauth: null,
    setupPending: false,
    customApi: null,
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
    state: {
      health: "ok",
      authState: "ok",
      authReason: null,
      lastSuccessAt: "2026-12-01T08:00:00.000Z",
      nextDueAt: null,
      consecutiveFailures: 0,
      pollIntervalSeconds: 3600,
      rateLimitedUntil: null,
    },
  };
  const pinned = { environmentId: "production", version: 1 };
  it("lists each in the connection list's shape with its state", () => {
    const parsed = contracts.customApiDefinitionConnectionsResponseSchema.parse(
      {
        connections: [{ ...connection, ...pinned, updateAvailable: false }],
      },
    );
    expect(
      contracts.connectionSchema.parse(parsed.connections[0]),
    ).toMatchObject({ id: connection.id, state: { health: "ok" } });
  });
  it("still reads for the previous web app (its five fields)", () => {
    // The schema the previous web app parses this answer with.
    const previous = z.object({
      connections: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          environmentId: z.string(),
          version: z.number().int().positive(),
          updateAvailable: z.boolean(),
        }),
      ),
    });
    expect(
      previous.parse({
        connections: [{ ...connection, ...pinned, updateAvailable: true }],
      }),
    ).toEqual({
      connections: [
        { id: connection.id, name: "Shop", ...pinned, updateAvailable: true },
      ],
    });
  });
});
