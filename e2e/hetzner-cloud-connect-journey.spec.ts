import { expect, test } from "@playwright/test";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { hetznerCloudManifest } from "../packages/connectors/src/hetzner-cloud/index.ts";
import { openAddSource } from "./support/add-source.ts";
import { type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";

// Connecting Hetzner Cloud (#872) up to the token check, in English and
// German, without network: the wizard offers the connector, explains how
// to create a Read token, and asks for the token at its field before it
// checks anything (Add source, plan Task 19). The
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
  const token = page.locator("#connection-token");
  await expect(token).toBeVisible();
  await expect(token).toHaveValue("");
  // Checked before anything is sent: an empty token is said at the field.
  await page.getByRole("button", { name: t.checkAndContinue }).click();
  await expect(token).toHaveAttribute("aria-invalid", "true");
  await expect(token).toBeFocused();
});
