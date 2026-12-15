import { expect, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";
// API: the API itself, as screens reach it (not through the web app).
import { API, ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";

/**
 * Screen pairing in the journeys (#1250). The server allows 10 pairings per
 * address in 10 minutes (PAIRING_RATE_LIMIT, apps/server/src/devices), and
 * counts them in `device_pairings` by `created_at`. Every journey pairs from
 * the same address, so pairings left in that window refuse the next ones
 * with `too_many_requests`: in a second run on the same database within ten
 * minutes, mostly in the second language. Each journey that pairs a screen
 * therefore dates its pairings back out of the window once they have done
 * their job, as the visual seed does (e2e/visual/build-seed.ts). Only
 * `created_at` moves: a pairing's expiry, which the server prunes by, stays.
 * The limit itself is proven by the server's own tests.
 *
 * Written as the owner through ownerUrl(), as every seed helper writes (the
 * servers' database, never another one), and only to the rows this journey
 * created, by id. Not throwawayOwnerUrl(): CI's database is named `netrics`.
 */
export async function releasePairings(ids: Iterable<string>): Promise<void> {
  const list = [...new Set(ids)];
  if (list.length === 0) return;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update device_pairings
      set created_at = created_at - interval '1 day'
      where id in ${sql(list)}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * releasePairings from a `finally`: never throws, so it cannot replace the
 * journey's own error or skip what follows it (closing a context). A
 * failure is recorded as a soft expectation: the journey fails with it,
 * and its own error, if any, is reported too (listed after this one, as
 * Playwright records a thrown error when the test ends).
 */
async function releaseReported(ids: Iterable<string>): Promise<void> {
  try {
    await releasePairings(ids);
  } catch (error) {
    // A refused connection is an AggregateError with an empty message.
    const causes = error instanceof AggregateError ? error.errors : [error];
    const reason = causes
      .map((cause) => (cause instanceof Error ? cause.message : String(cause)))
      .join("; ");
    expect
      .soft(
        reason,
        "cleanup only: dating the screen pairings back failed (support/pairing.ts); an error after this one is the journey's own",
      )
      .toBe("");
  }
}

/**
 * The pairings a browser screen (`/kiosk`) starts in `context`, recorded as
 * the API answers them; `release()` dates them back (releasePairings).
 * Call it in a `finally` before the context closes, so a failed journey
 * gives its pairing back too. It never throws (releaseReported).
 */
export function watchPairings(context: BrowserContext): {
  release: () => Promise<void>;
} {
  const ids = new Set<string>();
  const reads: Promise<void>[] = [];
  context.on("response", (response) => {
    const request = response.request();
    if (
      request.method() !== "POST" ||
      new URL(response.url()).pathname !== "/v1/device/pairings" ||
      response.status() !== 200
    )
      return;
    reads.push(
      response.json().then(
        (body: { pairingId?: unknown }) => {
          if (typeof body.pairingId === "string") ids.add(body.pairingId);
        },
        // A body the closing context no longer holds: nothing to record.
        () => {},
      ),
    );
  });
  return {
    async release() {
      await Promise.all(reads);
      await releaseReported(ids);
    },
  };
}

/**
 * A screen paired the way the TV app pairs (code, approve, poll), showing
 * `dashboardId`; the pairing is dated back once the screen holds its
 * credentials (releasePairings). Answers a reader of the dashboard the
 * screen is served.
 */
export async function pairScreen(
  page: Page,
  workspaceId: string,
  input: { name: string; dashboardId: string },
): Promise<() => Promise<string | null>> {
  const created = await page.request.post(`${API}/v1/device/pairings`, {
    data: { platform: { os: "tvos", osVersion: "27.0" } },
  });
  expect(created.status(), await created.text()).toBe(200);
  const pairing = (await created.json()) as {
    pairingId: string;
    code: string;
    pollSecret: string;
  };
  let credentials: { accessToken: string };
  try {
    const approved = await page.request.post(
      `/v1/workspaces/${workspaceId}/devices/approve`,
      {
        headers: { origin: ORIGIN },
        data: {
          code: pairing.code,
          name: input.name,
          dashboardId: input.dashboardId,
        },
      },
    );
    expect(approved.status(), await approved.text()).toBe(200);
    const polled = await page.request.post(`${API}/v1/device/pairings/poll`, {
      data: { pairingId: pairing.pairingId, pollSecret: pairing.pollSecret },
    });
    expect(polled.status(), await polled.text()).toBe(200);
    ({ credentials } = (await polled.json()) as {
      credentials: { accessToken: string };
    });
  } finally {
    await releaseReported([pairing.pairingId]);
  }
  return async () => {
    const response = await page.request.get(
      `${API}/v1/device/dashboard?schema=3`,
      { headers: { authorization: `Bearer ${credentials.accessToken}` } },
    );
    expect(response.status(), await response.text()).toBe(200);
    const body = (await response.json()) as {
      dashboard: { id: string } | null;
    };
    return body.dashboard?.id ?? null;
  };
}
