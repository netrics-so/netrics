import { expect, test } from "@playwright/test";

import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { posthogManifest } from "../packages/connectors/src/posthog/index.ts";
import { providerMessageForCode } from "../packages/domain/src/i18n/shared/index.ts";
import { openAddSource } from "./support/add-source.ts";
import { type Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";

// Connecting PostHog (#873) up to the key check, in English and German,
// without network: a self-hosted connection whose host is no public name
// is refused before anything is sent, with the reason's text in the
// viewer's language at the host field (Add source, plan Task 19). The
// checks against PostHog itself are covered by the connector's contract
// tests.

test("a PostHog host that is no public name is refused before any request", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await openAddSource(page, `/workspaces/${workspaceId}/connections/new`);

  await page.getByRole("link", { name: /PostHog/ }).click();
  const translation = posthogManifest.translations?.[locale];
  const steps =
    translation?.setupSteps ??
    (posthogManifest.authStrategies[0]!.strategy === "token"
      ? posthogManifest.authStrategies[0]!.setup!.steps
      : []);
  await expect(page.getByText(steps[2]!)).toBeVisible();

  await page.locator("#config-host").fill("localhost");
  // The wizard's token field, under its own label.
  await page.locator("#connection-token").fill("phx_not_a_real_key");
  const t = (locale === "de" ? sourcesDe : sourcesEn).sources.addSource;
  await page.getByRole("button", { name: t.checkAndContinue }).click();

  // Said where it belongs: the reason names the host, so at its field.
  // Nothing typed is lost.
  const reason = providerMessageForCode("posthog.host_invalid", locale)!;
  const host = page.locator("#config-host");
  await expect(host).toHaveAttribute("aria-invalid", "true");
  await expect(
    page
      .locator('[data-slot="field"]')
      .filter({ has: host })
      .locator('[data-slot="field-error"]'),
  ).toHaveText(reason);
  await expect(page.locator("#connection-token")).toHaveValue(
    "phx_not_a_real_key",
  );
});
