import { expect, test } from "@playwright/test";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { hetznerCloudManifest } from "../packages/connectors/src/hetzner-cloud/index.ts";
import { openAddSource } from "./support/add-source.ts";
import { fill, type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";

// Connecting Hetzner Cloud (#872) up to the token check, in English and
// German, without network: the wizard offers the connector, explains how
// to create a Read token, and asks for the token at its field before it
// checks anything (Add source, plan Task 19). Its connect step shows the
// connector's whole description and words what it asks for: a token, no
// settings (no empty settings block). The
// checks against Hetzner itself are covered by the connector's contract
// tests.

test("Hetzner Cloud asks for a Read token of one project", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await openAddSource(page, `/workspaces/${workspaceId}/connections/new`);

  await page.getByRole("link", { name: /Hetzner Cloud/ }).click();
  const strategy = hetznerCloudManifest.authStrategies[0]!;
  const steps =
    hetznerCloudManifest.translations?.[locale]?.setupSteps ??
    (strategy.strategy === "token" ? strategy.setup!.steps : []);
  for (const step of steps) {
    await expect(page.getByText(step)).toBeVisible();
  }

  const t = (locale === "de" ? sourcesDe : sourcesEn).sources.addSource;
  const card = page.getByRole("region", {
    name: fill(t.connectTitle, { name: "Hetzner Cloud" }),
  });
  // The connector's whole description (cut on its card in choose), and
  // what it asks for: a token, no settings.
  const description =
    hetznerCloudManifest.translations?.[locale]?.description ??
    hetznerCloudManifest.description;
  await expect(card.getByText(description, { exact: true })).toBeVisible();
  await expect(
    card.getByText(fill(t.connectNeedsToken, { name: "Hetzner Cloud" })),
  ).toBeVisible();
  const config = (locale === "de" ? workspaceDe : workspaceEn).connections
    .config;
  await expect(card.getByText(config.none)).toHaveCount(0);
  const token = page.locator("#connection-token");
  await expect(token).toBeVisible();
  await expect(token).toHaveValue("");
  // Checked before anything is sent: an empty token is said at the field.
  await page.getByRole("button", { name: t.checkAndContinue }).click();
  await expect(token).toHaveAttribute("aria-invalid", "true");
  await expect(token).toBeFocused();
});
