import { expect, test, type Page } from "@playwright/test";

import { apiErrorsDe } from "../apps/web/src/messages/api-errors/de.ts";
import { apiErrorsEn } from "../apps/web/src/messages/api-errors/en.ts";
import { customApiDe } from "../apps/web/src/messages/custom-api/de.ts";
import { customApiEn } from "../apps/web/src/messages/custom-api/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { FIXTURE_OAUTH_CLIENT } from "../packages/connectors/src/custom-api/testing/fixture-server.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { CUSTOM_API_ORIGIN } from "./support/custom-api-origin.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import type { Locale } from "./support/labels.ts";
import { startWorkspace } from "./support/session.ts";
import { bodyRows } from "./support/table.ts";

/** The fixture server's OAuth client. */
const CLIENT = FIXTURE_OAUTH_CLIENT;

const labels = (locale: Locale) =>
  ((locale === "de" ? customApiDe : customApiEn) as typeof customApiEn)
    .customApi;

const apiErrors = (locale: Locale) =>
  (locale === "de" ? apiErrorsDe : apiErrorsEn).apiErrors;

// The authorize step runs on the fixture's self-signed https origin.
test.use({ ignoreHTTPSErrors: true });

/** Basics, then the OAuth login with the fixture's client, saved. */
async function oauthLogin(
  page: Page,
  locale: Locale,
  method: "oauth_authorization_code" | "oauth_client_credentials",
) {
  const c = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // The OAuth redirect must not ask "Leave site?"; only leaving the
  // builder on purpose (`leave.allowed`) may. Every other dialog is
  // recorded and the journey asserts there was none (a throw inside the
  // listener would not fail the test).
  const leave = { allowed: false };
  const unexpected: string[] = [];
  page.on("dialog", (dialog) => {
    if (!leave.allowed)
      unexpected.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.accept();
  });
  await gotoReady(page, `/workspaces/${workspaceId}/custom-apis/new`);
  await page.locator("#custom-api-name").fill("Items API");
  await page.locator("#custom-api-base-url-0").fill(CUSTOM_API_ORIGIN);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await page.getByRole("radio", { name: c.login.methods[method] }).check();
  if (method === "oauth_authorization_code")
    await page
      .locator("#custom-api-authorize-url")
      .fill(`${CUSTOM_API_ORIGIN}/oauth/authorize`);
  await page
    .locator("#custom-api-token-url")
    .fill(`${CUSTOM_API_ORIGIN}/oauth/token`);
  await page.locator("#custom-api-scopes").fill("items.read");
  await page.locator("#custom-api-secret-clientId").fill(CLIENT.clientId);
  await page
    .locator("#custom-api-secret-clientSecret")
    .fill(CLIENT.clientSecret);
  await page.getByRole("button", { name: c.login.save }).click();
  await expect(page.getByText(c.login.secretSaved).first()).toBeVisible();
  return { workspaceId, leave, unexpected };
}

/** Request step: the fixture's OAuth-protected items, tested. */
async function testItems(page: Page, locale: Locale) {
  const c = labels(locale);
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await page.locator("#custom-api-path").fill("/oauth/api/items");
  await page.getByRole("button", { name: c.request.send }).click();
  await expect(page.getByText(c.test.ok)).toBeVisible();
  await expect(
    bodyRows(page.getByRole("table", { name: c.log.tableLabel }))
      .first()
      .getByText("200", { exact: true }),
  ).toBeVisible();
  expect(await page.content()).not.toContain(CLIENT.clientSecret);
}

/**
 * OAuth in the builder (#807 with C-G4 #805), English and German, against
 * the fixture server's OAuth endpoints: authorization code with PKCE (the
 * redirect without a leave prompt, the outcomes, a test request with the
 * granted token) and client credentials.
 */
test("a member signs in a custom API with OAuth (authorization code)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const { leave, unexpected } = await oauthLogin(
    page,
    locale,
    "oauth_authorization_code",
  );
  // The redirect URL to register at the provider.
  await expect(
    page.getByRole("textbox", { name: c.login.redirectUrl }),
  ).toHaveValue(/\/oauth\/custom\/callback$/);
  // Without a grant, a test asks to sign in first.
  await page.getByRole("button", { name: c.nav.continue, exact: true }).click();
  await page.locator("#custom-api-path").fill("/oauth/api/items");
  await page.getByRole("button", { name: c.request.send }).click();
  // The test panel (plan Task 23) says it in the load-error pattern, in
  // its one live region.
  await expect(
    page
      .getByRole("region", { name: c.test.title, exact: true })
      .getByRole("status"),
  ).toContainText(apiErrors(locale).custom_api_secret_missing);
  await page.getByRole("button", { name: c.nav.back }).click();

  // Denied at the provider: back in the builder with the message.
  await page.route(`${CUSTOM_API_ORIGIN}/oauth/authorize**`, async (route) => {
    const authorize = new URL(route.request().url());
    const callback = new URL(authorize.searchParams.get("redirect_uri")!);
    callback.searchParams.set("error", "access_denied");
    callback.searchParams.set("state", authorize.searchParams.get("state")!);
    await route.fulfill({
      status: 302,
      headers: { location: callback.toString() },
    });
  });
  await page.getByRole("button", { name: c.login.signIn }).click();
  await expect(page.getByText(c.oauth.denied)).toBeVisible();
  // The step the draft was on joins the URL (plan Task 21).
  await expect(page).toHaveURL(
    /\/custom-apis\/new\?draft=[0-9a-f-]{36}&step=login$/,
  );
  await page.unroute(`${CUSTOM_API_ORIGIN}/oauth/authorize**`);

  // Signed in: the builder comes back on Login, with the draft.
  await expect(
    page.getByRole("heading", { name: c.steps.login }),
  ).toBeVisible();
  await page.getByRole("button", { name: c.login.signIn }).click();
  await expect(page.getByText(c.oauth.connected)).toBeVisible();
  // The outcome is not kept in the address (a reload won't show it again).
  // The step the draft was on joins the URL (plan Task 21).
  await expect(page).toHaveURL(
    /\/custom-apis\/new\?draft=[0-9a-f-]{36}&step=login$/,
  );
  await expect(
    page.getByRole("heading", { name: c.steps.login }),
  ).toBeVisible();
  await testItems(page, locale);
  expect(unexpected).toEqual([]);
  // A forged callback: refused as an invalid state. Leaving the builder
  // with its draft asks first, as it should.
  leave.allowed = true;
  await page.goto("/oauth/custom/callback?code=forged&state=forged");
  // It ends on the workspace's Overview, told as an alert there that
  // names no provider (the callback does not reveal it); the outcome
  // leaves the address once shown (a reload won't show it again).
  const w = (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;
  const told = page
    .getByRole("alert")
    .filter({ hasText: w.workspace.home.oauth.failed });
  await expect(told).toBeVisible();
  await expect(told).toContainText(
    w.workspace.home.oauth.outcome.invalid_state,
  );
  await expect(told).not.toContainText("Google");
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
});

test("a member connects a custom API with OAuth (client credentials)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { unexpected } = await oauthLogin(
    page,
    locale,
    "oauth_client_credentials",
  );
  await testItems(page, locale);
  expect(unexpected).toEqual([]);
});

/**
 * On a self-hosted instance served over plain HTTP (#993), the browser has
 * no navigator.clipboard and no crypto.randomUUID. The journeys run on
 * localhost, a secure context, so the page loses both before it starts.
 * Copying the redirect URL still works from the keyboard, and focus stays
 * on Copy, so Tab goes on to the next control.
 */
test("the OAuth redirect URL copies from the keyboard on a plain-HTTP origin", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  await page.addInitScript(() => {
    delete (Navigator.prototype as { clipboard?: unknown }).clipboard;
    delete (Crypto.prototype as { randomUUID?: unknown }).randomUUID;
  });
  await oauthLogin(page, locale, "oauth_authorization_code");
  expect(
    await page.evaluate(
      () => !("clipboard" in navigator) && !("randomUUID" in crypto),
    ),
  ).toBe(true);

  const copy = page.getByRole("button", { name: c.login.copy, exact: true });
  await copy.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: c.login.copied, exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: c.login.signIn, exact: true }),
  ).toBeFocused();
});

/**
 * A custom OAuth connection waiting for its first sign-in (#808 review):
 * no generic setup card, token field or "not in the deployed bundle";
 * the login panel is the one place to sign in.
 */
test("a custom OAuth connection waiting for its sign-in offers only the sign-in", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = labels(locale);
  const w = (locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn;
  const { workspaceId } = await startWorkspace(page, locale);
  const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
  const created = await page.request.post(base, {
    headers: { origin: ORIGIN },
    data: {
      document: {
        schemaVersion: 1,
        name: "Items API",
        environments: [
          { id: "production", name: "Production", baseUrl: CUSTOM_API_ORIGIN },
        ],
        auth: {
          type: "oauth_authorization_code",
          authorizeUrl: `${CUSTOM_API_ORIGIN}/oauth/authorize`,
          tokenUrl: `${CUSTOM_API_ORIGIN}/oauth/token`,
          scopes: ["items.read"],
        },
        streams: [
          {
            key: "items",
            name: "Items",
            request: { path: "/oauth/api/items" },
            records: "items",
            fields: [
              {
                id: "id",
                name: "ID",
                path: "id",
                type: "integer",
                nullable: false,
              },
            ],
            keyFields: ["id"],
            mode: "snapshot",
          },
        ],
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const definitionId = (
    (await created.json()) as { definition: { id: string } }
  ).definition.id;
  const connected = await page.request.post(
    `${base}/${definitionId}/connections`,
    {
      headers: { origin: ORIGIN },
      data: { name: "Items", environmentId: "production", credentials: CLIENT },
    },
  );
  expect(connected.status(), await connected.text()).toBe(201);
  const connectionId = (
    (await connected.json()) as { connection: { id: string } }
  ).connection.id;
  // The login panel is on the Settings tab (plan Task 13).
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/connections/${connectionId}?tab=settings`,
  );
  const panel = page.getByRole("region", { name: c.connectionLogin.client });
  await expect(
    panel.getByRole("button", { name: c.connectionLogin.signIn }),
  ).toBeVisible();
  await expect(page.locator("#finish-setup")).toHaveCount(0);
  await expect(page.locator("#edit-token, #replace-token")).toHaveCount(0);
  // Visible text only (the page's scripts carry every message).
  const text = await page.locator("main, body").first().innerText();
  expect(text).not.toContain(
    formatMessage(locale, w.connections.edit.connectorMissing, {
      connector: "custom-api",
    }),
  );
  expect(text).not.toContain(w.connections.finishSetup.title);
});
