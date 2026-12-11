import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { railwayManifest } from "../packages/connectors/src/railway/index.ts";
import { openAddSource } from "./support/add-source.ts";
import { fill, type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// A connector whose only connection is broken (#966): Add source's grid
// says so on its card ("1 connected, needs attention"), and the card adds
// another one: the wizard's connect step for the same connector, with a
// new, empty token. In English and German. Fixing the broken one is the
// Connected list's and the source page's (plan Tasks 12, 13); the card is
// one link, so it holds no second one (plan Task 19).

/** A Railway connection whose token the provider rejected. */
async function seedBrokenConnection(workspaceId: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'railway', 'Railway apps', false,
        ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
      returning id`;
    // Never due: nothing syncs this connection during the journey.
    await sql`
      insert into connection_state
        (connection_id, workspace_id, next_due_at, auth_state)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years',
        'auth_failed')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("a broken connection's card says so and adds another", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = (locale === "de" ? sourcesDe : sourcesEn).sources.addSource;
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedBrokenConnection(workspaceId);
  const name = railwayManifest.name;

  await openAddSource(page, `/workspaces/${workspaceId}/connections/new`);
  const card = page.getByRole("link", { name: new RegExp(name) });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(fill(t.standingAttention, { count: 1 }));
  // The card leads to no connection: it adds another one.
  await expect(card).not.toHaveAttribute("href", new RegExp(connectionId));

  // Add another: the wizard opens Railway's connect step, a new token.
  await card.click();
  await expect(page).toHaveURL(/\?connector=railway&step=connect$/);
  const strategy = railwayManifest.authStrategies[0]!;
  const steps =
    railwayManifest.translations?.[locale]?.setupSteps ??
    (strategy.strategy === "token" ? strategy.setup!.steps : []);
  expect(steps.length).toBeGreaterThan(0);
  await expect(page.getByText(steps[0]!)).toBeVisible();
  await expect(page.locator("#connection-token")).toHaveValue("");
});
