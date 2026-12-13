// Custom API definitions for the tests of the list, a definition's page
// and connect (plan Task 20). Sample data, no real names.

import type {
  CustomApiDefinition,
  CustomApiDefinitionResponse,
  CustomApiDefinitionSummary,
} from "@netrics/contracts";

export const SHOP_ID = "33333333-3333-4333-8333-333333333333";

/** A saved definition: two environments, a plain and a secret value, bearer login. */
export function definitionFixture(
  patch: Partial<CustomApiDefinition> = {},
  summary: Partial<CustomApiDefinitionSummary> = {},
): CustomApiDefinitionResponse["definition"] {
  return {
    id: SHOP_ID,
    name: "Shop API",
    projectId: null,
    status: "ready",
    currentVersion: 2,
    archivedAt: null,
    connectionCount: 1,
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    datasetVersions: { stats: 1 },
    ...summary,
    document: {
      schemaVersion: 3,
      name: "Shop API",
      environments: [
        {
          id: "production",
          name: "Production",
          baseUrl: "https://api.example.test",
        },
        {
          id: "staging",
          name: "Staging",
          baseUrl: "https://staging.example.test",
        },
      ],
      variables: [
        { id: "account_id", label: "Account ID", secret: false },
        { id: "signing_key", label: "Signing key", secret: true },
      ],
      auth: { type: "bearer", headerName: "Authorization", prefix: "Bearer" },
      defaults: { refreshMinutes: 60, timeZone: "UTC" },
      streams: [
        {
          key: "stats",
          name: "Stats",
          request: {
            path: "/accounts/{{account_id}}/stats",
            query: {},
            headers: {},
          },
          pagination: { type: "none" },
          records: "data",
          fields: [
            {
              id: "day",
              name: "Day",
              path: "date",
              type: "date",
              nullable: false,
              classification: "internal",
            },
          ],
          keyFields: ["day"],
          mode: "upsert",
          window: { type: "none" },
          retentionDays: null,
        },
      ],
      ...patch,
    },
  };
}

/** A list entry. */
export function summaryFixture(
  patch: Partial<CustomApiDefinitionSummary> = {},
): CustomApiDefinitionSummary {
  return {
    id: SHOP_ID,
    name: "Shop API",
    projectId: null,
    status: "ready",
    currentVersion: 3,
    archivedAt: null,
    connectionCount: 2,
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-21T09:00:00.000Z",
    ...patch,
  };
}
