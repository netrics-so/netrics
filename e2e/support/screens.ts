import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import { ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";

/**
 * Screens for the Screens list's journeys, written straight into the
 * database: pairing through the API is limited per IP (10 in 10 minutes,
 * #1250), and these journeys need many screens many times. One dashboard,
 * "Lobby" (through the API), and:
 *
 * - "Lobby TV": an Apple TV seen a minute ago (online), showing Lobby;
 * - "Lobby entrance": an Apple TV last seen 3 days ago (offline), Lobby;
 * - "Sales iPad": an iPad last opened an hour ago (away), no dashboard;
 * - "Old TV": revoked a day ago (only under the Revoked tile).
 */
export const SCREEN_NAMES = {
  online: "Lobby TV",
  offline: "Lobby entrance",
  handheld: "Sales iPad",
  revoked: "Old TV",
} as const;

export async function seedScreens(
  page: Page,
  workspaceId: string,
): Promise<{
  dashboardId: string;
  ids: Record<keyof typeof SCREEN_NAMES, string>;
}> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Lobby" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const insert = async (
      name: string,
      platform: "tvos" | "ipados",
      seenMinutesAgo: number,
      dashboard: string | null,
      revoked = false,
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into devices
          (workspace_id, name, platform, dashboard_id, last_seen_at, revoked_at)
        values (${workspaceId}, ${name}, ${platform}, ${dashboard},
          ${new Date(Date.now() - seenMinutesAgo * 60_000)},
          ${revoked ? new Date(Date.now() - 24 * 60 * 60_000) : null})
        returning id`;
      return row!.id;
    };
    return {
      dashboardId,
      ids: {
        online: await insert(SCREEN_NAMES.online, "tvos", 1, dashboardId),
        offline: await insert(
          SCREEN_NAMES.offline,
          "tvos",
          3 * 24 * 60,
          dashboardId,
        ),
        handheld: await insert(SCREEN_NAMES.handheld, "ipados", 60, null),
        revoked: await insert(
          SCREEN_NAMES.revoked,
          "tvos",
          5 * 24 * 60,
          dashboardId,
          true,
        ),
      },
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
