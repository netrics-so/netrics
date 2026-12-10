import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { railwayManifest } from "../packages/connectors/src/railway/index.ts";
import { type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// A connector whose only connection is broken (#966): its catalogue card
// offers both "Fix", which opens that connection, and "Add another", which
// picks the same connector in the wizard. In English and German. The
// catalogue is step 1 of Add source (connections/new); the Connected list
// no longer shows it (plan Task 12).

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

const interpolate = (text: string, name: string) =>
  text.replace("{name}", name);

test("a broken connection's card offers Fix and Add another", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = (locale === "de" ? sourcesDe : sourcesEn).sources;
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedBrokenConnection(workspaceId);
  const name = railwayManifest.name;

  await page.goto(`/workspaces/${workspaceId}/connections/new`);
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
  const fix = card.getByRole("link", { name: interpolate(t.fixName, name) });
  const addAnother = card.getByRole("button", {
    name: interpolate(t.addAnotherName, name),
  });
  await expect(fix).toHaveText(t.cta.fix);
  await expect(addAnother).toHaveText(t.cta.addAnother);

  // Add another: the wizard picks Railway and asks for a new token.
  await addAnother.click();
  await expect(addAnother).toHaveAttribute("aria-pressed", "true");
  const strategy = railwayManifest.authStrategies[0]!;
  const steps =
    railwayManifest.translations?.[locale]?.setupSteps ??
    (strategy.strategy === "token" ? strategy.setup!.steps : []);
  expect(steps.length).toBeGreaterThan(0);
  await expect(page.getByText(steps[0]!)).toBeVisible();
  await expect(page.locator("#connection-token")).toHaveValue("");

  // Fix: still the broken connection itself.
  await page.goto(`/workspaces/${workspaceId}/connections/new`);
  await fix.click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/${connectionId}`),
  );
});
