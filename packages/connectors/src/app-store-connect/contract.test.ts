import type { ConnectionContext } from "@netrics/connector-sdk";
import {
  assertManifestCompatible,
  checkResultSchema,
  connectorManifestSchema,
  resourceSchema,
} from "@netrics/connector-sdk";
import { describe, expect, it } from "vitest";

import {
  AGREEMENTS_MESSAGE,
  APPS_PAGE_SIZE,
  AppStoreConnectApiError,
  AppStoreConnectRateBudgetError,
  KEY_MISMATCH_MESSAGE,
  ROLE_MESSAGE,
  VENDOR_NUMBER_FORMAT_MESSAGE,
  appStoreConnectManifest,
  createAppStoreConnectClient,
  createAppStoreConnectConnector,
  latestReportDate,
  parseRateLimit,
  probeSalesReport,
  vendorNumberMessage,
  WEBSITE_LOOKUP_BUDGET_MS,
} from "./index.js";
import { budgetedFetch } from "./icons.js";
import {
  createFakeAppStoreConnect,
  fixture,
  type FakeAppStoreConnectOptions,
  type FakeTeam,
} from "./test-helpers.js";

// Synthetic tokens: the host signs real ES256 JWTs (apps/server tests); the
// connector only forwards whatever bearer token it is handed.
const TOKEN = "eyJhbGciOiJFUzI1NiJ9.team-a-token.c2lnbmF0dXJl";
const OTHER_TOKEN = "eyJhbGciOiJFUzI1NiJ9.team-b-token.c2lnbmF0dXJl";
const VENDOR = "85012345";
// 2026-10-01 18:00 UTC is 11:00 PDT: Sept 29 is the latest published day.
const NOW = Date.parse("2026-10-01T18:00:00.000Z");
const LATEST_DAY = "2026-09-29";

const TEAM_A: FakeTeam = {
  tokens: [TOKEN],
  appPages: [fixture("apps-page-1"), fixture("apps-page-2")],
  vendorNumbers: [VENDOR],
  salesDays: [LATEST_DAY],
};

function connector() {
  return createAppStoreConnectConnector({
    ratings: false,
    rawSales: false,
    now: () => NOW,
  });
}

function context(
  config: Record<string, unknown> = { vendorNumber: VENDOR },
  credentials: Record<string, unknown> = { accessToken: TOKEN },
): ConnectionContext {
  return { connectionId: "asc-test", config, credentials };
}

function fake(options: Partial<FakeAppStoreConnectOptions> = {}) {
  return createFakeAppStoreConnect({ teams: [TEAM_A], ...options });
}

/** Everything a call returned or threw, for leak checks. */
async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    return `${(error as Error).name}: ${(error as Error).message}`;
  }
}

describe("manifest", () => {
  const manifest = appStoreConnectManifest;

  it("is schema-valid and accepted by this SDK", () => {
    expect(connectorManifestSchema.safeParse(manifest).success).toBe(true);
    expect(() => assertManifestCompatible(manifest)).not.toThrow();
  });

  it("signs with the host's App Store Connect key and reaches only Apple's API, the pinned segment bucket, the App Store lookup and the pinned icon hosts", () => {
    expect(manifest.id).toBe("app-store-connect");
    expect(manifest.authStrategies).toEqual([
      { strategy: "signed-key", provider: "app-store-connect" },
    ]);
    // Exact hosts only: no wildcard, never *.amazonaws.com (ADR 0014).
    expect(manifest.outboundDomains).toEqual([
      "api.appstoreconnect.apple.com",
      "asp-us-west-2.s3.us-west-2.amazonaws.com",
      "itunes.apple.com",
      "is1-ssl.mzstatic.com",
      "is2-ssl.mzstatic.com",
      "is3-ssl.mzstatic.com",
      "is4-ssl.mzstatic.com",
      "is5-ssl.mzstatic.com",
    ]);
    expect(manifest.outboundDomains.some((host) => host.includes("*"))).toBe(
      false,
    );
    expect(manifest.rateLimit).toEqual({
      maxRequests: 3500,
      windowSeconds: 3600,
      scope: "key",
    });
  });

  it("asks for the vendor number as config, not as a credential", () => {
    expect(manifest.configSchema).toMatchObject({
      properties: { vendorNumber: { type: "string" } },
      required: ["vendorNumber"],
      additionalProperties: false,
    });
  });
});

describe("discovery", () => {
  it("lists every app across pages, keyed by Apple ID, with platforms as a label", async () => {
    const api = fake();
    const resources = await connector().discover(context(), api.runtime);
    for (const resource of resources) {
      expect(resourceSchema.safeParse(resource).success).toBe(true);
    }
    expect(resources).toEqual([
      {
        id: "1000000003",
        name: "Example Atlas",
        kind: "iOS, visionOS",
        metadata: {
          bundleId: "com.example.atlas",
          sku: "EXATLAS",
          platforms: ["IOS", "VISION_OS"],
        },
      },
      {
        id: "1000000004",
        name: "Example Draft",
        kind: "app",
        metadata: {
          bundleId: "com.example.draft",
          sku: "EXDRAFT",
          platforms: [],
        },
      },
      {
        id: "1000000001",
        name: "Example Field Notes",
        kind: "iOS, tvOS",
        metadata: {
          bundleId: "com.example.fieldnotes",
          sku: "EXFIELDNOTES",
          platforms: ["IOS", "TV_OS"],
        },
      },
      {
        id: "1000000002",
        name: "Example Ledger",
        kind: "macOS",
        metadata: {
          bundleId: "com.example.ledger",
          sku: "EXLEDGER",
          platforms: ["MAC_OS"],
        },
      },
    ]);

    // Page 1 asks for the fields; page 2 follows links.next as given.
    const listing = api.requests.filter(
      (request) => request.url.pathname === "/v1/apps",
    );
    expect(listing).toHaveLength(2);
    const [first, second] = listing.map((request) => request.url);
    expect(first!.pathname).toBe("/v1/apps");
    expect(Object.fromEntries(first!.searchParams)).toEqual({
      "fields[apps]": "name,bundleId,sku,appStoreVersions",
      include: "appStoreVersions",
      "fields[appStoreVersions]": "platform",
      "limit[appStoreVersions]": "50",
      limit: String(APPS_PAGE_SIZE),
    });
    expect(second!.toString()).toBe(
      (fixture("apps-page-1") as { links: { next: string } }).links.next,
    );
    for (const request of api.requests) {
      expect(request.init?.headers?.authorization).toBe(`Bearer ${TOKEN}`);
    }
  });

  it("names each listed app's seller website as its domain (#987)", async () => {
    const api = fake({ lookup: () => fixture("itunes-lookup-sellers") });
    const resources = await connector().discover(
      context({ ratingStorefront: "de" }),
      api.runtime,
    );
    for (const resource of resources)
      expect(resourceSchema.safeParse(resource).success).toBe(true);
    expect(
      Object.fromEntries(
        resources.map((resource) => [resource.id, resource.domains]),
      ),
    ).toEqual({
      // The seller URL's host. Both lookups answered for every app, so an
      // app without a seller URL (or with no URL there), or not in the
      // storefront, has none for sure.
      "1000000001": ["www.fieldnotes.example"],
      "1000000002": [],
      "1000000003": [],
      "1000000004": [],
    });
    // One batch, in the rating storefront, without the key.
    expect(api.lookups).toHaveLength(1);
    expect(api.lookups[0]!.searchParams.get("id")!.split(",").sort()).toEqual([
      "1000000001",
      "1000000002",
      "1000000003",
      "1000000004",
    ]);
    expect(api.lookups[0]!.searchParams.get("country")).toBe("de");
  });

  it("adds each app's support URL from App Store Connect, one request per app (#987)", async () => {
    const api = fake({
      lookup: () => fixture("itunes-lookup-sellers"),
      teams: [
        {
          ...TEAM_A,
          supportUrls: {
            "1000000001": "https://help.fieldnotes.example/contact",
            "1000000002": "https://ledger.example/support",
          },
        },
      ],
    });
    const resources = await connector().discover(context(), api.runtime);
    expect(
      Object.fromEntries(
        resources.map((resource) => [resource.id, resource.domains]),
      ),
    ).toEqual({
      // Both the seller website and the support URL.
      "1000000001": ["www.fieldnotes.example", "help.fieldnotes.example"],
      "1000000002": ["ledger.example"],
      "1000000003": [],
      "1000000004": [],
    });
    const versions = api.requests.filter((request) =>
      request.url.pathname.endsWith("/appStoreVersions"),
    );
    expect(versions).toHaveLength(4);
    expect(versions[0]!.url.searchParams.get("include")).toBe(
      "appStoreVersionLocalizations",
    );
  });

  it("stops reading support URLs when the key may not, keeping the seller websites (#987)", async () => {
    const api = fake({
      lookup: () => fixture("itunes-lookup-sellers"),
      teams: [{ ...TEAM_A, supportUrls: "forbidden" }],
    });
    const resources = await connector().discover(context(), api.runtime);
    expect(resources.find((r) => r.id === "1000000001")?.domains).toEqual([
      "www.fieldnotes.example",
    ]);
  });

  it("keeps an app's stored domains when one of its lookups failed, never a subset (#987)", async () => {
    const api = fake({
      lookup: () => fixture("itunes-lookup-sellers"),
      teams: [
        {
          ...TEAM_A,
          supportUrls: { "1000000002": "https://ledger.example/support" },
          supportErrors: ["1000000001"],
        },
      ],
    });
    const resources = await connector().discover(context(), api.runtime);
    expect(
      Object.fromEntries(
        resources.map((resource) => [resource.id, resource.domains]),
      ),
    ).toEqual({
      // Its seller website was found, but its support URL is unknown:
      // not authoritative, so the stored domains stay.
      "1000000001": undefined,
      "1000000002": ["ledger.example"],
      "1000000003": [],
      "1000000004": [],
    });
  });

  it("gives the website lookups their own time budget (#987)", async () => {
    const asked: (number | undefined)[] = [];
    const api = fake({
      lookup: () => fixture("itunes-lookup-sellers"),
    });
    const timed: typeof api.runtime = {
      ...api.runtime,
      fetch: async (url, init) => {
        if (
          new URL(url).hostname === "itunes.apple.com" ||
          new URL(url).pathname.endsWith("/appStoreVersions")
        )
          asked.push(init?.timeoutMs);
        return api.runtime.fetch(url, init);
      },
    };
    await connector().discover(context(), timed);
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (ms) => ms !== undefined && ms > 0 && ms <= WEBSITE_LOOKUP_BUDGET_MS,
      ),
    ).toBe(true);
    // Once spent, no request starts; the time left is each one's limit.
    let clock = 0;
    const calls: (number | undefined)[] = [];
    const lookups = budgetedFetch(
      async (_url, init) => {
        calls.push(init?.timeoutMs);
        return {
          status: 200,
          headers: {},
          text: () => "",
          json: () => ({}),
          bytes: () => new Uint8Array(),
        };
      },
      1_000,
      () => clock,
    );
    await lookups("https://itunes.apple.com/lookup");
    clock = 600;
    await lookups("https://itunes.apple.com/lookup");
    clock = 1_000;
    await expect(lookups("https://itunes.apple.com/lookup")).rejects.toThrow(
      /budget/,
    );
    expect(calls).toEqual([1_000, 400]);
  });

  it("keeps the app list when a slow listing leaves too little of discovery's time for the lookups (#987)", async () => {
    let clock = 0;
    const api = fake({ lookup: () => fixture("itunes-lookup-sellers") });
    const slow: typeof api.runtime = {
      ...api.runtime,
      fetch: async (url, init) => {
        // Each listing page takes 6 s: 12 s of discovery's 15 are gone.
        if (new URL(url).pathname === "/v1/apps") clock += 6_000;
        return api.runtime.fetch(url, init);
      },
    };
    const resources = await createAppStoreConnectConnector({
      now: () => clock,
    }).discover(context(), slow);
    expect(resources).toHaveLength(4);
    // No lookups: the stored domains stay.
    expect(resources.every((resource) => resource.domains === undefined)).toBe(
      true,
    );
    expect(api.lookups).toHaveLength(0);
    expect(
      api.requests.filter((request) =>
        request.url.pathname.endsWith("/appStoreVersions"),
      ),
    ).toHaveLength(0);
  });

  it("skips the lookups when the key's hourly budget would drop below the minimum (#987)", async () => {
    // The listing's answers say 102 left; four support reads would leave 98.
    const api = fake({
      lookup: () => fixture("itunes-lookup-sellers"),
      remaining: 102,
    });
    const resources = await connector().discover(context(), api.runtime);
    expect(resources).toHaveLength(4);
    expect(
      api.requests.filter((request) =>
        request.url.pathname.endsWith("/appStoreVersions"),
      ),
    ).toHaveLength(0);
  });

  it("still lists the apps when the seller lookup fails (#987)", async () => {
    const api = fake();
    const resources = await connector().discover(context(), api.runtime);
    expect(resources).toHaveLength(4);
    expect(resources.every((resource) => resource.domains === undefined)).toBe(
      true,
    );
    expect(api.lookups).toHaveLength(1);
  });

  it("lists only the apps of the team whose key signed the token", async () => {
    const teamB: FakeTeam = {
      tokens: [OTHER_TOKEN],
      appPages: [
        {
          data: [
            {
              type: "apps",
              id: "2000000001",
              attributes: { name: "Other Team App", bundleId: "org.other.app" },
            },
          ],
          links: {},
        },
      ],
      vendorNumbers: ["86000001"],
    };
    const api = fake({ teams: [TEAM_A, teamB] });
    const a = await connector().discover(context(), api.runtime);
    const b = await connector().discover(
      context({ vendorNumber: "86000001" }, { accessToken: OTHER_TOKEN }),
      api.runtime,
    );
    expect(a.map((resource) => resource.id)).not.toContain("2000000001");
    expect(b.map((resource) => resource.id)).toEqual(["2000000001"]);
  });

  it("refuses to follow a next link to another host", async () => {
    const api = fake({
      teams: [
        {
          ...TEAM_A,
          appPages: [
            {
              data: [],
              links: { next: "https://evil.example.com/v1/apps?cursor=x" },
            },
          ],
        },
      ],
    });
    await expect(connector().discover(context(), api.runtime)).rejects.toThrow(
      /outside api\.appstoreconnect\.apple\.com/,
    );
    expect(api.requests).toHaveLength(1);
  });

  it("surfaces a refused token as AccessTokenRejectedError (the key is the problem)", async () => {
    const api = fake();
    const error = await connector()
      .discover(context({}, { accessToken: "revoked" }), api.runtime)
      .catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(AppStoreConnectApiError);
    expect((error as Error).name).toBe("AccessTokenRejectedError");
  });

  it("throws on 429 and 5xx so the job backs off", async () => {
    for (const [status, name] of [
      [429, "error-rate-limit"],
      [500, "error-unexpected"],
    ] as const) {
      const api = fake({ failures: [{ status, fixture: name }] });
      const error = await connector()
        .discover(context(), api.runtime)
        .catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(AppStoreConnectApiError);
      expect((error as AppStoreConnectApiError).isRetryable).toBe(true);
    }
  });
});

describe("check: key, role and vendor number", () => {
  async function check(
    options: Partial<FakeAppStoreConnectOptions> = {},
    ctx = context(),
  ) {
    const api = fake(options);
    const result = await connector().check(ctx, api.runtime);
    expect(checkResultSchema.safeParse(result).success).toBe(true);
    return { result, requests: api.requests };
  }

  it("passes with a Sales key and a vendor number of the team", async () => {
    const { result, requests } = await check();
    expect(result).toEqual({ ok: true });
    expect(requests.map((request) => request.url.pathname)).toEqual([
      "/v1/apps",
      "/v1/salesReports",
    ]);
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toEqual({
      limit: "1",
      "fields[apps]": "name",
    });
    expect(Object.fromEntries(requests[1]!.url.searchParams)).toEqual({
      "filter[frequency]": "DAILY",
      "filter[reportType]": "SALES",
      "filter[reportSubType]": "SUMMARY",
      "filter[version]": "1_0",
      "filter[vendorNumber]": VENDOR,
      "filter[reportDate]": LATEST_DAY,
    });
    expect(requests[1]!.init?.headers?.accept).toBe(
      "application/a-gzip, application/json",
    );
  });

  it("passes when the latest day had no sales (404)", async () => {
    const { result } = await check({
      teams: [{ ...TEAM_A, salesDays: [] }],
    });
    expect(result).toEqual({ ok: true });
  });

  it("passes on a 404 for a report that is not published yet", async () => {
    const api = fake({
      // The apps probe answers normally; the report answers 404.
      teams: [{ ...TEAM_A }],
    });
    const client = createAppStoreConnectClient(async (url, init) => {
      if (url.includes("/v1/salesReports")) {
        return {
          status: 404,
          headers: {},
          text: () => JSON.stringify(fixture("error-not-found-not-available")),
          json: () => fixture("error-not-found-not-available"),
          bytes: () => new Uint8Array(),
        };
      }
      return api.fetch(url, init);
    }, TOKEN);
    expect(
      await probeSalesReport(client, { vendorNumber: VENDOR }, NOW),
    ).toEqual({ ok: true });
  });

  it("401: the issuer ID, key ID and private key do not belong together, or the key was revoked", async () => {
    const { result, requests } = await check(
      {},
      context(undefined, { accessToken: "not-a-token-of-this-team" }),
    );
    expect(result).toEqual({
      ok: false,
      message: KEY_MISMATCH_MESSAGE,
      code: "app_store_connect.key_mismatch",
    });
    expect(requests).toHaveLength(1);
  });

  it("403 on the sales report names the missing role", async () => {
    const { result } = await check({
      teams: [{ ...TEAM_A, role: "developer" }],
    });
    expect(result).toEqual({
      ok: false,
      message: ROLE_MESSAGE,
      code: "app_store_connect.role_missing",
    });
    expect(ROLE_MESSAGE).toMatch(/Sales or Finance role/);
    expect(ROLE_MESSAGE).toMatch(/Admin also works, but grants more/);
  });

  it("403 for missing agreements says so instead of blaming the role", async () => {
    const { result } = await check({
      teams: [{ ...TEAM_A, agreementsMissing: true }],
    });
    expect(result).toEqual({
      ok: false,
      message: AGREEMENTS_MESSAGE,
      code: "app_store_connect.agreements_missing",
    });
  });

  it("a vendor number of another team is reported as a wrong vendor number", async () => {
    const { result } = await check({}, context({ vendorNumber: "86999999" }));
    expect(result).toEqual({
      ok: false,
      message: vendorNumberMessage("86999999"),
    });
  });

  it("a malformed vendor number fails before any request", async () => {
    for (const vendorNumber of [undefined, "", "85-01", "abc", 85012345]) {
      const { result, requests } = await check({}, context({ vendorNumber }));
      expect(result.ok).toBe(false);
      expect(requests).toHaveLength(0);
    }
    const api = fake();
    expect(
      await probeSalesReport(
        createAppStoreConnectClient(api.fetch, TOKEN),
        { vendorNumber: "x" },
        NOW,
      ),
    ).toEqual({ ok: false, message: VENDOR_NUMBER_FORMAT_MESSAGE });
  });

  it("without a token it asks for a key", async () => {
    const { result, requests } = await check({}, context(undefined, {}));
    expect(result.ok).toBe(false);
    expect(requests).toHaveLength(0);
  });

  it("429 and 5xx throw (retryable), on either probe", async () => {
    for (const failures of [
      [{ status: 429, fixture: "error-rate-limit" }],
      [{ status: 200 }, { status: 429, fixture: "error-rate-limit" }],
      [{ status: 503 }],
    ]) {
      const api = fake({ failures });
      const error = await connector()
        .check(context(), api.runtime)
        .catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(AppStoreConnectApiError);
      expect((error as AppStoreConnectApiError).isRetryable).toBe(true);
    }
  });

  it("never puts the token into a result or an error", async () => {
    const cases: Array<Partial<FakeAppStoreConnectOptions>> = [
      {},
      { teams: [{ ...TEAM_A, role: "developer" }] },
      { teams: [{ ...TEAM_A, agreementsMissing: true }] },
      { teams: [{ ...TEAM_A, vendorNumbers: [] }] },
      { failures: [{ status: 429, fixture: "error-rate-limit" }] },
      { failures: [{ status: 500, fixture: "error-unexpected" }] },
      { failures: [{ status: 400, fixture: "error-invalid-vendor" }] },
      { remaining: 3 },
    ];
    for (const options of cases) {
      const api = fake(options);
      const results = [
        await outcome(() => connector().check(context(), api.runtime)),
        await outcome(() => connector().discover(context(), api.runtime)),
      ];
      for (const result of results) {
        expect(result).not.toContain(TOKEN);
        expect(result).not.toContain("team-a-token");
      }
    }
  });
});

describe("rate limit", () => {
  it("parses Apple's X-Rate-Limit header", () => {
    expect(parseRateLimit("user-hour-lim:3500;user-hour-rem:2499;")).toEqual({
      limit: 3500,
      remaining: 2499,
    });
    expect(parseRateLimit(undefined)).toEqual({});
    expect(parseRateLimit("garbage")).toEqual({});
  });

  it("stops before the next request when the hourly budget runs low", async () => {
    const api = fake({ remaining: 42 });
    const error = await connector()
      .discover(context(), api.runtime)
      .catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(AppStoreConnectRateBudgetError);
    // The first page answered; the second was never asked for.
    expect(api.requests).toHaveLength(1);
  });

  it("keeps going while the budget lasts", async () => {
    const api = fake({ remaining: 3000 });
    await expect(
      connector().discover(context(), api.runtime),
    ).resolves.toHaveLength(4);
  });
});

describe("latest report date (Pacific Time)", () => {
  it.each([
    // Before noon PDT: two days back; from noon on: yesterday.
    ["2026-10-01T18:00:00.000Z", "2026-09-29"],
    ["2026-10-01T19:00:00.000Z", "2026-09-30"],
    // Early UTC morning is still the previous evening in California.
    ["2026-10-02T03:00:00.000Z", "2026-09-30"],
    // PST in winter (UTC−8): 19:59 UTC is 11:59, 20:00 UTC is noon.
    ["2026-01-15T19:59:00.000Z", "2026-01-13"],
    ["2026-01-15T20:00:00.000Z", "2026-01-14"],
    // Across a month and a year boundary.
    ["2027-01-01T21:00:00.000Z", "2026-12-31"],
  ])("at %s it reads %s", (now, day) => {
    expect(latestReportDate(Date.parse(now))).toBe(day);
  });
});

describe("egress", () => {
  it("reaches api.appstoreconnect.apple.com over https and nothing else", async () => {
    const api = fake();
    await connector().check(context(), api.runtime);
    await connector().discover(context(), api.runtime);
    expect(api.requests.length).toBeGreaterThan(0);
    for (const request of api.requests) {
      expect(request.url.protocol).toBe("https:");
      expect(request.url.hostname).toBe("api.appstoreconnect.apple.com");
    }
  });
});
