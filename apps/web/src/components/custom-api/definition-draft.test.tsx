// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CustomApiDefinitionDraft,
  CustomApiDefinitionResponse,
  CustomApiDraft,
} from "@netrics/contracts";

import { emptyBuilderState, type BuilderState } from "@/lib/custom-api-builder";
import {
  builderOfDefinitionDraft,
  definitionDraftInput,
} from "@/lib/custom-api-storage";
import { CustomApiRequestError } from "@/lib/custom-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { dirtyChecks } from "@/lib/leave-check";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byRole, hasText } from "@/test/roles";

import { CustomApiBuilder } from "./builder";
import { saveAndConnect, type BuilderClient } from "./builder-actions";
import { definitionFixture } from "./definition-fixture";
import { editedPart } from "./use-builder";
import { DRAFT, D, W } from "./test-fixtures";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace, refresh: () => {} }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => notify }));

// Drafts of definitions (#1188): the builder's input saved on the server
// from any step, restored where it was left; the builder is dirty while
// it differs from what is saved.

const en = customApiEn.customApi;
const NEW = `/workspaces/${W}/custom-apis/new`;
const SAVED = "33333333-3333-4333-8333-333333333333";

function basics(): BuilderState {
  return {
    ...emptyBuilderState("en", "Europe/Berlin"),
    name: "Shop API",
    environments: [
      {
        id: "production",
        name: "Production",
        baseUrl: "https://api.example.test",
      },
    ],
  };
}

function savedDraft(
  state: BuilderState,
  step: CustomApiDefinitionDraft["step"],
): CustomApiDefinitionDraft {
  const input = definitionDraftInput(state, step);
  return {
    id: SAVED,
    name: input.name,
    projectId: null,
    step,
    version: input.version,
    state: input.state as CustomApiDefinitionDraft["state"],
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  };
}

function client() {
  const login: CustomApiDraft = { ...DRAFT, secretsSet: [] };
  const stored = (body: { name: string; step: string; state: unknown }) =>
    ({
      ...savedDraft(basics(), "basics"),
      name: body.name,
      step: body.step,
      state: body.state,
    }) as CustomApiDefinitionDraft;
  return {
    createDraft: vi.fn(async () => login),
    updateDraft: vi.fn(async () => login),
    deleteDraft: vi.fn(async () => {}),
    testDraft: vi.fn(),
    promoteDraft: vi.fn(async () => ({ connectionId: "c1" })),
    createDefinition: vi.fn(),
    saveDefinitionVersion: vi.fn(),
    getDefinition: vi.fn(),
    startCustomOAuth: vi.fn(),
    createDefinitionDraft: vi.fn(async (_w: string, body) => stored(body)),
    saveDefinitionDraft: vi.fn(async (_w: string, _id: string, body) =>
      stored(body),
    ),
    finishDefinitionDraft: vi.fn(),
  } satisfies Record<keyof BuilderClient, unknown>;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  replace.mockClear();
  notify.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

const stepHeading = () => document.querySelector("section h2")?.textContent;
const nameInput = () =>
  document.querySelector<HTMLInputElement>("#custom-api-name")!;

describe("a draft's input", () => {
  it("keeps every step's input, but no test answer, stored secret or secret value", () => {
    const state: BuilderState = {
      ...basics(),
      secretsSet: ["apiKey"],
      variables: [
        { id: "tenant", label: "Tenant", secret: true, value: "" },
        { id: "account", label: "Account", secret: false, value: "acc-1" },
      ],
      lastTest: { ok: true } as BuilderState["lastTest"],
    };
    const input = definitionDraftInput(state, "request");
    expect(input).toMatchObject({ name: "Shop API", step: "request" });
    expect(input.state).not.toHaveProperty("lastTest");
    expect(input.state).not.toHaveProperty("secretsSet");
    const restored = builderOfDefinitionDraft(savedDraft(state, "request"));
    expect(restored?.step).toBe("request");
    expect(restored?.state.secretsSet).toEqual([]);
    expect(restored?.state.lastTest).toBeNull();
    expect(editedPart(restored!.state)).toBe(editedPart(state));
  });

  it("restores nothing from a record in another shape", () => {
    expect(
      builderOfDefinitionDraft({
        ...savedDraft(basics(), "basics"),
        state: { name: "No stream" },
      }),
    ).toBeNull();
  });
});

describe("Save draft in the builder", () => {
  it("saves a new builder's input with its step, then leaving asks nothing", async () => {
    window.history.replaceState(null, "", NEW);
    const api = client();
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    // No name yet: it says why it cannot save.
    const save = byRole("button", en.nav.saveDraft);
    expect(
      save.getAttribute("aria-disabled") ?? save.hasAttribute("disabled"),
    ).toBeTruthy();
    await typeInto(nameInput(), "Half an API");
    await settle();
    expect(dirtyChecks().length).toBeGreaterThan(0);
    await click(byRole("button", en.nav.saveDraft));
    await settle();
    expect(api.createDefinitionDraft).toHaveBeenCalledOnce();
    const [, body] = api.createDefinitionDraft.mock.calls[0]!;
    expect(body).toMatchObject({ name: "Half an API", step: "basics" });
    expect(dirtyChecks()).toHaveLength(0);
    expect(window.location.search).toBe(`?resume=${SAVED}`);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "success", title: en.nav.draftSaved }),
    );
    // A change after the save is unsaved again; saving it updates the
    // same draft.
    await typeInto(nameInput(), "Half an API, renamed");
    await settle();
    expect(dirtyChecks().length).toBeGreaterThan(0);
    await click(byRole("button", en.nav.saveDraft));
    await settle();
    expect(api.saveDefinitionDraft).toHaveBeenCalledOnce();
    expect(api.saveDefinitionDraft.mock.calls[0]![1]).toBe(SAVED);
    expect(api.createDefinitionDraft).toHaveBeenCalledOnce();
    expect(dirtyChecks()).toHaveLength(0);
  });

  it("continues a saved draft at its step with its input, not dirty", async () => {
    const state = basics();
    window.history.replaceState(null, "", `${NEW}?resume=${SAVED}`);
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        savedDraft={savedDraft(state, "login")}
        api={client() as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(stepHeading()).toBe(en.steps.login);
    expect(window.location.search).toBe(`?resume=${SAVED}&step=login`);
    expect(dirtyChecks()).toHaveLength(0);
    await click(byRole("button", en.nav.back));
    await settle();
    expect(nameInput().value).toBe("Shop API");
    expect(dirtyChecks()).toHaveLength(0);
  });

  it("finishing a saved draft finishes it instead of creating another definition", async () => {
    const api = client();
    const definition = definitionFixture();
    api.finishDefinitionDraft.mockResolvedValue({
      definition: { ...definition, id: SAVED },
    } as CustomApiDefinitionResponse as never);
    const result = await saveAndConnect(api as unknown as BuilderClient, {
      workspaceId: W,
      draftId: D,
      definitionDraftId: SAVED,
      state: basics(),
    });
    expect(api.createDefinition).not.toHaveBeenCalled();
    expect(api.finishDefinitionDraft).toHaveBeenCalledWith(
      W,
      SAVED,
      expect.objectContaining({
        document: expect.objectContaining({ name: "Shop API" }),
      }),
    );
    expect(api.promoteDraft).toHaveBeenCalledWith(
      W,
      D,
      expect.objectContaining({ definitionId: SAVED }),
    );
    expect(result).toEqual({ kind: "connected", connectionId: "c1" });
  });

  it("is not offered while editing a saved definition", async () => {
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definitionFixture().id}`,
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definitionFixture()}
        canEdit
        projects={[]}
        api={client() as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(document.body.textContent).not.toContain(en.nav.saveDraft);
  });

  it("says Save draft in German too", () => {
    expect(customApiDe.customApi.nav.saveDraft).toBe("Entwurf speichern");
  });
});

describe("a saved draft's shape version (#1188 review)", () => {
  it("is written with the input", () => {
    expect(definitionDraftInput(basics(), "basics").version).toBe(2);
  });

  it("upgrades a draft of an older shape", () => {
    const state = basics();
    const { method: _method, body: _body, ...stream } = state.stream;
    const restored = builderOfDefinitionDraft({
      step: "request",
      version: 1,
      state: {
        ...state,
        stream: {
          ...stream,
          path: "/query",
          post: {
            method: "POST",
            body: { kind: "json", value: { q: 1 }, readOnlyConfirmed: true },
          },
        },
      } as unknown as CustomApiDefinitionDraft["state"],
    });
    expect(restored?.step).toBe("request");
    expect(restored?.state.stream.method).toBe("POST");
    expect(JSON.parse(restored!.state.stream.body.json)).toEqual({ q: 1 });
  });

  it.each([
    ["a newer shape", 3],
    ["no version", 0],
  ])("reads nothing of %s", (_kind, version) => {
    expect(
      builderOfDefinitionDraft({ ...savedDraft(basics(), "basics"), version }),
    ).toBeNull();
  });

  it.each([
    ["an empty stream", { stream: {} }],
    ["fields that are no list", { stream: { fields: "x" } }],
    ["no environments", { environments: [] }],
    ["a variable without a name", { variables: [{ secret: false }] }],
  ])(
    "reads a malformed record (%s) as unreadable, without throwing",
    (_kind, patch) => {
      const draft = savedDraft(basics(), "basics");
      const state = {
        ...draft.state,
        ...patch,
        stream: {
          ...(draft.state.stream as object),
          ...(patch as { stream?: object }).stream,
        },
      };
      if ("stream" in patch && Object.keys(patch.stream).length === 0)
        state.stream = {};
      expect(() =>
        builderOfDefinitionDraft({ ...draft, state: state as never }),
      ).not.toThrow();
      expect(
        builderOfDefinitionDraft({ ...draft, state: state as never }),
      ).toBeNull();
    },
  );

  it.each([
    ["a newer shape", { version: 3 }],
    ["a malformed record", { state: { name: "Broken", stream: {} } }],
  ])(
    "opening %s says it cannot be read, and Save draft never overwrites it",
    async (_kind, patch) => {
      window.history.replaceState(null, "", `${NEW}?resume=${SAVED}`);
      const api = client();
      ({ unmount } = await mountI18n(
        <CustomApiBuilder
          workspaceId={W}
          canEdit
          projects={[]}
          savedDraft={
            {
              ...savedDraft(basics(), "login"),
              ...patch,
            } as CustomApiDefinitionDraft
          }
          api={api as unknown as BuilderClient}
        />,
      ));
      await settle();
      expect(hasText(en.nav.draftUnreadable)).toBe(true);
      expect(stepHeading()).toBe(en.steps.basics);
      await typeInto(nameInput(), "A fresh start");
      await settle();
      await click(byRole("button", en.nav.saveDraft));
      await settle();
      expect(api.saveDefinitionDraft).not.toHaveBeenCalled();
      expect(api.createDefinitionDraft).toHaveBeenCalledOnce();
    },
  );
});

describe("a draft refused for a login shows it at its field (#1188 review)", () => {
  it("puts the server's words under the Authorization header's name", async () => {
    const state: BuilderState = {
      ...basics(),
      stream: {
        ...basics().stream,
        headers: [{ key: "Authorization", value: "Bearer sk_live_x" }],
      },
    };
    window.history.replaceState(null, "", `${NEW}?step=request`);
    const api = client();
    const words = "This header cannot be set: the login method sends the login";
    api.createDefinitionDraft.mockRejectedValue(
      new CustomApiRequestError(400, "custom_api_definition_draft_secret", [
        {
          path: "streams.0.request.headers.Authorization",
          code: "draft_credential",
          message: words,
        },
      ]),
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        initial={{ state, step: "request" }}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(stepHeading()).toBe(en.steps.request);
    await click(byRole("button", en.nav.saveDraft));
    await settle();
    const name = document.querySelector<HTMLInputElement>(
      "#custom-api-headers-0-name",
    )!;
    expect(accessibleDescription(name)).toContain(words);
    expect(api.saveDefinitionDraft).not.toHaveBeenCalled();
  });
});
