import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  bootstrapRequestSchema,
  confirmEmailRequestSchema,
  confirmEmailResponseSchema,
  connectionHealthSchema,
  connectionStateViewSchema,
  dashboardTileInputSchema,
  deviceTileStatusSchema,
  metricPeriodSchema,
  metricQueryRequestSchema,
  preparationPreviewResponseSchema,
  storeTemplateInstallListSchema,
  healthLiveResponseSchema,
  healthReadyResponseSchema,
  meResponseSchema,
  setupStatusResponseSchema,
  termsAcceptedValue,
  termsSchema,
  workspaceRoleSchema,
} from "./index.js";

describe("workspaceRoleSchema", () => {
  it("accepts the four membership roles", () => {
    for (const role of ["owner", "admin", "editor", "viewer"]) {
      expect(workspaceRoleSchema.parse(role)).toBe(role);
    }
  });

  it("rejects unknown roles", () => {
    expect(workspaceRoleSchema.safeParse("superadmin").success).toBe(false);
  });
});

describe("health contracts", () => {
  it("accepts a valid liveness payload", () => {
    const parsed = healthLiveResponseSchema.parse({
      status: "ok",
      role: "api",
      uptimeSeconds: 1.5,
      version: "0.1.0",
      commit: "abc1234",
    });
    expect(parsed.status).toBe("ok");
    expect(parsed.version).toBe("0.1.0");
  });

  it("accepts a valid readiness payload", () => {
    const parsed = healthReadyResponseSchema.parse({
      status: "ready",
      role: "api",
      database: "up",
      checkedAt: new Date().toISOString(),
      version: "0.1.0",
      commit: "abc1234",
    });
    expect(parsed.database).toBe("up");
    expect(parsed.commit).toBe("abc1234");
  });

  it("rejects a payload without version and commit", () => {
    expect(
      healthLiveResponseSchema.safeParse({
        status: "ok",
        role: "api",
        uptimeSeconds: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects an empty version string", () => {
    expect(
      healthLiveResponseSchema.safeParse({
        status: "ok",
        role: "api",
        uptimeSeconds: 1,
        version: "",
        commit: "abc1234",
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown role", () => {
    expect(
      healthLiveResponseSchema.safeParse({
        status: "ok",
        role: "wizard",
        uptimeSeconds: 1,
        version: "0.1.0",
        commit: "abc1234",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid database status", () => {
    expect(
      healthReadyResponseSchema.safeParse({
        status: "ready",
        role: "api",
        database: "sideways",
        checkedAt: new Date().toISOString(),
        version: "0.1.0",
        commit: "abc1234",
      }).success,
    ).toBe(false);
  });
});

describe("session contracts", () => {
  it("accepts a valid bootstrap request", () => {
    expect(
      bootstrapRequestSchema.parse({ workspaceName: "  Acme  " }).workspaceName,
    ).toBe("Acme");
  });

  it("rejects an empty workspace name", () => {
    expect(
      bootstrapRequestSchema.safeParse({ workspaceName: "   " }).success,
    ).toBe(false);
  });

  it("accepts a valid /v1/me payload", () => {
    const parsed = meResponseSchema.parse({
      user: {
        id: "3f6b0746-3d1c-4f6b-9f6d-2f1c0a2b1e02",
        email: "owner@example.com",
        displayName: "Owner",
      },
      memberships: [
        {
          workspaceId: "8a7a4f60-1f6c-4a3b-9d2e-0f0e9c8b7a6f",
          workspaceName: "Acme",
          role: "owner",
        },
      ],
    });
    expect(parsed.memberships).toHaveLength(1);
    // An API from before #250 sends no language: read as unset.
    expect(parsed.user.locale).toBeNull();
  });

  it("rejects a membership with an unknown role", () => {
    expect(
      meResponseSchema.safeParse({
        user: {
          id: "3f6b0746-3d1c-4f6b-9f6d-2f1c0a2b1e02",
          email: "owner@example.com",
          displayName: "Owner",
        },
        memberships: [
          {
            workspaceId: "8a7a4f60-1f6c-4a3b-9d2e-0f0e9c8b7a6f",
            workspaceName: "Acme",
            role: "superadmin",
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("metric periods (#212)", () => {
  it("accepts the longer periods for queries and tiles", () => {
    for (const period of [
      "last_90_days",
      "last_12_months",
      // Periods to date (#331, ADR 0019 §3).
      "this_week",
      "this_quarter",
      "this_year",
    ]) {
      expect(metricPeriodSchema.parse(period)).toBe(period);
      const query = {
        connectionId: "00000000-0000-4000-8000-000000000000",
        metricKey: "demo.signups",
        period,
      };
      expect(metricQueryRequestSchema.parse(query).period).toBe(period);
      expect(dashboardTileInputSchema.parse(query).period).toBe(period);
    }
  });

  it("rejects periods the server does not know", () => {
    expect(metricPeriodSchema.safeParse("last_year").success).toBe(false);
  });
});

describe("deviceTileStatusSchema", () => {
  it("knows backfilling besides the first statuses (#311)", () => {
    expect(deviceTileStatusSchema.options).toEqual([
      "ok",
      "stale",
      "auth_failed",
      "outage",
      "no_data",
      "backfilling",
    ]);
  });
});

describe("a connection's state view (#1193, ADR 0013)", () => {
  it("keeps exactly the health values a web app of the previous release reads", () => {
    // A new value would fail that web app's strict parse while the API
    // deploys first: a single failed sync is the optional failedSyncs.
    expect(connectionHealthSchema.options).toEqual([
      "ok",
      "auth_failed",
      "needs_reauthorization",
      "outage",
      "pending",
    ]);
  });

  const view = {
    health: "outage",
    authState: "outage",
    authReason: null,
    lastSuccessAt: null,
    nextDueAt: null,
    consecutiveFailures: 3,
    pollIntervalSeconds: 300,
  };

  it("carries failed syncs in a row, and reads a view without them", () => {
    expect(
      connectionStateViewSchema.parse({ ...view, failedSyncs: 1 }).failedSyncs,
    ).toBe(1);
    expect(connectionStateViewSchema.parse(view).failedSyncs).toBeUndefined();
    expect(() =>
      connectionStateViewSchema.parse({ ...view, failedSyncs: -1 }),
    ).toThrow();
  });
});

// Address confirmation (milestone 18): a web app of either release parses
// the answers of an API of either release.
describe("address confirmation contracts", () => {
  it('a setup status without emailConfirmation parses as "off"', () => {
    expect(
      setupStatusResponseSchema.parse({ setupRequired: false, signup: "open" }),
    ).toEqual({
      setupRequired: false,
      signup: "open",
      emailConfirmation: "off",
      terms: null,
    });
  });

  it("a me answer without emailConfirmed parses as true", () => {
    const parsed = meResponseSchema.parse({
      user: {
        id: "3f6b0746-3d1c-4f6b-9f6d-2f1c0a2b1e02",
        email: "owner@example.com",
        displayName: "Owner",
      },
      memberships: [],
    });
    expect(parsed.user.emailConfirmed).toBe(true);
  });

  it("a confirm request needs a token of at most 4096 characters", () => {
    expect(confirmEmailRequestSchema.safeParse({}).success).toBe(false);
    expect(confirmEmailRequestSchema.safeParse({ token: "" }).success).toBe(
      false,
    );
    expect(
      confirmEmailRequestSchema.safeParse({ token: "x".repeat(4097) }).success,
    ).toBe(false);
    expect(confirmEmailRequestSchema.parse({ token: "a.b.c" }).token).toBe(
      "a.b.c",
    );
  });

  it("a confirm answer names the address and one of three sessions", () => {
    expect(
      confirmEmailResponseSchema.safeParse({
        confirmedEmail: "a@example.org",
        session: "same",
      }).success,
    ).toBe(true);
    expect(
      confirmEmailResponseSchema.safeParse({
        confirmedEmail: "a@example.org",
        session: "mine",
      }).success,
    ).toBe(false);
  });
});

// Terms acceptance (milestone 18): an old API's setup status has no terms,
// and the header's value is one format shared by the page and the server.
describe("terms acceptance contracts", () => {
  it("a setup status without terms parses as null", () => {
    expect(
      setupStatusResponseSchema.parse({
        setupRequired: false,
        signup: "open",
        emailConfirmation: "required",
      }).terms,
    ).toBeNull();
    const terms = {
      termsUrl: "https://example.org/terms",
      privacyUrl: "https://example.org/privacy",
    };
    expect(
      setupStatusResponseSchema.parse({
        setupRequired: false,
        signup: "open",
        terms,
      }).terms,
    ).toEqual(terms);
    expect(() =>
      setupStatusResponseSchema.parse({
        setupRequired: false,
        signup: "open",
        terms: { termsUrl: "not an address", privacyUrl: terms.privacyUrl },
      }),
    ).toThrow();
  });

  it("termsAcceptedValue joins with one space", () => {
    expect(
      termsAcceptedValue(
        termsSchema.parse({
          termsUrl: "https://example.org/terms/v2",
          privacyUrl: "https://example.org/privacy/v3",
        }),
      ),
    ).toBe("https://example.org/terms/v2 https://example.org/privacy/v3");
  });
});

describe("store-template installs with an unreadable update (#1306)", () => {
  const install = {
    requestId: "5b3c2a1e-0f4d-4c2b-9a8e-7d6c5b4a3f21",
    name: "App portfolio",
    templateVersion: 1,
    latestVersion: 1,
    updateAvailable: false,
    newerVersion: false,
    summary: null,
    error: null,
    dashboardIds: [],
    modelIds: [],
    preparationIds: [],
    openUpdate: null,
    lastUpdate: null,
  };
  it("marks the install, and reads an install without the mark", () => {
    const { installs } = storeTemplateInstallListSchema.parse({
      installs: [{ ...install, unreadable: true }, install],
    });
    expect(installs[0]!.unreadable).toBe(true);
    expect(installs[1]).not.toHaveProperty("unreadable");
    expect(
      storeTemplateInstallListSchema.safeParse({
        installs: [{ ...install, unreadable: false }],
      }).success,
    ).toBe(false);
  });
});

describe("the preparation preview's per-step rejected rows (#1182)", () => {
  const output = {
    fields: [],
    rows: [{ amount: null }],
    truncated: false,
    rowCount: 1,
    offset: 0,
  };
  it("the preview without the per-step fields still parses", () => {
    // As a server before #1182 answers it.
    const preview = preparationPreviewResponseSchema.parse({
      outputs: { cast: output },
      warnings: [],
      rejectedRows: 1,
    });
    expect(preview.outputs.cast).not.toHaveProperty("rejectedRows");
    expect(preview.outputs.cast).not.toHaveProperty("rejectedExamples");
  });
  it("a cast step that rejected rows reports its count and up to 5 examples", () => {
    const step = {
      ...output,
      rejectedRows: 7,
      rejectedExamples: ["n/a", "twelve", "-", "?", "1,2,3"],
    };
    const preview = preparationPreviewResponseSchema.parse({
      outputs: { cast: step },
      warnings: [],
      rejectedRows: 7,
    });
    expect(preview.outputs.cast).toMatchObject({
      rejectedRows: 7,
      rejectedExamples: ["n/a", "twelve", "-", "?", "1,2,3"],
    });
    for (const wrong of [
      { rejectedExamples: [...step.rejectedExamples, "sixth"] },
      { rejectedExamples: ["x".repeat(121)] },
      { rejectedRows: -1 },
    ])
      expect(
        preparationPreviewResponseSchema.safeParse({
          outputs: { cast: { ...step, ...wrong } },
          warnings: [],
          rejectedRows: 7,
        }).success,
      ).toBe(false);
  });
  it("a client built before #1182 reads a preview with them, ignoring them", () => {
    // The schema an earlier web app parses with: the same entry without
    // the per-step fields. Not strict, so it passes them over.
    const entry = preparationPreviewResponseSchema.shape.outputs.valueType;
    const earlier = preparationPreviewResponseSchema.extend({
      outputs: z.record(
        z.string(),
        entry.omit({ rejectedRows: true, rejectedExamples: true }),
      ),
    });
    const preview = earlier.parse({
      outputs: {
        cast: { ...output, rejectedRows: 1, rejectedExamples: ["n/a"] },
      },
      warnings: [],
      rejectedRows: 1,
    });
    expect(preview.outputs.cast).toEqual(output);
  });
});
