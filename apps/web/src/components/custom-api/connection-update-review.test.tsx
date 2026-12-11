// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionDetail, CustomApiUpdatePlan } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  CustomApiConnectionLogin,
  saveConnectionLogin,
} from "./connection-login";
import {
  applyUpdateFlow,
  ConnectionUpdateReview,
  updateReady,
} from "./connection-update-review";
import { W } from "./test-fixtures";
import { CustomApiUpdateError } from "@/lib/custom-api";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { accessibleDescription, byRole, hasText } from "@/test/roles";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// The update offer of a custom API connection (#808) and its login panel.

const LOCALES: Locale[] = ["en", "de"];
const C = "44444444-4444-4444-8444-444444444444";
const V1 = "55555555-5555-4555-8555-555555555555";
const V2 = "66666666-6666-4666-8666-666666666666";
const V3 = "77777777-7777-4777-8777-777777777777";

function plan(extra: Partial<CustomApiUpdatePlan> = {}): CustomApiUpdatePlan {
  return {
    connectionId: C,
    definitionId: "22222222-2222-4222-8222-222222222222",
    environmentId: "production",
    fromVersion: { id: V1, version: 1 },
    toVersion: { id: V2, version: 2 },
    changes: [
      {
        kind: "field_added",
        stream: "daily_stats",
        field: "revenue_currency",
      },
      { kind: "stream_removed", stream: "old" },
      { kind: "schedule_changed" },
    ],
    blockers: [],
    login: { carriesOver: true, reason: null, method: "bearer" },
    basis: V1,
    ...extra,
  };
}

const review = (locale: Locale, offer: CustomApiUpdatePlan) =>
  renderI18n(
    <ConnectionUpdateReview
      workspaceId={W}
      connectionId={C}
      initialPlan={offer}
      streamNames={{ daily_stats: "Daily stats", old: "Old stats" }}
      environments={[
        { id: "production", name: "Production", baseUrl: "https://a.test" },
        { id: "staging", name: "Staging", baseUrl: "https://b.test" },
      ]}
      variables={[{ id: "region", label: "Region", secret: false }]}
    />,
    locale,
  );

const inputs = { environmentId: "production", variables: {}, secrets: {} };

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The review, mounted: found by role, as a user does. */
async function mountReview(locale: Locale, offer: CustomApiUpdatePlan) {
  ({ unmount } = await mountI18n(
    <ConnectionUpdateReview
      workspaceId={W}
      connectionId={C}
      initialPlan={offer}
      streamNames={{ daily_stats: "Daily stats", old: "Old stats" }}
      environments={[
        { id: "production", name: "Production", baseUrl: "https://a.test" },
        { id: "staging", name: "Staging", baseUrl: "https://b.test" },
      ]}
      variables={[
        { id: "region", label: "Region", secret: false },
        { id: "tenant", label: "Tenant key", secret: true },
      ]}
    />,
    locale,
  ));
}
const updateText = (locale: Locale) =>
  (locale === "de" ? customApiDe : customApiEn).customApi
    .update as typeof customApiEn.customApi.update;

describe("ConnectionUpdateReview", () => {
  it.each(LOCALES)("lists the changes by data set (%s)", (locale) => {
    const html = review(locale, plan());
    expect(html).toContain(
      locale === "en"
        ? "Field revenue_currency in Daily stats is new."
        : "Das Feld revenue_currency in Daily stats ist neu.",
    );
    expect(html).toContain(
      locale === "en"
        ? "Old stats will stop updating. Its data stays."
        : "Old stats wird nicht mehr aktualisiert. Die Daten bleiben.",
    );
    expect(html).toContain(
      locale === "en"
        ? "The saved login stays."
        : "Die gespeicherte Anmeldung bleibt.",
    );
  });

  it.each(LOCALES)(
    "needs the blockers resolved before updating (%s)",
    async (locale) => {
      const blocked = plan({
        blockers: [
          { code: "variable_required", variable: "region", secret: false },
          { code: "environment_removed", environment: "production" },
        ],
      });
      expect(updateReady(blocked, inputs)).toBe(false);
      expect(
        updateReady(blocked, { ...inputs, variables: { region: "eu" } }),
      ).toBe(false);
      expect(
        updateReady(blocked, {
          environmentId: "staging",
          variables: { region: "eu" },
          secrets: {},
        }),
      ).toBe(true);
      // A new login is left out or entered completely.
      expect(
        updateReady(plan(), { ...inputs, secrets: { username: "u" } }, [
          "username",
          "password",
        ]),
      ).toBe(false);
      await mountReview(locale, blocked);
      const u = updateText(locale);
      // The one primary action waits for the answers, and says why.
      const apply = byRole("button", u.apply);
      expect(apply.getAttribute("aria-disabled")).toBe("true");
      expect(accessibleDescription(apply)).toContain(u.fillNeeds);
      expect(
        document.getElementById("custom-api-update-var-region"),
      ).not.toBeNull();
      expect(hasText(u.needs.title)).toBe(true);
      await unmount?.();
      document.body.innerHTML = "";
      await mountReview(locale, plan());
      expect(
        byRole("button", updateText(locale).apply).getAttribute(
          "aria-disabled",
        ),
      ).toBeNull();
    },
  );

  it.each(LOCALES)(
    "lists the changes as facts per data set, in cards with headings (%s)",
    async (locale) => {
      await mountReview(locale, plan());
      const u = updateText(locale);
      expect(byRole("heading", u.changesTitle).tagName).toBe("H2");
      const facts = document.querySelector('[data-slot="key-value-list"], dl');
      expect(facts).not.toBeNull();
      expect(hasText("Daily stats", facts as Element)).toBe(true);
      expect(hasText(u.general, facts as Element)).toBe(true);
    },
  );

  it("types secrets in the masked, write-only secret field, never a password field (#1124)", async () => {
    // A browser that masks text fields (jsdom does not know the property).
    vi.stubGlobal("CSS", { supports: () => true });
    await mountReview(
      "en",
      plan({
        login: { carriesOver: false, reason: "hosts_changed", method: "basic" },
        blockers: [
          { code: "variable_required", variable: "tenant", secret: true },
        ],
      }),
    );
    expect(document.querySelector('input[type="password"]')).toBeNull();
    for (const id of [
      "custom-api-update-secret-password",
      "custom-api-update-var-tenant",
    ]) {
      const input = document.getElementById(id) as HTMLInputElement;
      expect(input.type).toBe("text");
      expect(input.autocomplete).toBe("off");
      expect(input.getAttribute("data-1p-ignore")).toBe("true");
    }
    // A user name is not a secret: shown as typed.
    const user = document.getElementById(
      "custom-api-update-secret-username",
    ) as HTMLInputElement;
    expect(user.className).not.toContain("text-security");
    vi.unstubAllGlobals();
  });

  it.each(LOCALES)("says up front when the login is dropped (%s)", (locale) => {
    const html = review(
      locale,
      plan({
        login: { carriesOver: false, reason: "hosts_changed", method: "basic" },
      }),
    );
    expect(html).toContain(
      locale === "en"
        ? "you&#x27;ll need to enter the login again"
        : "Du musst die Anmeldung neu eingeben",
    );
    expect(html).toContain('id="custom-api-update-secret-password"');
    const oauth = review(
      locale,
      plan({
        login: {
          carriesOver: false,
          reason: "hosts_changed",
          method: "oauth_authorization_code",
        },
      }),
    );
    expect(oauth).toContain(
      locale === "en" ? "sign in again" : "melde dich neu an",
    );
    expect(oauth).not.toContain("custom-api-update-secret-");
  });

  it("reloads the plan when it is stale", async () => {
    const fresh = plan({ toVersion: { id: V3, version: 3 }, basis: V1 });
    const applyConnectionUpdate = vi.fn(async () => {
      throw new CustomApiUpdateError(409, "custom_api_update_stale", fresh, []);
    });
    await expect(
      applyUpdateFlow(
        { applyConnectionUpdate },
        { workspaceId: W, connectionId: C, plan: plan(), inputs },
      ),
    ).resolves.toEqual({ kind: "stale", plan: fresh });
    expect(applyConnectionUpdate).toHaveBeenCalledWith(W, C, {
      basis: V1,
      toVersionId: V2,
    });
  });

  it("sends the answers with the update", async () => {
    const applyConnectionUpdate = vi.fn(async () => ({
      connection: { customApi: { version: 2 } } as ConnectionDetail,
    }));
    await expect(
      applyUpdateFlow(
        { applyConnectionUpdate },
        {
          workspaceId: W,
          connectionId: C,
          plan: plan({
            blockers: [
              { code: "environment_removed", environment: "production" },
            ],
          }),
          inputs: {
            environmentId: "staging",
            variables: { region: "eu", empty: " " },
            secrets: { token: "abcd" },
          },
        },
      ),
    ).resolves.toEqual({ kind: "applied", version: 2 });
    expect(applyConnectionUpdate).toHaveBeenCalledWith(W, C, {
      basis: V1,
      toVersionId: V2,
      environmentId: "staging",
      variables: { region: "eu" },
      secrets: { token: "abcd" },
    });
  });
});

describe("the connection's login", () => {
  const detail = (authState: string) =>
    ({ state: { authState } }) as unknown as ConnectionDetail;

  it("changes an OAuth client and asks for a sign-in after a new client ID", async () => {
    const updateConnection = vi.fn(async () => ({
      connection: detail("needs_reauthorization"),
    }));
    const startCustomOAuth = vi.fn();
    await expect(
      saveConnectionLogin(
        { updateConnection, startCustomOAuth },
        {
          workspaceId: W,
          connectionId: C,
          method: "oauth_authorization_code",
          secretVariableIds: [],
          values: { clientId: "new-client", clientSecret: "secret-1" },
        },
      ),
    ).resolves.toMatchObject({ needsSignIn: true });
    expect(updateConnection).toHaveBeenCalledWith(W, C, {
      credentials: { clientId: "new-client", clientSecret: "secret-1" },
    });
    // A rotated secret of the same client keeps the grant.
    updateConnection.mockResolvedValueOnce({ connection: detail("ok") });
    await expect(
      saveConnectionLogin(
        { updateConnection, startCustomOAuth },
        {
          workspaceId: W,
          connectionId: C,
          method: "oauth_authorization_code",
          secretVariableIds: [],
          values: { clientId: "new-client", clientSecret: "secret-2" },
        },
      ),
    ).resolves.toMatchObject({ needsSignIn: false });
  });

  it("enters a dropped login with its secret values", async () => {
    const updateConnection = vi.fn(async () => ({ connection: detail("ok") }));
    await saveConnectionLogin(
      { updateConnection, startCustomOAuth: vi.fn() },
      {
        workspaceId: W,
        connectionId: C,
        method: "bearer",
        secretVariableIds: ["tenant"],
        values: { token: "token-1", tenant: "tenant-1" },
      },
    );
    expect(updateConnection).toHaveBeenCalledWith(W, C, {
      credentials: { token: "token-1" },
      secretVariables: { tenant: "tenant-1" },
    });
  });

  it.each(LOCALES)("asks for a dropped login again (%s)", (locale) => {
    const connection = {
      id: C,
      state: { authState: "auth_failed" },
      customApi: { loginMissing: true },
    } as unknown as ConnectionDetail;
    const html = renderI18n(
      <CustomApiConnectionLogin
        workspaceId={W}
        connection={connection}
        method="basic"
        variables={[]}
      />,
      locale,
    );
    expect(html).toContain(
      locale === "en"
        ? "This connection has no login for its current version."
        : "Diese Verbindung hat keine Anmeldung für ihre aktuelle Version.",
    );
    expect(html).toContain('id="custom-api-connection-secret-username"');
    expect(html).toContain('id="custom-api-connection-secret-password"');
  });
});
