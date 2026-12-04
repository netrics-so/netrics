import { readFileSync } from "node:fs";

import type {
  ConnectionContext,
  ConnectorResponse,
  ConnectorRuntime,
  Observation,
  SyncRequest,
  SyncResult,
} from "@netrics/connector-sdk";
import {
  expectValidFreshness,
  freshnessEntry,
  runConnectorContractTests,
} from "@netrics/connector-sdk/testing";
import { RateLimitedError } from "@netrics/connector-sdk";
import { describe, expect, it } from "vitest";

import {
  DATA_STATE,
  INCREMENTAL_LOOKBACK_DAYS,
  MAX_ROWS_PER_DAY,
  PAGE_ROWS,
  PERFORMANCE_STREAM,
  WEBMASTERS_READONLY_SCOPE,
  createSearchConsoleConnector,
  oldestAvailableDay,
  parseConfig,
  searchConsoleManifest,
} from "./index.js";
import { nextPacificMidnight, QUOTA_EXCEEDED_WAIT_MS } from "./api.js";
import {
  FAKE_TOKEN,
  createFakeSearchConsole,
  type FakeSearchConsoleOptions,
} from "./test-helpers.js";

const TODAY = "2024-01-20";
const SITE = "https://www.example.com/";
const DAY_MS = 24 * 60 * 60 * 1000;
const noSleep = async () => {};
const clock = () => Date.parse(`${TODAY}T12:00:00.000Z`);
const PREFIX = "google-search-console";

function connector(now: () => number = clock) {
  return createSearchConsoleConnector({ now, sleep: noSleep });
}

function context(
  config: Record<string, unknown> = { siteUrl: SITE },
  credentials: Record<string, unknown> = { accessToken: FAKE_TOKEN },
): ConnectionContext {
  return { connectionId: "gsc-test", config, credentials };
}

function fake(options: FakeSearchConsoleOptions = {}) {
  return createFakeSearchConsole({ today: TODAY, ...options });
}

/** Runs every page of one sync the way the engine does. */
async function syncAll(
  runtime: ConnectorRuntime,
  request: SyncRequest,
  ctx = context(),
  now: () => number = clock,
): Promise<{ pages: SyncResult[]; observations: Observation[] }> {
  const pages: SyncResult[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await connector(now).sync(
      ctx,
      { ...request, ...(cursor ? { cursor } : {}) },
      runtime,
    );
    pages.push(page);
    if (page.done) break;
    cursor = page.nextCursor;
  }
  return { pages, observations: pages.flatMap((page) => page.observations) };
}

const of = (observations: Observation[], metric: string) =>
  observations.filter((o) => o.metricKey === `${PREFIX}.${metric}`);

runConnectorContractTests(connector(), {
  context: context({ siteUrl: SITE, dimensions: "query,device" }),
  runtime: fake().runtime,
});

// ─── Recorded API responses (sanitized) ─────────────────────────────────────

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"),
  );
}

function reply(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): ConnectorResponse {
  const text = JSON.stringify(body);
  return {
    status,
    headers,
    text: () => text,
    json: () => JSON.parse(text) as unknown,
    bytes: () => new TextEncoder().encode(text),
  };
}

/** Answers each request with the recorded response for its shape. */
function recordedRuntime(
  override?: (
    url: URL,
    body: Record<string, unknown>,
  ) => ConnectorResponse | undefined,
): ConnectorRuntime {
  return {
    signal: new AbortController().signal,
    fetch: async (raw, init) => {
      const url = new URL(raw);
      const body = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
      const answer = override?.(url, body);
      if (answer) return answer;
      if (url.pathname === "/webmasters/v3/sites") {
        return reply(200, fixture("sites"));
      }
      const dimensions = ((body.dimensions as string[] | undefined) ?? []).join(
        ",",
      );
      const name = {
        "": "analytics-empty",
        date: "analytics-by-date",
        "query,device": "analytics-by-query-device",
      }[dimensions];
      if (!name) throw new Error(`no recorded response for ${raw}`);
      return reply(200, fixture(name));
    },
  };
}

describe("search console connector against recorded responses", () => {
  const recordedNow = () => Date.parse("2026-09-25T12:00:00.000Z");
  const request: SyncRequest = {
    mode: "backfill",
    from: "2026-09-14T00:00:00.000Z",
    to: "2026-09-21T00:00:00.000Z",
  };

  it("discovers verified properties with their domains, domain properties included (#987)", async () => {
    const resources = await connector().discover(context(), recordedRuntime());
    expect(resources).toEqual([
      {
        id: "https://shop.example.com/",
        name: "https://shop.example.com/",
        kind: "url_prefix_property",
        metadata: {
          siteUrl: "https://shop.example.com/",
          permissionLevel: "siteRestrictedUser",
        },
        domains: ["shop.example.com"],
      },
      {
        id: "https://www.example.com/",
        name: "https://www.example.com/",
        kind: "url_prefix_property",
        metadata: {
          siteUrl: "https://www.example.com/",
          permissionLevel: "siteFullUser",
        },
        domains: ["www.example.com"],
      },
      {
        id: "sc-domain:example.com",
        name: "example.com",
        kind: "domain_property",
        metadata: {
          siteUrl: "sc-domain:example.com",
          permissionLevel: "siteOwner",
        },
        domains: ["example.com"],
      },
    ]);
  });

  it("maps daily totals and a breakdown to observations", async () => {
    const result = await connector(recordedNow).sync(
      context({ siteUrl: SITE, dimensions: "query,device" }),
      request,
      recordedRuntime(),
    );
    const resource = SITE;
    expect(result.observations).toContainEqual({
      metricKey: `${PREFIX}.clicks`,
      sourceTimestamp: "2026-09-15T00:00:00.000Z",
      value: 455,
      dimensions: { resource },
    });
    expect(result.observations).toContainEqual({
      metricKey: `${PREFIX}.impressions`,
      sourceTimestamp: "2026-09-15T00:00:00.000Z",
      value: 16620,
      dimensions: { resource },
    });
    expect(result.observations).toContainEqual({
      metricKey: `${PREFIX}.position`,
      sourceTimestamp: "2026-09-15T00:00:00.000Z",
      value: 8.21005,
      dimensions: { resource },
    });
    const ctr = of(result.observations, "ctr").find(
      (o) => o.sourceTimestamp === "2026-09-15T00:00:00.000Z",
    );
    expect(ctr?.value).toBeCloseTo(455 / 16620, 12);
    const positionSum = of(result.observations, "position_sum").find(
      (o) => o.sourceTimestamp === "2026-09-15T00:00:00.000Z",
    );
    expect(positionSum?.value).toBeCloseTo(8.21005 * 16620, 6);
    expect(of(result.observations, "clicks")).toHaveLength(7);

    expect(result.observations).toContainEqual({
      metricKey: `${PREFIX}.breakdown_clicks`,
      sourceTimestamp: "2026-09-14T00:00:00.000Z",
      value: 96,
      dimensions: { resource, query: "example", device: "MOBILE" },
    });
    expect(result.observations).toContainEqual({
      metricKey: `${PREFIX}.breakdown_impressions`,
      sourceTimestamp: "2026-09-20T00:00:00.000Z",
      value: 12,
      dimensions: { resource, query: "example api docs", device: "TABLET" },
    });
    // 5 recorded rows × 3 metrics × 7 days.
    expect(
      result.observations.filter((o) => o.metricKey.includes(".breakdown_")),
    ).toHaveLength(5 * 3 * 7);
    for (const observation of result.observations) {
      expect(observation.sourceTimestamp).toMatch(/T00:00:00\.000Z$/);
    }
  });

  it("writes no position or click-through rate on days without impressions", async () => {
    // 09-14 and 09-17 have impressions, 09-15 is a row of zeros, 09-16 has
    // no row at all (#165).
    const result = await connector(recordedNow).sync(
      context({ siteUrl: SITE, dimensions: "query,device" }),
      request,
      recordedRuntime((url, body) =>
        url.pathname.endsWith("/query") &&
        (body.dimensions as string[] | undefined)?.join(",") === "date"
          ? reply(200, fixture("analytics-by-date-zero-impressions"))
          : undefined,
      ),
    );
    const days = (metric: string) =>
      of(result.observations, metric)
        .map((o) => [o.sourceTimestamp.slice(0, 10), o.value])
        .sort();
    expect(days("clicks")).toEqual([
      ["2026-09-14", 1],
      ["2026-09-15", 0],
      ["2026-09-17", 3],
    ]);
    expect(days("impressions")).toEqual([
      ["2026-09-14", 24],
      ["2026-09-15", 0],
      ["2026-09-17", 61],
    ]);
    expect(days("position")).toEqual([
      ["2026-09-14", 14.375],
      ["2026-09-17", 11.065574],
    ]);
    expect(days("ctr").map(([date]) => date)).toEqual([
      "2026-09-14",
      "2026-09-17",
    ]);
    const positionSums = days("position_sum");
    expect(positionSums.map(([date]) => date)).toEqual([
      "2026-09-14",
      "2026-09-15",
      "2026-09-17",
    ]);
    expect(positionSums[1]![1]).toBe(0);
    // The impression-weighted position over the window ignores the empty day.
    const sum = (rows: Array<(string | number)[]>) =>
      rows.reduce((total, row) => total + Number(row[1]), 0);
    expect(sum(positionSums) / sum(days("impressions"))).toBeCloseTo(
      (14.375 * 24 + 11.065574 * 61) / 85,
      9,
    );
  });

  it("writes a zero position sum for a breakdown row without impressions", async () => {
    const result = await connector(recordedNow).sync(
      context({ siteUrl: SITE, dimensions: "query,device" }),
      request,
      recordedRuntime((url, body) =>
        url.pathname.endsWith("/query") &&
        (body.dimensions as string[] | undefined)?.join(",") === "query,device"
          ? reply(200, {
              rows: [
                {
                  keys: ["example", "MOBILE"],
                  clicks: 0,
                  impressions: 0,
                  ctr: 0,
                  position: 0,
                },
              ],
            })
          : undefined,
      ),
    );
    const sums = of(result.observations, "breakdown_position_sum");
    expect(sums).toHaveLength(7);
    for (const observation of sums) expect(observation.value).toBe(0);
  });

  it("reads an empty answer (no final data yet) as no observations", async () => {
    const result = await connector(recordedNow).sync(
      context({ siteUrl: SITE, dimensions: "query,device" }),
      request,
      recordedRuntime((url) =>
        url.pathname.endsWith("/query")
          ? reply(200, fixture("analytics-empty"))
          : undefined,
      ),
    );
    expect(result.observations).toEqual([]);
    expect(result.done).toBe(true);
  });

  it("fails clearly when Google changes a response shape", async () => {
    await expect(
      connector(recordedNow).sync(
        context(),
        request,
        recordedRuntime((url) =>
          url.pathname.endsWith("/query")
            ? reply(200, { rows: [{ keys: ["2026-09-14"], clickCount: 3 }] })
            : undefined,
        ),
      ),
    ).rejects.toThrow(/clicks/);
  });

  it("reports a property the account lost access to as a failed check", async () => {
    const denied = fixture("error-permission-denied");
    const result = await connector(recordedNow).check(
      context(),
      recordedRuntime((url) =>
        url.pathname.endsWith("/query") ? reply(403, denied) : undefined,
      ),
    );
    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(
        /refused access to https:\/\/www\.example\.com\//,
      ),
    });
  });

  it("reports a grant without the Search Console scope as a failed check", async () => {
    const scope = fixture("error-insufficient-scope");
    const result = await connector(recordedNow).check(context(), {
      signal: new AbortController().signal,
      fetch: async () => reply(403, scope),
    });
    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(/Reconnect Google/),
    });
  });

  it("throws on a rejected access token so the host refreshes it", async () => {
    const unauthenticated = fixture("error-unauthenticated");
    const error: unknown = await connector(recordedNow)
      .check(context(), {
        signal: new AbortController().signal,
        fetch: async () => reply(401, unauthenticated),
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("AccessTokenRejectedError");
    expect((error as Error).message).toMatch(/401/);
  });

  it("waits out the recorded quota answers and gives up on the daily quota", async () => {
    const waits: number[] = [];
    let calls = 0;
    const answers = [
      reply(429, fixture("error-load-quota")),
      reply(403, fixture("error-user-rate-limit")),
    ];
    const discovered = await createSearchConsoleConnector({
      sleep: async (ms) => {
        waits.push(ms);
      },
    }).discover(
      context(),
      recordedRuntime(() => {
        calls += 1;
        return answers.shift();
      }),
    );
    expect(discovered).toHaveLength(3);
    expect(calls).toBe(3);
    expect(waits).toEqual([1000, 2000]);

    let daily = 0;
    // 10:30 in Los Angeles (PST): the daily quota resets at midnight there.
    const error = await createSearchConsoleConnector({
      now: () => Date.parse("2024-12-30T18:30:00.000Z"),
    })
      .discover(
        context(),
        recordedRuntime(() => {
          daily += 1;
          return reply(403, fixture("error-daily-quota"));
        }),
      )
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as Error).message).toMatch(
      /quota is used up.*dailyLimitExceeded/,
    );
    expect((error as RateLimitedError).retryAt).toBe(
      "2024-12-31T08:00:00.000Z",
    );
    expect(daily).toBe(1);
  });

  it("surfaces a rejected query with Google's reason", async () => {
    await expect(
      connector(recordedNow).sync(
        context(),
        request,
        recordedRuntime((url) =>
          url.pathname.endsWith("/query")
            ? reply(400, fixture("error-bad-dimension"))
            : undefined,
        ),
      ),
    ).rejects.toThrow(/400 INVALID_ARGUMENT/);
  });
});

// ─── Behaviour against the fake API ─────────────────────────────────────────

describe("search console connector", () => {
  it("asks only for the read-only Search Console scope", () => {
    expect(searchConsoleManifest.authStrategies).toEqual([
      {
        strategy: "oauth2",
        provider: "google",
        scopes: [WEBMASTERS_READONLY_SCOPE],
      },
    ]);
    expect(WEBMASTERS_READONLY_SCOPE).toBe(
      "https://www.googleapis.com/auth/webmasters.readonly",
    );
  });

  it("only reaches searchconsole.googleapis.com, with the token in a header", async () => {
    expect(searchConsoleManifest.outboundDomains).toEqual([
      "searchconsole.googleapis.com",
    ]);
    const api = fake();
    const ctx = context({
      siteUrl: "sc-domain:example.org",
      dimensions: "page",
    });
    await connector().check(ctx, api.runtime);
    await connector().discover(ctx, api.runtime);
    await syncAll(
      api.runtime,
      {
        mode: "backfill",
        from: "2023-12-01T00:00:00.000Z",
        to: "2024-01-20T12:00:00.000Z",
      },
      ctx,
    );
    expect(api.requests.length).toBeGreaterThan(0);
    for (const { url, init } of api.requests) {
      expect(url.hostname).toBe("searchconsole.googleapis.com");
      expect(url.toString()).not.toContain(FAKE_TOKEN);
      expect(init?.headers?.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    }
    // Domain properties are addressed by their encoded sc-domain: id.
    expect(
      api.requests.some(({ url }) =>
        url.pathname.includes("/sites/sc-domain%3Aexample.org/"),
      ),
    ).toBe(true);
  });

  it("reads final data only, from web search", async () => {
    const api = fake();
    await syncAll(
      api.runtime,
      {
        mode: "incremental",
        from: "2024-01-10T00:00:00.000Z",
        to: "2024-01-20T12:00:00.000Z",
      },
      context({ siteUrl: SITE, dimensions: "country" }),
    );
    expect(api.queries.length).toBeGreaterThan(0);
    for (const query of api.queries) {
      expect(query.dataState).toBe(DATA_STATE);
      expect(DATA_STATE).toBe("final");
      expect(query.type).toBe("web");
    }
  });

  it("pages by week and resumes incremental syncs a few days back", async () => {
    const { pages, observations } = await syncAll(fake().runtime, {
      mode: "backfill",
      from: "2023-12-20T08:00:00.000Z",
      to: "2024-01-20T12:00:00.000Z",
    });
    // Page cursors carry the newest final day read so far (ADR 0025).
    expect(pages.map((page) => [page.nextCursor, page.done])).toEqual([
      // … and where the run started reading (#765).
      ["2023-12-25T00:00:00.000Z|2023-12-24|2023-12-20T00:00:00.000Z", false],
      ["2024-01-01T00:00:00.000Z|2023-12-31|2023-12-20T00:00:00.000Z", false],
      ["2024-01-08T00:00:00.000Z|2024-01-07|2023-12-20T00:00:00.000Z", false],
      ["2024-01-15T00:00:00.000Z|2024-01-14|2023-12-20T00:00:00.000Z", false],
      // 20 January − INCREMENTAL_LOOKBACK_DAYS
      ["2024-01-15T00:00:00.000Z", true],
    ]);
    expect(INCREMENTAL_LOOKBACK_DAYS).toBe(5);
    const days = of(observations, "clicks").map((o) => o.sourceTimestamp);
    // 20 December … 17 January: final data trails today by three days.
    expect(days).toHaveLength(29);
    expect(days[0]).toBe("2023-12-20T00:00:00.000Z");
    expect(days.at(-1)).toBe("2024-01-17T00:00:00.000Z");
  });

  it("re-reads the lookback after resuming a checkpoint older than the window (#758)", async () => {
    // A connection that never succeeded, whose backfill died after a page:
    // the next incremental run gets the host's default window (the last 24
    // hours) and the backfill's bare checkpoint, which the host never reads.
    const { pages, observations } = await syncAll(fake().runtime, {
      mode: "incremental",
      from: "2024-01-19T12:00:00.000Z",
      to: "2024-01-20T12:00:00.000Z",
      cursor: "2024-01-08T00:00:00.000Z",
    });
    const days = of(observations, "clicks").map((o) => o.sourceTimestamp);
    expect(days[0]).toBe("2024-01-08T00:00:00.000Z");
    // The next run still starts the lookback days back (days that were not
    // final yet), not at this window's `from`.
    const last = pages.at(-1)!;
    expect(last.done).toBe(true);
    expect(last.nextFrom).toBe("2024-01-15T00:00:00.000Z");
    expect(last.nextCursor).toBe("2024-01-15T00:00:00.000Z");
  });

  it("re-reads the lookback when a resumed run pages past a week boundary inside it (#765)", async () => {
    // The checkpoint of a dead backfill, resumed by an incremental run. The
    // final page starts on Monday 15 January, inside the lookback days: the
    // days before it were read by an earlier page of this run, possibly
    // before they were final.
    const resume = async (cursor: string) => {
      const { pages } = await syncAll(fake().runtime, {
        mode: "incremental",
        from: "2024-01-16T12:00:00.000Z",
        to: "2024-01-17T12:00:00.000Z",
        cursor,
      });
      expect(pages.map((page) => page.done)).toEqual([false, false, true]);
      return pages;
    };
    const pages = await resume("2024-01-01T00:00:00.000Z");
    // Every page cursor carries the start of the run.
    expect(pages.slice(0, -1).map((page) => page.nextCursor)).toEqual([
      "2024-01-08T00:00:00.000Z|2024-01-07|2024-01-01T00:00:00.000Z",
      "2024-01-15T00:00:00.000Z|2024-01-14|2024-01-01T00:00:00.000Z",
    ]);
    // 17 January − INCREMENTAL_LOOKBACK_DAYS, not the last page's start.
    expect(pages.at(-1)!.nextFrom).toBe("2024-01-12T00:00:00.000Z");
    expect(pages.at(-1)!.nextCursor).toBe("2024-01-12T00:00:00.000Z");

    // A checkpoint written before #765 ("<instant>|<final day>") still
    // reads: the run starts at that page.
    const older = await resume("2024-01-01T00:00:00.000Z|2023-12-31");
    expect(older.at(-1)!.nextFrom).toBe("2024-01-12T00:00:00.000Z");
    expect(older.at(-1)!.freshness).toEqual(pages.at(-1)!.freshness);
  });

  it("floors the lookback at the run start a checkpoint carries, across runs (#765)", async () => {
    // The last page of a run that started on 1 January, resumed alone by a
    // later run: its own start (Monday 15 January) is inside the lookback.
    const { pages } = await syncAll(fake().runtime, {
      mode: "incremental",
      from: "2024-01-16T12:00:00.000Z",
      to: "2024-01-17T12:00:00.000Z",
      cursor: "2024-01-15T00:00:00.000Z|2024-01-14|2024-01-01T00:00:00.000Z",
    });
    expect(pages).toHaveLength(1);
    expect(pages[0]!.nextFrom).toBe("2024-01-12T00:00:00.000Z");
    // The same page from before #765 knows no earlier start.
    const older = await syncAll(fake().runtime, {
      mode: "incremental",
      from: "2024-01-16T12:00:00.000Z",
      to: "2024-01-17T12:00:00.000Z",
      cursor: "2024-01-15T00:00:00.000Z|2024-01-14",
    });
    expect(older.pages[0]!.nextFrom).toBe("2024-01-15T00:00:00.000Z");
    // A run start that does not parse is ignored, not an error.
    const broken = await syncAll(fake().runtime, {
      mode: "incremental",
      from: "2024-01-16T12:00:00.000Z",
      to: "2024-01-17T12:00:00.000Z",
      cursor: "2024-01-15T00:00:00.000Z||nonsense",
    });
    expect(broken.pages[0]!.nextFrom).toBe("2024-01-15T00:00:00.000Z");
  });

  it("picks up days once Google finalizes them, keeping earlier values", async () => {
    const first = await syncAll(fake().runtime, {
      mode: "incremental",
      from: "2024-01-10T00:00:00.000Z",
      to: "2024-01-20T12:00:00.000Z",
    });
    const cursor = first.pages.at(-1)!.nextCursor!;
    expect(cursor).toBe("2024-01-15T00:00:00.000Z");
    // Two days later: the engine starts the next incremental sync at the cursor.
    const later = "2024-01-22";
    const laterClock = () => Date.parse(`${later}T12:00:00.000Z`);
    const second = await syncAll(
      fake({ today: later }).runtime,
      { mode: "incremental", from: cursor, to: `${later}T12:00:00.000Z` },
      context(),
      laterClock,
    );
    const firstDays = of(first.observations, "clicks").map(
      (o) => o.sourceTimestamp,
    );
    const secondDays = of(second.observations, "clicks").map(
      (o) => o.sourceTimestamp,
    );
    expect(firstDays.at(-1)).toBe("2024-01-17T00:00:00.000Z");
    expect(secondDays).toEqual([
      "2024-01-15T00:00:00.000Z",
      "2024-01-16T00:00:00.000Z",
      "2024-01-17T00:00:00.000Z",
      "2024-01-18T00:00:00.000Z",
      "2024-01-19T00:00:00.000Z",
    ]);
    for (const observation of second.observations) {
      const earlier = first.observations.find(
        (o) =>
          o.metricKey === observation.metricKey &&
          o.sourceTimestamp === observation.sourceTimestamp,
      );
      if (earlier) expect(observation.value).toBe(earlier.value);
    }
  });

  it("never asks for data older than 16 months", async () => {
    const api = fake();
    const now = clock();
    // The engine's backfill window (backfillDays), and a far older one.
    for (const days of [searchConsoleManifest.backfillDays!, 900]) {
      const { pages, observations } = await syncAll(api.runtime, {
        mode: "backfill",
        from: new Date(now - days * DAY_MS).toISOString(),
        to: new Date(now).toISOString(),
      });
      expect(pages.length).toBeLessThanOrEqual(100);
      const days0 = of(observations, "clicks").map((o) => o.sourceTimestamp);
      expect(days0[0]).toBe("2022-09-20T00:00:00.000Z");
    }
    const oldest = new Date(
      oldestAvailableDay(Date.parse(`${TODAY}T00:00:00.000Z`)),
    )
      .toISOString()
      .slice(0, 10);
    expect(oldest).toBe("2022-09-20");
    expect(api.queries.length).toBeGreaterThan(0);
    for (const query of api.queries) {
      expect(query.startDate >= oldest).toBe(true);
    }
  });

  it("clamps 16 months to the end of shorter months", () => {
    const at = (date: string) =>
      new Date(oldestAvailableDay(Date.parse(`${date}T00:00:00.000Z`)))
        .toISOString()
        .slice(0, 10);
    expect(at("2024-03-31")).toBe("2022-11-30");
    expect(at("2024-06-30")).toBe("2023-02-28");
    expect(at("2024-01-01")).toBe("2022-09-01");
  });

  it("keeps a day's breakdown to the configured rows, highest clicks first", async () => {
    const api = fake({ pageCount: 3_000 });
    const { observations } = await syncAll(
      api.runtime,
      {
        mode: "incremental",
        from: "2024-01-16T00:00:00.000Z",
        to: "2024-01-17T00:00:00.000Z",
      },
      context({ siteUrl: SITE, dimensions: "page", rowLimit: 2_600 }),
    );
    const breakdown = api.queries.filter((query) =>
      query.dimensions.includes("page"),
    );
    expect(breakdown.map((query) => [query.startRow, query.rowLimit])).toEqual([
      [0, PAGE_ROWS],
      [PAGE_ROWS, 2_600 - PAGE_ROWS],
    ]);
    const clicks = of(observations, "breakdown_clicks");
    expect(clicks).toHaveLength(2_600);
    const values = clicks.map((o) => o.value);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(new Set(clicks.map((o) => o.dimensions.page)).size).toBe(2_600);
  });

  it("stops paging when a day has fewer rows than the limit", async () => {
    const api = fake({ pageCount: 3_000 });
    const { observations } = await syncAll(
      api.runtime,
      {
        mode: "incremental",
        from: "2024-01-16T00:00:00.000Z",
        to: "2024-01-17T00:00:00.000Z",
      },
      context({
        siteUrl: SITE,
        dimensions: "page",
        rowLimit: MAX_ROWS_PER_DAY,
      }),
    );
    const breakdown = api.queries.filter((query) =>
      query.dimensions.includes("page"),
    );
    expect(breakdown.map((query) => [query.startRow, query.rowLimit])).toEqual([
      [0, PAGE_ROWS],
      [PAGE_ROWS, PAGE_ROWS],
    ]);
    expect(of(observations, "breakdown_clicks")).toHaveLength(3_000);
  });

  it("queries at most two dimensions besides date and 5,000 rows a day", async () => {
    const api = fake();
    await syncAll(
      api.runtime,
      {
        mode: "backfill",
        from: "2023-12-01T00:00:00.000Z",
        to: "2024-01-20T12:00:00.000Z",
      },
      context({ siteUrl: SITE, dimensions: "query,country", rowLimit: 5_000 }),
    );
    const breakdowns = api.queries.filter(
      (query) =>
        !query.dimensions.includes("date") && query.dimensions.length > 0,
    );
    expect(breakdowns.length).toBeGreaterThan(0);
    for (const query of api.queries) {
      expect(
        query.dimensions.filter((dimension) => dimension !== "date").length,
      ).toBeLessThanOrEqual(2);
    }
    for (const query of breakdowns) {
      // One day per breakdown query, never more than the cap.
      expect(query.startDate).toBe(query.endDate);
      expect(query.startRow + query.rowLimit).toBeLessThanOrEqual(5_000);
      expect(query.dimensions).toEqual(["query", "country"]);
    }
  });

  it("rejects a breakdown with three dimensions or more than 5,000 rows", async () => {
    expect(parseConfig({ dimensions: "page,query,country" })).toEqual({
      ok: false,
      message: expect.stringMatching(/at most 2 dimensions/),
    });
    expect(parseConfig({ rowLimit: 5_001 })).toEqual({
      ok: false,
      message: expect.stringMatching(/1 to 5000/),
    });
    expect(parseConfig({ dimensions: "page,pages" }).ok).toBe(false);
    expect(parseConfig({ dimensions: "page,page" }).ok).toBe(false);
    expect(parseConfig({ rowLimit: 0 }).ok).toBe(false);
    expect(parseConfig({ rowLimit: 2.5 }).ok).toBe(false);
    expect(parseConfig({ siteUrl: SITE, dimensions: "device,query" })).toEqual({
      ok: true,
      config: {
        siteUrl: SITE,
        dimensions: ["device", "query"],
        rowLimit: 1000,
      },
    });

    const api = fake();
    const three = context({ siteUrl: SITE, dimensions: "page,query,device" });
    await expect(connector().check(three, api.runtime)).resolves.toEqual({
      ok: false,
      message: expect.stringMatching(/at most 2 dimensions/),
    });
    await expect(
      connector().sync(
        three,
        {
          mode: "incremental",
          from: "2024-01-10T00:00:00.000Z",
          to: "2024-01-20T00:00:00.000Z",
        },
        api.runtime,
      ),
    ).rejects.toThrow(/at most 2 dimensions/);
    const many = context({ siteUrl: SITE, rowLimit: 10_000 });
    await expect(connector().check(many, api.runtime)).resolves.toMatchObject({
      ok: false,
    });
    expect(api.requests).toHaveLength(0);
  });

  it("declares limits the API's config validation enforces", () => {
    const properties = searchConsoleManifest.configSchema.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(properties.rowLimit).toMatchObject({ minimum: 1, maximum: 5_000 });
    const choices = properties.dimensions!.enum as string[];
    expect(choices).toHaveLength(1 + 4 + 6);
    for (const choice of choices) {
      expect(parseConfig({ dimensions: choice }).ok).toBe(true);
      expect(choice.split(",").length).toBeLessThanOrEqual(2);
    }
  });

  it("keeps CTR and position out of sums across days and rows", () => {
    const byKey = new Map(
      searchConsoleManifest.metrics.map((metric) => [metric.key, metric]),
    );
    for (const key of ["ctr", "position"]) {
      const metric = byKey.get(`${PREFIX}.${key}`)!;
      expect(metric.kind).toBe("gauge");
      expect(metric.dimensions).toEqual(["resource"]);
      expect(metric.aggregations).not.toContain("sum");
      expect(metric.aggregations).not.toContain("avg");
    }
    // Breakdowns carry only additive values.
    for (const metric of searchConsoleManifest.metrics) {
      if (metric.key.includes(".breakdown_")) {
        expect(metric.kind).toBe("delta");
      }
    }
  });

  it("emits position sums that weight the average by impressions", async () => {
    const { observations } = await syncAll(
      fake().runtime,
      {
        mode: "incremental",
        from: "2024-01-01T00:00:00.000Z",
        to: "2024-01-08T00:00:00.000Z",
      },
      context({ siteUrl: SITE, dimensions: "device" }),
    );
    for (const prefix of ["", "breakdown_"]) {
      const impressions = of(observations, `${prefix}impressions`);
      const sums = of(observations, `${prefix}position_sum`);
      expect(sums).toHaveLength(impressions.length);
      for (const sum of sums) {
        const match = impressions.find(
          (o) =>
            o.sourceTimestamp === sum.sourceTimestamp &&
            JSON.stringify(o.dimensions) === JSON.stringify(sum.dimensions),
        )!;
        const average = sum.value / match.value;
        expect(average).toBeGreaterThanOrEqual(1);
        expect(average).toBeLessThan(42);
      }
    }
    const positions = of(observations, "position");
    const totals = of(observations, "position_sum");
    for (const position of positions) {
      const impressions = of(observations, "impressions").find(
        (o) => o.sourceTimestamp === position.sourceTimestamp,
      )!;
      const total = totals.find(
        (o) => o.sourceTimestamp === position.sourceTimestamp,
      )!;
      expect(total.value).toBeCloseTo(position.value * impressions.value, 6);
    }
  });

  it("emits only the totals without a breakdown", async () => {
    const api = fake();
    const { observations } = await syncAll(api.runtime, {
      mode: "incremental",
      from: "2024-01-01T00:00:00.000Z",
      to: "2024-01-08T00:00:00.000Z",
    });
    expect(new Set(observations.map((o) => o.metricKey))).toEqual(
      new Set(
        ["clicks", "impressions", "ctr", "position", "position_sum"].map(
          (key) => `${PREFIX}.${key}`,
        ),
      ),
    );
    // One query per weekly chunk.
    expect(api.queries).toHaveLength(1);
  });

  it("syncs nothing for a property outside the engine's resource selection", async () => {
    const api = fake();
    const result = await connector().sync(
      context(),
      {
        mode: "incremental",
        from: "2024-01-01T00:00:00.000Z",
        to: "2024-01-08T00:00:00.000Z",
        resources: ["sc-domain:example.org"],
      },
      api.runtime,
    );
    expect(result.observations).toEqual([]);
    expect(result.done).toBe(true);
    expect(api.requests).toHaveLength(0);
  });

  it("waits out rate limits and retries server errors", async () => {
    const waits: number[] = [];
    const api = fake({
      failures: [
        { status: 429, headers: { "retry-after": "2" } },
        { status: 503 },
        { status: 502 },
      ],
    });
    const result = await createSearchConsoleConnector({
      now: clock,
      sleep: async (ms) => {
        waits.push(ms);
      },
    }).discover(context(), api.runtime);
    expect(result).toHaveLength(3);
    expect(waits).toEqual([2000, 2000, 4000]);
  });

  it("hands a far rate-limit reset to the host, and gives up on persistent outages", async () => {
    const far = fake({
      failures: [{ status: 429, headers: { "retry-after": "3600" } }],
    });
    const error = await connector()
      .discover(context(), far.runtime)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as Error).message).toMatch(/quota is used up/);
    expect((error as RateLimitedError).retryAt).toBe(
      new Date(clock() + 3_600_000).toISOString(),
    );
    const down = fake({
      failures: Array.from({ length: 4 }, () => ({ status: 500 })),
    });
    await expect(connector().discover(context(), down.runtime)).rejects.toThrow(
      /not answering right now \(500\)/,
    );
  });
});

describe("search console connector check", () => {
  it("accepts a verified property the account can read", async () => {
    await expect(connector().check(context(), fake().runtime)).resolves.toEqual(
      { ok: true },
    );
    await expect(
      connector().check(
        context({ siteUrl: "sc-domain:example.org" }),
        fake().runtime,
      ),
    ).resolves.toEqual({ ok: true });
  });

  it("asks to reconnect when no access token is handed over", async () => {
    const api = fake();
    await expect(
      connector().check(context({ siteUrl: SITE }, {}), api.runtime),
    ).resolves.toEqual({
      ok: false,
      message: expect.stringMatching(/Reconnect Google/),
    });
    expect(api.requests).toHaveLength(0);
  });

  it("asks for a property while the connection is in setup", async () => {
    await expect(
      connector().check(context({}), fake().runtime),
    ).resolves.toEqual({
      ok: false,
      message: expect.stringMatching(/Choose a Search Console property/),
    });
  });

  it("fails for unverified, unknown and no longer readable properties", async () => {
    for (const siteUrl of [
      "https://unverified.example.com/",
      "https://unknown.example.com/",
    ]) {
      const result = await connector().check(
        context({ siteUrl }),
        fake().runtime,
      );
      expect(result).toEqual({
        ok: false,
        message: expect.stringContaining(`no verified access to ${siteUrl}`),
      });
    }
    const removed = await connector().check(
      context(),
      fake({ forbiddenSites: [SITE] }).runtime,
    );
    expect(removed).toEqual({
      ok: false,
      message: expect.stringMatching(/refused access/),
    });
  });

  it("throws (retryable) for a rejected token instead of failing the check", async () => {
    await expect(
      connector().check(
        context({ siteUrl: SITE }, { accessToken: "expired" }),
        fake().runtime,
      ),
    ).rejects.toMatchObject({ name: "AccessTokenRejectedError" });
  });
});

// ─── Freshness (ADR 0025) ──────────────────────────────────────────────────

describe("search console freshness", () => {
  it("reports the newest final day per property, without a next expected time", async () => {
    const { pages } = await syncAll(fake().runtime, {
      mode: "backfill",
      from: "2023-12-20T08:00:00.000Z",
      to: "2024-01-20T12:00:00.000Z",
    });
    const done = pages.at(-1)!;
    expectValidFreshness(searchConsoleManifest, done);
    // Final data trails today (20 January) by three days.
    // One connection reads one property: a connection entry.
    expect(done.freshness).toEqual([
      { stream: PERFORMANCE_STREAM, dataThrough: "2024-01-17" },
    ]);
    expect(
      pages.slice(0, -1).every((page) => page.freshness === undefined),
    ).toBe(true);
  });

  it("keeps the newest final day of an earlier page when the last page has none", async () => {
    // Tuesday 23 January: the last weekly page (22–23) has no final day.
    const today = "2024-01-23";
    const { pages } = await syncAll(
      fake({ today }).runtime,
      {
        mode: "incremental",
        from: "2024-01-18T00:00:00.000Z",
        to: `${today}T12:00:00.000Z`,
      },
      context(),
      () => Date.parse(`${today}T12:00:00.000Z`),
    );
    expect(pages).toHaveLength(2);
    expect(freshnessEntry(pages[1]!, PERFORMANCE_STREAM)).toEqual({
      stream: PERFORMANCE_STREAM,
      dataThrough: "2024-01-20",
    });
  });

  it("claims no day when the run read no final data", async () => {
    const today = "2024-01-23";
    const { pages } = await syncAll(
      fake({ today }).runtime,
      {
        mode: "incremental",
        from: "2024-01-22T00:00:00.000Z",
        to: `${today}T12:00:00.000Z`,
      },
      context(),
      () => Date.parse(`${today}T12:00:00.000Z`),
    );
    expect(pages.at(-1)).toMatchObject({ done: true });
    expect(pages.at(-1)!.freshness).toBeUndefined();
  });

  it("never fails a sync for a URL-prefix property longer than a freshness resource", async () => {
    const long = `https://www.example.com/${"section/".repeat(30)}`;
    expect(long.length).toBeGreaterThan(200);
    const { pages } = await syncAll(
      fake({ sites: [{ siteUrl: long, permissionLevel: "siteOwner" }] })
        .runtime,
      {
        mode: "incremental",
        from: "2024-01-10T00:00:00.000Z",
        to: "2024-01-20T12:00:00.000Z",
      },
      context({ siteUrl: long }),
    );
    const done = pages.at(-1)!;
    expectValidFreshness(searchConsoleManifest, done);
    expect(done.freshness).toEqual([
      { stream: PERFORMANCE_STREAM, dataThrough: "2024-01-17" },
    ]);
  });

  it("reports nothing for a property outside the selection", async () => {
    const result = await connector().sync(
      context(),
      {
        mode: "incremental",
        from: "2024-01-10T00:00:00.000Z",
        to: "2024-01-20T12:00:00.000Z",
        resources: ["sc-domain:other.example"],
      },
      fake().runtime,
    );
    expect(result.freshness).toBeUndefined();
  });
});

describe("quota resets (#781)", () => {
  const quotaExceeded = {
    error: {
      code: 403,
      message: "Quota exceeded.",
      errors: [
        {
          message: "Quota exceeded.",
          domain: "usageLimits",
          reason: "quotaExceeded",
        },
      ],
    },
  };
  const at = Date.parse("2024-12-30T18:30:00.000Z");

  it("waits 15 minutes for 'quota exceeded' (it may be the 10-minute load quota), not until midnight", async () => {
    const error = await createSearchConsoleConnector({ now: () => at })
      .discover(
        context(),
        recordedRuntime(() => reply(403, quotaExceeded)),
      )
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(
      new Date(at + QUOTA_EXCEEDED_WAIT_MS).toISOString(),
    );
  });

  it("follows a Retry-After on 'quota exceeded'", async () => {
    const error = await createSearchConsoleConnector({ now: () => at })
      .discover(
        context(),
        recordedRuntime(() =>
          reply(403, quotaExceeded, { "retry-after": "3600" }),
        ),
      )
      .catch((caught: unknown) => caught);
    expect((error as RateLimitedError).retryAt).toBe(
      new Date(at + 3_600_000).toISOString(),
    );
  });

  it("finds the next midnight in Los Angeles, on the daylight-saving days too", () => {
    // An ordinary winter day (PST, UTC-8).
    expect(
      new Date(nextPacificMidnight(Date.parse("2024-12-30T18:30:00.000Z"))),
    ).toEqual(new Date("2024-12-31T08:00:00.000Z"));
    // 2026-03-08, 01:00 PST: the clocks spring forward at 02:00, so the
    // day has 23 hours and the next midnight is PDT (UTC-7).
    expect(
      new Date(nextPacificMidnight(Date.parse("2026-03-08T09:00:00.000Z"))),
    ).toEqual(new Date("2026-03-09T07:00:00.000Z"));
    // 2026-11-01, 00:30 PDT: the clocks fall back at 02:00, so the day has
    // 25 hours and the next midnight is PST (UTC-8).
    expect(
      new Date(nextPacificMidnight(Date.parse("2026-11-01T07:30:00.000Z"))),
    ).toEqual(new Date("2026-11-02T08:00:00.000Z"));
    // A minute before midnight: the one a minute later.
    expect(
      new Date(nextPacificMidnight(Date.parse("2026-11-02T07:59:00.000Z"))),
    ).toEqual(new Date("2026-11-02T08:00:00.000Z"));
    // Exactly at midnight: the next day's.
    expect(
      new Date(nextPacificMidnight(Date.parse("2026-11-02T08:00:00.000Z"))),
    ).toEqual(new Date("2026-11-03T08:00:00.000Z"));
  });
});
