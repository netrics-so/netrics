// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CustomApiDefinitionDraft } from "@netrics/contracts";

import {
  emptyBuilderState,
  stepIssues,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { fieldIssues } from "@/lib/custom-api-field-issues";
import {
  builderOfDefinitionDraft,
  definitionDraftInput,
} from "@/lib/custom-api-storage";
import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { settle } from "@/test/interact";
import { byRole } from "@/test/roles";

import { CustomApiBuilder } from "./builder";
import type { BuilderClient } from "./builder-actions";
import { W } from "./test-fixtures";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: () => {} }),
}));
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

// Follow-ups to custom API drafts and restore (#1197).

const en = customApiEn.customApi;
const SAVED = "33333333-3333-4333-8333-333333333333";

function basics(baseUrl = "https://api.example.test"): BuilderState {
  return {
    ...emptyBuilderState("en", "Europe/Berlin"),
    name: "Shop API",
    environments: [{ id: "production", name: "Production", baseUrl }],
  };
}

function savedDraft(
  state: BuilderState,
  step: CustomApiDefinitionDraft["step"],
  patch: Record<string, unknown> = {},
): CustomApiDefinitionDraft {
  const input = definitionDraftInput(state, step);
  return {
    id: SAVED,
    name: input.name,
    projectId: null,
    step,
    version: input.version,
    state: { ...input.state, ...patch } as CustomApiDefinitionDraft["state"],
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  };
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

async function open(draft: CustomApiDefinitionDraft | null) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/${W}/custom-apis/new${draft ? `?resume=${SAVED}` : ""}`,
  );
  ({ unmount } = await mountI18n(
    <CustomApiBuilder
      workspaceId={W}
      canEdit
      projects={[]}
      savedDraft={draft}
      api={{} as unknown as BuilderClient}
    />,
  ));
  await settle();
}

describe("a base URL with a user name and password (#1197)", () => {
  it.each([
    "https://me:sk_live@api.example.test",
    "me:sk_live@api.example.test",
    "me:sk_live@api.example.test/v1",
    "https://me:sk_live@api.example.test:99999/v1",
    "https://me:sk_live@api example.test",
    "https://me:sk_live@",
  ])("%s: the summary and the field name the login, nothing else", (url) => {
    const state = basics(url);
    expect(stepIssues(state, "basics")).toEqual(["issues.baseUrlCredentials"]);
    expect(
      fieldIssues(state, "basics").filter(
        (issue) => issue.field === "custom-api-base-url-0",
      ),
    ).toEqual([
      expect.objectContaining({
        key: "issues.baseUrlCredentials",
        message: "issues.baseUrlCredentials",
        filled: true,
      }),
    ]);
  });

  it("a login URL with one names the login at its field", () => {
    const state: BuilderState = {
      ...basics(),
      auth: {
        type: "oauth_client_credentials",
        tokenUrl: "https://client:sk_live@auth.example.test/token",
        scopes: [],
        clientAuth: "body",
      },
    };
    expect(
      fieldIssues(state, "login").find(
        (issue) => issue.field === "custom-api-token-url",
      ),
    ).toMatchObject({ message: "fieldErrors.urlCredentials", filled: true });
  });

  it("the words, in English and German", () => {
    expect(en.issues.baseUrlCredentials).toBe(
      "Remove the user name and password from the base URL: the login goes in the Login step.",
    );
    expect(customApiDe.customApi.issues.baseUrlCredentials).toBe(
      "Entferne Benutzername und Passwort aus der Basis-URL: Die Anmeldung gehört in den Schritt Anmeldung.",
    );
  });
});

describe("a hand-written OAuth login without scopes (#1197)", () => {
  const oauth = {
    type: "oauth_authorization_code",
    authorizeUrl: "https://auth.example.test/authorize",
    tokenUrl: "https://auth.example.test/token",
  };

  it.each([
    ["authorization code", oauth],
    [
      "client credentials",
      { type: "oauth_client_credentials", tokenUrl: oauth.tokenUrl },
    ],
  ])("%s: read with the settings it leaves out", (_kind, auth) => {
    const read = builderOfDefinitionDraft(
      savedDraft(basics(), "login", { auth }),
    );
    expect(read?.state.auth).toMatchObject({
      ...auth,
      scopes: [],
      clientAuth: "body",
    });
  });

  it("an authorization code login also gets PKCE and no extra parameters", () => {
    expect(
      builderOfDefinitionDraft(savedDraft(basics(), "login", { auth: oauth }))
        ?.state.auth,
    ).toMatchObject({ pkce: true, authorizeParams: {} });
  });

  it.each([
    ["scopes that are no list", { ...oauth, scopes: "read" }],
    ["a token URL that is no text", { ...oauth, tokenUrl: 42 }],
  ])("%s: unreadable, never a crash", (_kind, auth) => {
    const draft = savedDraft(basics(), "login", { auth });
    expect(() => builderOfDefinitionDraft(draft)).not.toThrow();
    expect(builderOfDefinitionDraft(draft)).toBeNull();
  });

  it("opens on the Login step with the scopes empty", async () => {
    await open(savedDraft(basics(), "login", { auth: oauth }));
    expect(document.querySelector("section h2")?.textContent).toBe(
      en.steps.login,
    );
    expect(
      document.querySelector<HTMLInputElement>("#custom-api-scopes")?.value,
    ).toBe("");
  });
});

describe("a reopened draft's title (#1197)", () => {
  it("names the draft", async () => {
    await open(savedDraft(basics(), "login"));
    expect(byRole("heading", "Shop API")).not.toBeNull();
    expect(document.querySelector("h1")?.textContent).toBe("Shop API");
  });

  it("a new builder keeps its own title", async () => {
    await open(null);
    expect(document.querySelector("h1")?.textContent).toBe(en.title.new);
  });
});
