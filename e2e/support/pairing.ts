import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import postgres from "postgres";
import { screensDe } from "../../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../../apps/web/src/messages/screens/en.ts";
import { workspaceDe } from "../../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
// API: the API itself, as screens reach it (not through the web app).
import { API, ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";
import { choose } from "./select.ts";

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

/** The pairing form's words in `locale` (the `workspace` catalog). */
export function pairingLabels(locale: Locale) {
  return (locale === "de" ? workspaceDe : workspaceEn).devices
    .pairing as typeof workspaceEn.devices.pairing;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Fills the pairing form in `scope` (the flyout, or the approval page's
 * main) by its labels: the code, the dashboard by its visible name (null:
 * "No dashboard"; left out: the one it starts on) and the name.
 */
async function fillPairing(
  scope: Page | Locator,
  locale: Locale,
  options: { code?: string; dashboardName?: string | null; name?: string },
): Promise<void> {
  const t = pairingLabels(locale);
  if (options.code !== undefined)
    await scope.getByLabel(t.code, { exact: true }).fill(options.code);
  if (options.dashboardName !== undefined)
    await choose(
      scope.getByRole("combobox", { name: t.show, exact: true }),
      options.dashboardName ?? t.noDashboard,
    );
  if (options.name !== undefined) {
    // The form looks a complete code up and puts the platform's name
    // ("Apple TV") into a Name nobody typed in, and shows it as the
    // field's placeholder. Typed before that answer, a suggestion that
    // lands while the fill runs (the field selected, the text not yet
    // inserted) stays in front of it: "Apple TVLobby TV" (#1392). So the
    // name is typed once the suggestion is in, as a person sees it.
    const name = scope.getByLabel(t.name, { exact: true });
    await expect(name).toHaveAttribute("placeholder", /\S/);
    await name.fill(options.name);
  }
}

/**
 * Pairs a screen on /devices/approve?code=, the page a TV's QR code
 * opens (spec "Pair a screen"): fills the form by its labels (the code
 * comes from the URL), submits and waits for the done state. For a
 * person who can pair in one workspace (the journeys' own).
 */
export async function approvePairing(
  page: Page,
  locale: Locale,
  options: { code: string; dashboardName?: string | null; name?: string },
): Promise<void> {
  const t = pairingLabels(locale);
  await page.goto(`/devices/approve?code=${encodeURIComponent(options.code)}`);
  const pair = page.getByRole("button", { name: t.pair, exact: true });
  await hydrated(pair);
  await fillPairing(page, locale, {
    ...(options.dashboardName !== undefined
      ? { dashboardName: options.dashboardName }
      : {}),
    ...(options.name !== undefined ? { name: options.name } : {}),
  });
  await pair.click();
  const title = t.approve.doneTitle;
  await expect(
    page.getByRole("status").filter({
      hasText: options.name
        ? title.replace("{name}", options.name)
        : new RegExp(escape(title).replace("\\{name\\}", ".+")),
    }),
  ).toBeVisible();
}

/**
 * Pairs a screen from Screens (…/screens?pair=1, the flyout): fills the
 * form by its labels, submits and waits for the flyout to close and the
 * new screen's row (by `name`) to be in the table.
 */
export async function pairInWorkspace(
  page: Page,
  locale: Locale,
  options: {
    workspaceId: string;
    code: string;
    dashboardName?: string | null;
    name?: string;
  },
): Promise<void> {
  const t = pairingLabels(locale);
  const screens = (locale === "de" ? screensDe : screensEn)
    .screens as typeof screensEn.screens;
  await page.goto(`/workspaces/${options.workspaceId}/screens?pair=1`);
  const flyout = page.getByRole("dialog", { name: t.flyoutTitle });
  const pair = flyout.getByRole("button", { name: t.pair, exact: true });
  await hydrated(pair);
  await fillPairing(flyout, locale, options);
  await pair.click();
  await expect(flyout).toHaveCount(0);
  if (options.name)
    await expect(
      page
        .getByRole("table", { name: screens.tableLabel })
        .getByRole("link", { name: new RegExp(`^${escape(options.name)}`) }),
    ).toBeVisible();
}

/**
 * A code waiting for approval, made the way a TV makes one (no browser
 * screen needed): for journeys that pair through the form. `release()`
 * dates it back out of the rate limit's window (releasePairings); call it
 * in a `finally`. It never throws.
 */
export async function pendingPairing(
  page: Page,
): Promise<{ code: string; release: () => Promise<void> }> {
  const created = await page.request.post(`${API}/v1/device/pairings`, {
    data: { platform: { os: "tvos", osVersion: "27.0" } },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { pairingId, code } = (await created.json()) as {
    pairingId: string;
    code: string;
  };
  return { code, release: () => releaseReported([pairingId]) };
}
