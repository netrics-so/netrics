// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { CustomApiRequestError } from "@/lib/custom-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import {
  ConnectDefinition,
  connectProblem,
  connectRequest,
  type ConnectClient,
} from "./connect-definition";
import { definitionFixture as definition } from "./definition-fixture";
import { W } from "./test-fixtures";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// Connect an existing custom API (#807, plan Task 20), in English and German.

const en = customApiEn.customApi;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(
  props: {
    value?: ReturnType<typeof definition>;
    api?: Partial<ConnectClient>;
    onConnected?: (connection: { id: string }) => void;
  } = {},
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <ConnectDefinition
      workspaceId={W}
      definition={props.value ?? definition()}
      projects={[]}
      api={props.api as ConnectClient}
      {...(props.onConnected
        ? { onConnected: props.onConnected as never }
        : {})}
    />,
    locale,
  ));
}

describe("connectRequest", () => {
  it("splits plain values, secret values and the login's credentials", () => {
    expect(
      connectRequest(definition(), {
        name: " Shop EU ",
        environmentId: "staging",
        values: { account_id: "42" },
        secrets: { token: "fx-bearer-token-0001", signing_key: "sk-0001" },
        projectId: null,
      }),
    ).toEqual({
      name: "Shop EU",
      environmentId: "staging",
      variables: { account_id: "42" },
      secretVariables: { signing_key: "sk-0001" },
      credentials: { token: "fx-bearer-token-0001" },
    });
  });

  it("sends an interval of the connection's own only (#962)", () => {
    const base = {
      name: "Shop",
      environmentId: "production",
      values: {},
      secrets: {},
      projectId: null,
    };
    expect(
      connectRequest(definition(), { ...base, refreshMinutes: 30 })
        .refreshMinutes,
    ).toBe(30);
    expect(
      connectRequest(definition(), { ...base, refreshMinutes: null }),
    ).not.toHaveProperty("refreshMinutes");
  });
});

describe("the connect form", () => {
  it("names the connection after the environment and offers each environment", async () => {
    await mount();
    expect((byLabel(en.connect.name) as HTMLInputElement).value).toBe(
      "Shop API (Production)",
    );
    expect(byRole("combobox", en.connect.environment).textContent).toContain(
      "Production (https://api.example.test)",
    );
    expect(byRole("combobox", en.connect.refresh).textContent).toContain(
      "Definition default (1 hour)",
    );
    expect(hasText("Between 15 minutes and 7 days.")).toBe(true);
    expect(byRole("button", en.connect.submit)).not.toBeNull();
  });

  it("hides the environment choice for a single environment", async () => {
    await mount({
      value: definition({
        environments: [
          {
            id: "production",
            name: "Production",
            baseUrl: "https://api.example.test",
          },
        ],
      }),
    });
    expect(queryByRole("combobox", en.connect.environment)).toBeNull();
    expect((byLabel(en.connect.name) as HTMLInputElement).value).toBe(
      "Shop API",
    );
  });

  it("asks for secrets in masked fields no password manager takes (#1124)", async () => {
    vi.stubGlobal("CSS", { supports: () => true });
    await mount();
    const values = byRole("group", en.connect.values);
    expect(byLabel("Account ID", values)).not.toBeNull();
    const login = byRole("group", en.connect.login);
    for (const name of ["Signing key", en.login.token]) {
      const field = byLabel(name, login);
      expect(field.getAttribute("type")).not.toBe("password");
      expect(field.getAttribute("data-1p-ignore")).toBe("true");
      expect(field.getAttribute("autocomplete")).toBe("off");
    }
    vi.unstubAllGlobals();
  });

  it("shows a refused login at its field and keeps everything typed; a retry updates instead of creating twice", async () => {
    const connectDefinition = vi
      .fn()
      .mockRejectedValueOnce(
        new CustomApiRequestError(400, "custom_api_credentials_invalid"),
      )
      .mockResolvedValueOnce({ connection: { id: "c1", projectId: null } });
    const onConnected = vi.fn();
    await mount({ api: { connectDefinition }, onConnected });
    await typeInto(byLabel("Account ID"), "42");
    await typeInto(byLabel(en.login.token), "wrong-token");
    await click(byRole("button", en.connect.submit));
    const token = byLabel(en.login.token) as HTMLInputElement;
    expect(token.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(token)).not.toBe("");
    expect(token.value).toBe("wrong-token");
    expect((byLabel("Account ID") as HTMLInputElement).value).toBe("42");
    expect(queryByRole("alert")?.textContent ?? "").not.toContain(
      en.connect.failedTitle,
    );
    await typeInto(token, "right-token");
    await click(byRole("button", en.connect.submit));
    expect(connectDefinition).toHaveBeenCalledTimes(2);
    expect(onConnected).toHaveBeenCalledWith({ id: "c1", projectId: null });
  });

  it("a refusal that names no field shows the form's banner", async () => {
    const connectDefinition = vi
      .fn()
      .mockRejectedValue(
        new CustomApiRequestError(409, "custom_api_connection_limit"),
      );
    await mount({ api: { connectDefinition } });
    await click(byRole("button", en.connect.submit));
    expect(hasText(en.connect.failedTitle)).toBe(true);
  });

  it("speaks German", async () => {
    await mount({}, "de");
    const de = customApiDe.customApi.connect;
    expect(byLabel(de.name)).not.toBeNull();
    expect(byRole("group", de.values)).not.toBeNull();
    expect(byRole("button", de.submit)).not.toBeNull();
    expect(hasText("Standard der Definition (1 Stunde)")).toBe(true);
  });
});

describe("connectProblem", () => {
  const fields = {
    environment: true,
    values: ["account_id"],
    secretValues: ["signing_key"],
    credentials: ["token"],
  };
  it("places each refusal at the field it names", () => {
    const at = (code: string) =>
      connectProblem(new CustomApiRequestError(400, code), "en", fields);
    expect(at("custom_api_credentials_invalid")).toMatchObject({
      field: "secret:token",
    });
    expect(at("custom_api_variables_invalid")).toMatchObject({
      field: "value:account_id",
    });
    expect(at("custom_api_environment_not_found")).toMatchObject({
      field: "environment",
    });
    expect(at("custom_api_connection_limit")).toHaveProperty("banner");
    // About the token URL's host, not a value typed here.
    expect(at("custom_api_credentials_host_changed")).toHaveProperty("banner");
  });

  it("puts a refused OAuth client at its secret, not its plain client ID", () => {
    expect(
      connectProblem(
        new CustomApiRequestError(400, "custom_api_credentials_invalid"),
        "en",
        { ...fields, credentials: ["clientId", "clientSecret"] },
      ),
    ).toMatchObject({ field: "secret:clientSecret" });
  });
});
