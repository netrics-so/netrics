import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// A connection's sync interval (#962): an editor changes it on the
// connection's page and sees the new interval and the next sync move with
// it, then returns to the default. Without network: the demo connection's
// state is written directly, last synced 2 minutes ago.

const messages = (locale: Locale) =>
  locale === "de" ? workspaceDe : workspaceEn;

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
  const interval = page.getByTestId("sync-interval-value");
  const nextSync = page
    .locator(".row", { hasText: t.detail.nextSync })
    .locator(".value");
  await expect(interval).toHaveText(
    de ? "alle 5 Minuten (Standard)" : "every 5 minutes (default)",
  );
  await expect(nextSync).toHaveText(de ? "in 3 Minuten" : "in 3 minutes");

  const card = page.locator("#sync-interval");
  await card
    .getByLabel(t.syncInterval.label)
    .selectOption({ label: de ? "1 Stunde" : "1 hour" });
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  await expect(card.getByRole("status")).toContainText(
    de ? /in 5[78] Minuten/ : /in 5[78] minutes/,
  );
  await expect(interval).toHaveText(
    de
      ? "jede Stunde (für diese Verbindung gewählt)"
      : "every hour (set for this connection)",
  );
  await expect(nextSync).toHaveText(
    de ? /in 5[78] Minuten/ : /in 5[78] minutes/,
  );

  // Below the connector's minimum: refused before it is sent.
  await card.getByLabel(t.syncInterval.label).selectOption("custom");
  await card.getByLabel(t.syncInterval.minutes).fill("2");
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  await expect(card.getByRole("alert")).toHaveText(
    de
      ? "Diese Verbindung synchronisiert höchstens alle 5 Minuten."
      : "This connection syncs every 5 minutes at the most.",
  );

  // Back to the default: the next sync comes in again.
  await card
    .getByLabel(t.syncInterval.label)
    .selectOption({
      label: de ? "Standard (5 Minuten)" : "Default (5 minutes)",
    });
  await card.getByRole("button", { name: t.syncInterval.save }).click();
  await expect(interval).toHaveText(
    de ? "alle 5 Minuten (Standard)" : "every 5 minutes (default)",
  );
  // 5 minutes after the last success, which was 2 minutes before the seed.
  await expect(nextSync).toHaveText(de ? /in [23] Minuten/ : /in [23] minutes/);
});
