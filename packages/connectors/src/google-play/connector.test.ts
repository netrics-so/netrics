import { describe, expect, it } from "vitest";
import {
  assertManifestCompatible,
  resourceIconsResultSchema,
  syncResultSchema,
  validateDatasetPage,
  type ConnectionContext,
  type SyncRequest,
  type SyncResult,
} from "@netrics/connector-sdk";

import {
  bucketName,
  manualPackages,
  STORAGE_SCOPE,
  REPORTING_SCOPE,
} from "./api.js";
import { createGooglePlayConnector, googlePlayManifest } from "./index.js";
import { listingFacts, listingSnapshot } from "./ratings.js";
import { REPORT_READER } from "./sync.js";
import {
  ALPHA,
  BETA,
  fakePlay,
  TEST_BUCKET,
  TEST_NOW,
} from "./test-helpers.js";

const context: ConnectionContext = {
  connectionId: "play-test",
  credentials: { accessToken: "synthetic-access-token" },
  config: {
    reportBucket: `gs://${TEST_BUCKET}/stats/installs/`,
    ratingStorefront: "DE",
    ratingLanguage: "de",
  },
};
const request: SyncRequest = {
  mode: "backfill",
  from: "2026-10-01T00:00:00.000Z",
  to: new Date(TEST_NOW).toISOString(),
  resources: [ALPHA, BETA],
};
async function runAll(
  fake: ReturnType<typeof fakePlay>,
  config = context.config,
  selected: string[] | null = request.resources!,
  extra: Partial<SyncRequest> = {},
) {
  const connector = createGooglePlayConnector({ now: () => TEST_NOW });
  const pages: SyncResult[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const result = syncResultSchema.parse(
      await connector.sync(
        { ...context, config },
        { ...request, ...extra, resources: selected ?? undefined, cursor },
        fake.runtime,
      ),
    );
    for (const dataset of result.datasetPages ?? [])
      validateDatasetPage(
        googlePlayManifest.datasets!.find(
          (definition) => definition.key === dataset.datasetKey,
        )!,
        dataset,
      );
    pages.push(result);
    if (result.done) return pages;
    expect(result.nextCursor).toBeTruthy();
    expect(result.nextCursor).not.toBe(cursor);
    cursor = result.nextCursor;
  }
  throw new Error("Fixture sync did not finish");
}

describe("Google Play account connector", () => {
  it("never shares private console titles between connections or account previews", async () => {
    const connector = createGooglePlayConnector(),
      first = fakePlay(),
      second = fakePlay();
    first.apps.set(ALPHA, "Private unreleased title");
    expect(
      (await connector.discover(context, first.runtime)).find(
        (resource) => resource.id === ALPHA,
      )?.name,
    ).toBe("Private unreleased title");
    second.privateStatus.set("apps", 403);
    const other = await connector.discover(
      { ...context, connectionId: "different-tenant" },
      second.runtime,
    );
    expect(other.find((resource) => resource.id === ALPHA)?.name).toBe(ALPHA);
  });
  it("declares model-ready datasets and host-managed read-only Google authorization", () => {
    expect(() => assertManifestCompatible(googlePlayManifest)).not.toThrow();
    expect(googlePlayManifest.metrics).toEqual([]);
    expect(googlePlayManifest.datasets!.map((dataset) => dataset.key)).toEqual([
      "install_rows",
      "earning_rows",
      "store_ratings",
      "rating_rows",
      "report_status",
    ]);
    expect(googlePlayManifest.authStrategies).toEqual([
      {
        strategy: "oauth2",
        provider: "google",
        scopes: [STORAGE_SCOPE, REPORTING_SCOPE],
      },
    ]);
    expect(
      googlePlayManifest.datasets!.every(
        (dataset) => dataset.retentionDays === null,
      ),
    ).toBe(true);
    expect(
      bucketName({ reportBucket: `gs://${TEST_BUCKET}/stats/installs/` }),
    ).toBe(TEST_BUCKET);
    expect(
      bucketName({ reportBucket: "gs://pubsite_prod_0123456789/stats/" }),
    ).toBe("pubsite_prod_0123456789");
    for (const invalid of [
      "https://example.com/",
      "some-other-bucket",
      "gs://pubsite_prod_rev_x?token=bad",
    ])
      expect(() => bucketName({ reportBucket: invalid })).toThrow("report URI");
    expect(
      manualPackages({ packageNames: `${ALPHA}, ${BETA}\n${ALPHA}` }),
    ).toEqual([ALPHA, BETA]);
    expect(() =>
      manualPackages({ packageNames: "https://evil.example" }),
    ).toThrow("package names");
  });
  it("checks report access independently and explains partial permission without leaking provider diagnostics", async () => {
    const fake = fakePlay(),
      connector = createGooglePlayConnector();
    expect(await connector.check(context, fake.runtime)).toEqual({ ok: true });
    fake.privateStatus.set("earnings/", 403);
    expect(await connector.check(context, fake.runtime)).toMatchObject({
      ok: true,
      message: expect.stringContaining("financial data access"),
    });
    fake.privateStatus.set("stats/installs/", 403);
    const refused = await connector.check(context, fake.runtime);
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).not.toContain(
      "private provider diagnostic",
    );
    expect(
      await connector.check({ ...context, config: {} }, fake.runtime),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("report URI"),
    });
  });
  it("judges the check by the reports that are on when earnings are turned off (#964 review)", async () => {
    const fake = fakePlay(),
      connector = createGooglePlayConnector();
    const earningsOff = {
      ...fake.runtime,
      datasets: ["install_rows", "report_status"],
    };
    // Installs readable: connected, with nothing said about earnings.
    expect(await connector.check(context, earningsOff)).toEqual({ ok: true });
    // Installs refused: nothing that is on passed, so it is refused and
    // never "connected for earnings", which it did not probe.
    fake.privateStatus.set("stats/installs/", 403);
    const refused = await connector.check(context, earningsOff);
    expect(refused).toMatchObject({
      ok: false,
      message: expect.stringContaining("install reports"),
    });
    expect(
      fake.calls.some((call) =>
        decodeURIComponent(call.url.toString()).includes("earnings/"),
      ),
    ).toBe(false);
  });
  it("discovers named apps across pages, includes manually named new apps and falls back to report IDs", async () => {
    const fake = fakePlay({ pageSize: 1 }),
      connector = createGooglePlayConnector();
    const resources = await connector.discover(
      {
        ...context,
        config: { ...context.config, packageNames: "com.example.new" },
      },
      fake.runtime,
    );
    expect(resources.map((resource) => [resource.id, resource.name])).toEqual([
      [ALPHA, "Alpha Notes"],
      [BETA, "Beta Tracker"],
      ["com.example.new", "com.example.new"],
    ]);
    expect(
      fake.calls.filter(
        (call) => call.url.hostname === "playdeveloperreporting.googleapis.com",
      ),
    ).toHaveLength(2);
    fake.privateStatus.set("apps", 403);
    const fallback = await createGooglePlayConnector().discover(
      context,
      fake.runtime,
    );
    expect(fallback.map((resource) => resource.id)).toEqual([ALPHA, BETA]);
  });
  it("keeps signed credentials on private hosts and returns safe public artwork", async () => {
    const fake = fakePlay(),
      connector = createGooglePlayConnector({ now: () => TEST_NOW });
    await connector.sync(context, request, fake.runtime);
    const icons = resourceIconsResultSchema.parse(
      await connector.resourceIcons!(
        context,
        { resources: [{ id: ALPHA }] },
        fake.runtime,
      ),
    );
    expect(icons.icons[0]).toMatchObject({
      resourceId: ALPHA,
      contentType: "image/png",
      data: Buffer.from(fake.png).toString("base64"),
    });
    expect(
      fake.calls
        .filter((call) =>
          ["play.google.com", "play-lh.googleusercontent.com"].includes(
            call.url.hostname,
          ),
        )
        .every((call) => call.init?.headers?.authorization === undefined),
    ).toBe(true);
  });
  it("never requests the store listing for icons when store_ratings is off, even with a cold cache (#1023)", async () => {
    const fake = fakePlay(),
      connector = createGooglePlayConnector({ now: () => TEST_NOW });
    const runtime = {
      ...fake.runtime,
      datasets: googlePlayManifest
        .datasets!.map((dataset) => dataset.key)
        .filter((key) => key !== "store_ratings"),
    };
    const cold = resourceIconsResultSchema.parse(
      await connector.resourceIcons!(
        context,
        { resources: [{ id: ALPHA }, { id: BETA }] },
        runtime,
      ),
    );
    expect(cold.icons).toEqual([]);
    expect(fake.calls).toEqual([]);
  });
});

describe("public listing scope and availability", () => {
  it("names Play Console rating reports as the rating source and the listing for name and artwork, in both languages", () => {
    const config = googlePlayManifest.configSchema.properties as Record<
      string,
      { description: string }
    >;
    const de = googlePlayManifest.translations!.de!;
    expect(config.ratingStorefront!.description).toContain(
      "public Play Store listing",
    );
    expect(config.ratingStorefront!.description).toContain(
      "The rating comes from Play Console rating reports",
    );
    expect(googlePlayManifest.description).toContain(
      "rating from Play Console rating reports",
    );
    expect(de.config!.ratingStorefront!.description).toContain(
      "öffentlichen Play-Store-Eintrag",
    );
    expect(de.config!.ratingStorefront!.description).toContain(
      "Die Bewertung kommt aus den Bewertungsberichten der Play Console",
    );
    expect(de.description).toContain("Bewertungsberichten der Play Console");
  });

  it("keeps country, language and form factor explicit; zero ratings remain distinct from a missing listing", async () => {
    const fake = fakePlay();
    const first = await listingSnapshot(
      fake.runtime,
      ALPHA,
      { country: "DE", locale: "de" },
      request.to,
    );
    expect(first.record?.values).toMatchObject({
      app_id: ALPHA,
      storefront: "DE",
      locale: "de",
      form_factor: "store_default",
      rating: "4.25",
      rating_count: 123456,
      availability: "available",
    });
    const none = await listingSnapshot(
      fake.runtime,
      BETA,
      { country: "DE", locale: "de" },
      request.to,
    );
    expect(none.record?.values).toMatchObject({
      rating: null,
      rating_count: 0,
      availability: "unrated",
    });
    const missing = await listingSnapshot(
      fake.runtime,
      "com.example.missing",
      { country: "DE", locale: "de" },
      request.to,
    );
    expect(missing.record?.values).toMatchObject({
      rating: null,
      rating_count: null,
      availability: "not_listed",
    });
    expect(
      fake.calls.every(
        (call) =>
          call.url.searchParams.get("gl") === "DE" &&
          call.url.searchParams.get("hl") === "de",
      ),
    ).toBe(true);
  });
  it("rejects unrelated or ambiguous JSON-LD and records blocked/malformed pages as unavailable", async () => {
    const body = {
      "@type": "SoftwareApplication",
      url: `https://play.google.com/store/apps/details?id=${BETA}`,
      aggregateRating: { ratingValue: "5", ratingCount: "10" },
    };
    const html = `<script type="application/ld+json">${JSON.stringify(body)}</script>`;
    expect(listingFacts(html, ALPHA)).toBeUndefined();
    expect(listingFacts(html + html, BETA)).toBeUndefined();
    const fake = fakePlay();
    // A failed lookup records nothing: under the upsert key (app, scope,
    // day) a record would replace the day's earlier good snapshot.
    const snapshot = () =>
      listingSnapshot(
        fake.runtime,
        ALPHA,
        { country: "US", locale: "en" },
        request.to,
      );
    fake.publicStatus.set(ALPHA, 429);
    expect(await snapshot()).toEqual({});
    fake.publicStatus.delete(ALPHA);
    fake.publicFacts.set(ALPHA, { malformed: true });
    expect(await snapshot()).toEqual({});
    fake.publicFacts.delete(ALPHA);
    const failing = {
      ...fake.runtime,
      fetch: () => Promise.reject(new Error("sensitive provider text")),
    };
    expect(
      await listingSnapshot(
        failing,
        ALPHA,
        { country: "US", locale: "en" },
        request.to,
      ),
    ).toEqual({});
    // A missing listing is a fact, not a failure.
    fake.apps.delete(ALPHA);
    expect((await snapshot()).record?.values).toMatchObject({
      availability: "not_listed",
      rating: null,
      rating_count: null,
    });
  });
});

describe("complete report ingestion", () => {
  it("publishes ratings first, preserves exact source lines and reports missing months without zero data", async () => {
    const fake = fakePlay();
    const pages = await runAll(fake);
    expect(pages[0]?.datasetPages?.[0]?.datasetKey).toBe("store_ratings");
    const all = pages.flatMap((page) => page.datasetPages ?? []);
    const installs = all
      .filter((page) => page.datasetKey === "install_rows")
      .flatMap((page) => page.records);
    expect(installs).toHaveLength(4);
    expect(
      installs
        .filter((row) => row.values.app_id === ALPHA)
        .map((row) => row.values.daily_user_installs),
    ).toEqual(["10", "0", null]);
    const earnings = all
      .filter((page) => page.datasetKey === "earning_rows")
      .flatMap((page) => page.records);
    expect(earnings).toHaveLength(8);
    expect(earnings.some((row) => row.values.merchant_amount === "0.25")).toBe(
      true,
    );
    expect(earnings.some((row) => row.values.app_id === "__unmapped")).toBe(
      false,
    );
    const status = all
      .filter((page) => page.datasetKey === "report_status")
      .flatMap((page) => page.records.map((row) => row.values));
    const reports = status.filter((row) => row.report_type !== "ratings");
    expect(
      reports.filter((row) => row.availability === "not_published"),
    ).toHaveLength(4);
    expect(
      reports.filter((row) => row.availability === "available"),
    ).toHaveLength(4);
    // Without rating reports, each app and recent month says so (no zero rating).
    expect(
      status
        .filter((row) => row.report_type === "ratings")
        .map((row) => row.availability),
    ).toEqual(Array(4).fill("not_published"));
    expect(all.some((page) => page.datasetKey === "rating_rows")).toBe(false);
    expect(
      all
        .filter((page) =>
          ["install_rows", "earning_rows"].includes(page.datasetKey),
        )
        .every((page) => page.window?.from === "2026-10-01"),
    ).toBe(true);
    expect(pages.at(-1)).toMatchObject({
      done: true,
      nextCursor: `google-play-done:${REPORT_READER}:${request.to}`,
    });
    expect(JSON.stringify(pages)).not.toContain("synthetic-access-token");
  });
  it("isolates financial permission failures while installs continue and retains account adjustments only at account scope", async () => {
    const fake = fakePlay();
    fake.privateStatus.set("earnings/", 403);
    const pages = await runAll(fake);
    expect(
      pages
        .flatMap((page) => page.datasetPages ?? [])
        .some((page) => page.datasetKey === "install_rows"),
    ).toBe(true);
    expect(
      pages
        .flatMap((page) => page.datasetPages ?? [])
        .some((page) => page.datasetKey === "earning_rows"),
    ).toBe(false);
    expect(
      pages
        .flatMap((page) => page.datasetPages ?? [])
        .filter((page) => page.datasetKey === "report_status")
        .some(
          (page) =>
            page.records[0]?.values.availability === "permission_missing",
        ),
    ).toBe(true);
    const account = await runAll(fakePlay(), context.config, null);
    expect(
      account
        .flatMap((page) => page.datasetPages ?? [])
        .filter((page) => page.datasetKey === "earning_rows")
        .flatMap((page) => page.records)
        .some((row) => row.values.app_id === "__unmapped"),
    ).toBe(true);
  });
  it("leaves corrupted report partitions unpublished while continuing independent data", async () => {
    const fake = fakePlay();
    fake.put(
      "earnings/earnings_202610.zip",
      new TextEncoder().encode("invalid zip"),
    );
    const pages = await runAll(fake);
    expect(
      pages
        .flatMap((page) => page.datasetPages ?? [])
        .filter((page) => page.datasetKey === "earning_rows"),
    ).toHaveLength(0);
    expect(
      pages
        .flatMap((page) => page.datasetPages ?? [])
        .filter((page) => page.datasetKey === "report_status")
        .some(
          (page) => page.records[0]?.values.availability === "invalid_report",
        ),
    ).toBe(true);
  });
  it("reads no earnings, rating reports or listing turned off on the connection (#964)", async () => {
    expect(googlePlayManifest.optionalDatasets).toEqual([
      "earning_rows",
      "rating_rows",
      "store_ratings",
    ]);
    const fake = fakePlay();
    const pages = await runAll(fake, context.config, request.resources!, {
      datasets: ["install_rows", "report_status"],
    });
    const urls = fake.calls.map((call) => call.url.href);
    expect(urls.some((url) => url.includes("earnings"))).toBe(false);
    expect(urls.some((url) => url.includes("stats%2Fratings"))).toBe(false);
    expect(urls.some((url) => url.includes("stats/ratings"))).toBe(false);
    expect(fake.calls.some((call) => call.url.host === "play.google.com")).toBe(
      false,
    );
    const all = pages.flatMap((page) => page.datasetPages ?? []);
    expect(new Set(all.map((page) => page.datasetKey))).toEqual(
      new Set(["install_rows", "report_status"]),
    );
    expect(
      all
        .filter((page) => page.datasetKey === "report_status")
        .flatMap((page) => page.records.map((row) => row.values.report_type)),
    ).not.toContain("earnings");
    expect(pages.at(-1)).toMatchObject({ done: true, receivedDatasets: [] });
    expect(
      (pages.at(-1)!.freshness ?? []).map((entry) => entry.stream),
    ).not.toContain("earnings");
  });
  it("moves a run resumed in a report turned off since on to the next one (#964)", async () => {
    const connector = createGooglePlayConnector({ now: () => TEST_NOW });
    // Read until the run is inside the earnings report: its first app's
    // rows are read, the second app's are next.
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      const result = await connector.sync(
        context,
        { ...request, cursor },
        fakePlay().runtime,
      );
      cursor = result.nextCursor;
      if (
        (result.datasetPages ?? []).some((p) => p.datasetKey === "earning_rows")
      )
        break;
    }
    const resumed = JSON.parse(
      Buffer.from(
        cursor!.slice("google-play-data:".length),
        "base64url",
      ).toString("utf8"),
    ) as { task?: { kind: string } };
    expect(resumed.task?.kind).toBe("earnings");
    const fake = fakePlay();
    const rest: SyncResult[] = [];
    for (let page = 0; page < 100; page++) {
      const result = syncResultSchema.parse(
        await connector.sync(
          context,
          { ...request, cursor, datasets: ["install_rows", "report_status"] },
          fake.runtime,
        ),
      );
      rest.push(result);
      if (result.done) break;
      cursor = result.nextCursor;
    }
    expect(rest.at(-1)?.done).toBe(true);
    expect(
      rest.some((result) =>
        (result.datasetPages ?? []).some(
          (p) => p.datasetKey === "earning_rows",
        ),
      ),
    ).toBe(false);
    expect(fake.calls.some((call) => call.url.href.includes("earnings"))).toBe(
      false,
    );
  });
  it("does not access any provider when no apps are selected", async () => {
    const fake = fakePlay();
    const result = await createGooglePlayConnector({
      now: () => TEST_NOW,
    }).sync(context, { ...request, resources: [] }, fake.runtime);
    expect(result).toMatchObject({ observations: [], done: true });
    expect(fake.calls).toHaveLength(0);
  });
});
