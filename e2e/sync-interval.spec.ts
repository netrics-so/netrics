import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { type Locale } from "./support/labels.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// A connection's sync interval (#962): an editor changes it on the
// connection's Sync tab and sees the new interval and the next sync move
// with it on Overview, then returns to the default. Without network: the demo connection's
// state is written directly, last synced 2 minutes ago.

const messages = (locale: Locale) =>
  locale === "de" ? workspaceDe : workspaceEn;
const page_ = (locale: Locale) =>
  (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectionPage as typeof sourcesEn.sources.connectionPage;

async function seedSynced(workspaceId: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [connection] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, config)
      values (${workspaceId}, 'demo', 'Interval site',
        '{"seed": 1, "resources": 1}'::jsonb)
      returning id`;
    const id = connection!.id;
    await sql`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, next_due_at, poll_interval_seconds)
      values (${id}, ${workspaceId}, now() - interval '2 minutes',
        now() + interval '3 minutes', 300)`;
    return id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("an editor changes a connection's sync interval and the next sync moves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = messages(locale).connections;
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedSynced(workspaceId);
  const de = locale === "de";

  await page.goto(`/workspaces/${workspaceId}/connections/${connectionId}`);
  // The interval and the next sync are Overview's tiles; the setting is
  // on the Sync tab (plan Task 13).
  const p = page_(locale);
  const tab = (name: string) =>
    page
      .getByRole("navigation", { name: p.tabsLabel })
      .getByRole("link", { name });
  const interval = page.getByTestId("sync-interval-value");
  // The tile says where the interval comes from under it.
  const intervalTile = page
    .getByRole("group", { name: p.tilesLabel })
    .locator("dl", {
      has: page.getByRole("term").filter({ hasText: p.tiles.interval }),
    });
  const nextSync = page
    .getByRole("group", { name: p.tilesLabel })
    .locator("dl", {
      has: page.getByRole("term").filter({ hasText: p.tiles.nextSync }),
    })
    .getByRole("definition");
  await expect(interval).toHaveText(de ? "alle 5 Minuten" : "every 5 minutes");
  await expect(intervalTile).toContainText(p.tiles.intervalDefault);
  await expect(nextSync).toHaveText(de ? "in 3 Minuten" : "in 3 minutes");

  await tab(p.tabs.sync).click();
  // The schedule (Sync tab): the interval as on Overview, and its control.
  const card = page.getByRole("region", { name: p.sync.scheduleTitle });
  await expect(card.getByTestId("sync-interval-value")).toHaveText(
    de ? "alle 5 Minuten" : "every 5 minutes",
  );
  const every = card.getByRole("combobox", { name: t.syncInterval.label });
  await choose(every, de ? "1 Stunde" : "1 hour");
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  // The result is a notice.
  await expect(
    page.getByText(de ? /in 5[78] Minuten/ : /in 5[78] minutes/).first(),
  ).toBeVisible();
  await expect(card.getByTestId("sync-interval-value")).toHaveText(
    de ? "jede Stunde" : "every hour",
  );
  await tab(p.tabs.overview).click();
  await expect(interval).toHaveText(de ? "jede Stunde" : "every hour");
  await expect(intervalTile).toContainText(p.tiles.intervalChosen);
  await expect(nextSync).toHaveText(
    de ? /in 5[78] Minuten/ : /in 5[78] minutes/,
  );

  // Below the connector's minimum: refused before it is sent.
  await tab(p.tabs.sync).click();
  await choose(every, t.syncInterval.customOption);
  await card.getByLabel(t.syncInterval.minutes).fill("2");
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  await expect(
    card.getByText(
      de
        ? "Diese Verbindung synchronisiert höchstens alle 5 Minuten."
        : "This connection syncs every 5 minutes at the most.",
    ),
  ).toBeVisible();

  // Back to the default: the next sync comes in again.
  await choose(every, de ? "Standard (5 Minuten)" : "Default (5 minutes)");
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  // Saved: the schedule shows the default again (the earlier notice may
  // still be on screen, so it proves nothing).
  await expect(card.getByTestId("sync-interval-value")).toHaveText(
    de ? "alle 5 Minuten" : "every 5 minutes",
  );
  await tab(p.tabs.overview).click();
  await expect(interval).toHaveText(de ? "alle 5 Minuten" : "every 5 minutes");
  await expect(intervalTile).toContainText(p.tiles.intervalDefault);
  // 5 minutes after the last success, which was 2 minutes before the seed.
  await expect(nextSync).toHaveText(de ? /in [23] Minuten/ : /in [23] minutes/);
});
