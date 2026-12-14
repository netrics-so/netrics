// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  EditConnectionForm,
  customApiConfigFields,
  editConnectionRequest,
} from "./edit-connection-form";
import { ApiError, apiErrorMessage } from "@/lib/api";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { NotifyProvider } from "@/lib/notify/notify-provider";
import { click, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byLabel, byRole } from "@/test/roles";

const router = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: () => {},
    refresh: () => router.calls.push("refresh"),
    replace: (href: string) => router.calls.push(`replace ${href}`),
  }),
}));
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// A custom API connection (#808) is not in the connector catalogue: its
// form edits the name and its pinned version's plain values (#830); the
// login panel handles the login and the secret values.

const W = "11111111-1111-4111-8111-111111111111";

const VARIABLES = [
  { id: "account_id", label: "Account", secret: false },
  { id: "tenant", label: "Tenant secret", secret: true },
];

function connection(
  customApi: boolean,
  config: Record<string, unknown> = {},
): ConnectionDetail {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    name: "OAuth shop",
    connectorId: customApi ? "custom-api" : "unknown-connector",
    connectorName: "Shop API",
    connectorVersion: "1.0.1",
    projectId: null,
    hasCredentials: true,
    oauth: null,
    setupPending: true,
    customApi: customApi
      ? {
          definitionId: "22222222-2222-4222-8222-222222222222",
          version: 1,
          environmentId: "production",
          environmentName: "Production",
          currentVersion: 1,
          updateAvailable: false,
          loginMissing: false,
        }
      : null,
    config,
    signedKey: null,
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
    state: {
      health: "pending",
      authState: "ok",
      authReason: null,
      lastSuccessAt: null,
      nextDueAt: null,
      consecutiveFailures: 0,
      pollIntervalSeconds: 3600,
      rateLimitedUntil: null,
    },
  } as ConnectionDetail;
}

describe.each<Locale>(["en", "de"])("EditConnectionForm (%s)", (locale) => {
  it("edits only the name of a custom API connection", () => {
    const html = renderI18n(
      <EditConnectionForm
        workspaceId={W}
        connection={connection(true)}
        connector={undefined}
      />,
      locale,
    );
    expect(html).toContain('id="edit-name"');
    expect(html).not.toContain("custom-api");
    expect(html).not.toContain('id="edit-token"');
  });

  it("edits the plain values of a custom API connection, never the secret ones", () => {
    const html = renderI18n(
      <EditConnectionForm
        workspaceId={W}
        connection={connection(true, { account_id: "acc-1" })}
        connector={undefined}
        customApiVariables={VARIABLES}
      />,
      locale,
    );
    expect(html).toContain('id="config-account_id"');
    expect(html).toContain('value="acc-1"');
    expect(html).toContain('maxLength="500"');
    expect(html).toContain(">Account<");
    expect(html).not.toContain("config-tenant");
    expect(html).not.toContain("custom-api");
  });

  it("still names a missing bundled connector", () => {
    const html = renderI18n(
      <EditConnectionForm
        workspaceId={W}
        connection={connection(false)}
        connector={undefined}
      />,
      locale,
    );
    expect(html).toContain("unknown-connector");
  });
});

describe("editConnectionRequest (#830)", () => {
  const fields = customApiConfigFields(VARIABLES);
  const base = {
    name: "OAuth shop",
    fields,
    token: "",
    fixedConfig: false,
  };

  it("describes only the plain values, each required", () => {
    expect(
      fields.map((field) => [
        field.key,
        field.required,
        field.minLength,
        field.maxLength,
      ]),
    ).toEqual([["account_id", true, 1, 500]]);
  });

  it("sends a custom API connection's changed values", () => {
    expect(
      editConnectionRequest({
        ...base,
        connection: connection(true, { account_id: "acc-1" }),
        configValues: { account_id: "acc-2" },
      }),
    ).toEqual({ config: { account_id: "acc-2" } });
  });

  it("sends no values with a name change when they are unchanged", () => {
    expect(
      editConnectionRequest({
        ...base,
        name: "Renamed",
        connection: connection(true, { account_id: "acc-1" }),
        configValues: { account_id: "acc-1" },
      }),
    ).toEqual({ name: "Renamed" });
    // Without plain values (or the pinned version), only the name.
    expect(
      editConnectionRequest({
        ...base,
        fields: [],
        name: "Renamed",
        connection: connection(true),
        configValues: {},
      }),
    ).toEqual({ name: "Renamed" });
  });

  it("keeps sending a catalogue connector's config as before", () => {
    expect(
      editConnectionRequest({
        ...base,
        fields: [],
        connection: connection(false),
        configValues: {},
      }),
    ).toEqual({ config: {} });
  });
});

/** A catalogue connector with one plain setting (its host). */
const CONNECTOR = {
  id: "unknown-connector",
  name: "Shop API",
  authStrategies: [],
  configSchema: {
    type: "object",
    properties: { host: { type: "string", title: "Host" } },
  },
} as unknown as ConnectorCatalogEntry;

describe("EditConnectionForm in Settings (General)", () => {
  let unmount: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await unmount?.();
    unmount = null;
    update.mockReset();
    document.body.innerHTML = "";
  });

  async function mount() {
    const settled = { ...connection(false, { host: "a.example" }) };
    settled.setupPending = false;
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <EditConnectionForm
          workspaceId={W}
          connection={settled}
          connector={CONNECTOR}
        />
      </NotifyProvider>,
      "en",
    ));
  }
  const save = () => byRole("button", "Save changes");
  const name = () => byLabel("Name") as HTMLInputElement;

  it("Save is disabled until something changed", async () => {
    await mount();
    expect(save().getAttribute("aria-disabled")).toBe("true");
    await typeInto(name(), "Renamed shop");
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
    await typeInto(name(), "OAuth shop");
    expect(save().getAttribute("aria-disabled")).toBe("true");
  });

  it("a failed save keeps the typed values and shows the error at the field", async () => {
    await mount();
    const refusal = new ApiError(400, "invalid_name");
    update.mockRejectedValue(refusal);
    await typeInto(name(), "Renamed shop");
    await click(save());
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(name().value).toBe("Renamed shop");
    expect(name().getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name())).toContain(
      apiErrorMessage(refusal, "en"),
    );
    // Still unsaved: leaving asks.
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("keeps the keyboard's place: a refused save puts the focus on the refused field", async () => {
    await mount();
    update.mockRejectedValue(new ApiError(400, "Host is not reachable"));
    const host = byLabel(/^Host/) as HTMLInputElement;
    await typeInto(host, "b.example");
    name().focus();
    await click(save());
    await settle();
    expect(document.activeElement).toBe(host);
  });

  it("keeps the keyboard's place: after a save the focus is where it was", async () => {
    await mount();
    update.mockResolvedValue({ connection: connection(false) });
    await typeInto(name(), "Renamed shop");
    name().focus();
    // Enter in the field submits the form.
    name().form!.requestSubmit();
    await settle();
    expect(document.activeElement).toBe(name());
  });

  it("a provider message naming a setting shows at that setting", async () => {
    await mount();
    update.mockRejectedValue(new ApiError(400, "Host is not reachable"));
    const host = byLabel(/^Host/) as HTMLInputElement;
    await typeInto(host, "b.example");
    await click(save());
    await settle();
    expect(host.value).toBe("b.example");
    expect(host.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(host)).toContain("Host is not reachable");
    expect(name().getAttribute("aria-invalid")).not.toBe("true");
  });

  it("a saved form is clean again: leaving asks nothing", async () => {
    await mount();
    update.mockResolvedValue({
      connection: { ...connection(false), name: "Renamed shop" },
    });
    await typeInto(name(), "Renamed shop");
    await click(save());
    await settle();
    expect(update).toHaveBeenCalledWith(W, expect.any(String), {
      name: "Renamed shop",
    });
    expect(await confirmLeave()).toBe(true);
    expect(save().getAttribute("aria-disabled")).toBe("true");
  });

  it("a double click saves once", async () => {
    await mount();
    let resolve!: (value: unknown) => void;
    update.mockReturnValue(new Promise((done) => (resolve = done)));
    await typeInto(name(), "Renamed shop");
    await click(save());
    await click(save());
    resolve({ connection: connection(false) });
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe("EditConnectionForm finishing a setup", () => {
  let unmount: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await unmount?.();
    unmount = null;
    update.mockReset();
    router.calls.length = 0;
    document.body.innerHTML = "";
  });

  it("goes on to the done step and renders the shell again: the badge stops counting the setup", async () => {
    ({ unmount } = await mountI18n(
      <NotifyProvider>
        <EditConnectionForm
          workspaceId={W}
          connection={connection(false, { host: "a.example" })}
          connector={CONNECTOR}
          mode="finish"
          finishedHref="/workspaces/w/connections/new?step=done"
        />
      </NotifyProvider>,
      "en",
    ));
    router.calls.length = 0;
    update.mockResolvedValue({ connection: connection(false) });
    byLabel("Name").closest("form")!.requestSubmit();
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(router.calls).toEqual([
      "replace /workspaces/w/connections/new?step=done",
      "refresh",
    ]);
  });
});
