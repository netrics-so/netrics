// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomApiDraft } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { CustomApiRequestError } from "@/lib/custom-api";
import {
  EMPTY_BODY,
  emptyBuilderState,
  type BuilderState,
  type BuilderStep,
} from "@/lib/custom-api-builder";
import { fieldIssues } from "@/lib/custom-api-field-issues";
import { mountI18n } from "@/lib/i18n/test-render";
import { dirtyChecks } from "@/lib/leave-check";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byRole, queryByRole } from "@/test/roles";

import { CustomApiBuilder } from "./builder";
import type { BuilderClient } from "./builder-actions";
import { newEnvironmentName } from "./step-basics";
import { definitionFixture } from "./definition-fixture";
import { DRAFT, D, W } from "./test-fixtures";
import { editedPart, unsavedWork } from "./use-builder";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh: () => {} }),
}));
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

// The Basics, Login and Request steps on @netrics/ui (plan Task 22): the
// issues at their fields, the read-only question, Discard and "unsaved".

const en = customApiEn.customApi;
const labels = (locale: Locale) =>
  (locale === "de" ? customApiDe : customApiEn).customApi;
const NEW = `/workspaces/${W}/custom-apis/new`;

function basics(baseUrl = "https://api.example.test"): BuilderState {
  return {
    ...emptyBuilderState("en", "Europe/Berlin"),
    name: "Shop API",
    environments: [{ id: "production", name: "Production", baseUrl }],
  };
}

function client(draft: Partial<CustomApiDraft> = {}) {
  const answer = { ...DRAFT, secretsSet: [], ...draft };
  return {
    createDraft: vi.fn(async () => answer),
    updateDraft: vi.fn(async () => answer),
    deleteDraft: vi.fn(async () => {}),
    testDraft: vi.fn(),
    promoteDraft: vi.fn(),
    createDefinition: vi.fn(),
    saveDefinitionVersion: vi.fn(),
    getDefinition: vi.fn(),
    startCustomOAuth: vi.fn(),
    createDefinitionDraft: vi.fn(),
    saveDefinitionDraft: vi.fn(),
    finishDefinitionDraft: vi.fn(),
  } satisfies Record<keyof BuilderClient, unknown>;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => push.mockClear());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
  document.body.innerHTML = "";
});

async function mountNew(
  state: BuilderState,
  step: BuilderStep = "basics",
  locale: Locale = "en",
  api = client(),
) {
  window.history.replaceState(null, "", `${NEW}?step=${step}`);
  ({ unmount } = await mountI18n(
    <CustomApiBuilder
      workspaceId={W}
      canEdit
      projects={[]}
      initial={{ state, step }}
      api={api as unknown as BuilderClient}
    />,
    locale,
  ));
  await settle();
  return api;
}

const field = (id: string) => document.getElementById(id) as HTMLElement;

describe("the builder's steps: issues at their fields", () => {
  it.each<Locale>(["en", "de"])(
    "a step's issue is linked to its field by aria-describedby (%s)",
    async (locale) => {
      const c = labels(locale);
      await mountNew(basics("http://api.example.test"), "basics", locale);
      const baseUrl = field("custom-api-base-url-0");
      // A wrong value says so at once, at the field.
      expect(baseUrl.getAttribute("aria-invalid")).toBe("true");
      expect(accessibleDescription(baseUrl)).toContain(c.issues.baseUrlHttps);
      // "Before you continue" names it and links to the field.
      const list = byRole("group", c.nav.before);
      const link = byRole("link", c.issues.baseUrlHttps, list);
      await click(link);
      expect(document.activeElement).toBe(baseUrl);
      // Continue says how many things are open.
      const next = byRole("button", c.nav.continue);
      expect(next.getAttribute("aria-disabled")).toBe("true");
      expect(accessibleDescription(next)).toContain(
        locale === "en" ? "1 thing is still open" : "Noch 1 Punkt offen",
      );
    },
  );

  it("an empty required field says what it needs once it was left", async () => {
    await mountNew({ ...basics(), name: "" });
    const name = field("custom-api-name");
    expect(name.getAttribute("aria-invalid")).toBeNull();
    await click(name);
    name.focus();
    name.blur();
    await settle();
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toContain(en.issues.nameRequired);
  });

  it("the list goes once nothing is open", async () => {
    await mountNew({ ...basics(), name: "" });
    expect(queryByRole("group", en.nav.before)).not.toBeNull();
    await typeInto(field("custom-api-name"), "Shop API");
    await settle();
    expect(queryByRole("group", en.nav.before)).toBeNull();
    expect(
      byRole("button", en.nav.continue).getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("refuses two environments of the same name at the second one", () => {
    const state: BuilderState = {
      ...basics(),
      environments: [
        { id: "production", name: "Production", baseUrl: "https://a.test" },
        { id: "staging", name: "Staging", baseUrl: "https://b.test" },
        { id: "staging-2", name: " staging ", baseUrl: "https://c.test" },
      ],
    };
    expect(fieldIssues(state, "basics")).toEqual([
      expect.objectContaining({
        field: "custom-api-env-name-2",
        key: "issues.environmentDuplicate",
      }),
    ]);
    // "Add environment" picks a name no environment has.
    expect(newEnvironmentName("Staging", state.environments)).toBe("Staging 2");
  });

  it("keeps invalid JSON as typed and marks it at the body field", async () => {
    const state = basics();
    await mountNew(
      {
        ...state,
        stream: {
          ...state.stream,
          path: "/query",
          method: "POST",
          body: { ...EMPTY_BODY, kind: "json", json: "{}" },
        },
      },
      "request",
    );
    const body = field("custom-api-body-json") as HTMLTextAreaElement;
    // A code editor: a long line scrolls inside it, never widening the step.
    expect(body.getAttribute("wrap")).toBe("off");
    expect(body.dataset.code).toBe("true");
    const typed = `{ "kind": "ItemsQuery", "q": "${"x".repeat(2000)}"`;
    await typeInto(body, typed);
    await settle();
    expect(body.value).toBe(typed);
    expect(body.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(body)).toContain(en.request.bodyErrors.syntax);
  });

  it("shows a refusal that names a field at that field, not in a banner", async () => {
    const api = client();
    api.updateDraft.mockRejectedValueOnce(
      new CustomApiRequestError(400, "custom_api_definition_invalid", [
        {
          path: "auth.tokenUrl",
          code: "invalid",
          message: "The token URL must use https.",
        },
      ]),
    );
    const state: BuilderState = {
      ...basics(),
      auth: {
        type: "oauth_client_credentials",
        tokenUrl: "https://auth.example.test/token",
        scopes: [],
        clientAuth: "body",
      },
    };
    window.history.replaceState(null, "", `${NEW}?step=login&draft=${D}`);
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        draftId={D}
        initial={{ state, step: "login" }}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    await typeInto(field("custom-api-secret-clientId"), "client-1");
    await typeInto(field("custom-api-secret-clientSecret"), "secret-1");
    await click(byRole("button", en.login.save));
    const tokenUrl = field("custom-api-token-url");
    expect(accessibleDescription(tokenUrl)).toContain(
      "The token URL must use https.",
    );
    expect(queryByRole("alert")).toBeNull();
    // Changing the field ends the refusal there (the user is fixing it).
    await typeInto(tokenUrl, "https://auth.example.test/oauth/token");
    await settle();
    expect(accessibleDescription(tokenUrl)).not.toContain(
      "The token URL must use https.",
    );
    expect(tokenUrl.getAttribute("aria-invalid")).toBeNull();
  });
});

describe("the builder's steps: Discard", () => {
  it("leaves a clean builder without a question", async () => {
    const api = await mountNew(emptyBuilderState("en", "UTC"));
    await click(byRole("button", en.nav.discard));
    expect(queryByRole("alertdialog")).toBeNull();
    expect(push).toHaveBeenCalledWith(`/workspaces/${W}/custom-apis`);
    expect(api.deleteDraft).not.toHaveBeenCalled();
  });

  it("asks before it drops unsaved work; Keep editing keeps it", async () => {
    await mountNew(basics());
    await typeInto(field("custom-api-name"), "Shop API v2");
    await settle();
    await click(byRole("button", en.nav.discard));
    // A new custom API: the question says the draft is dropped.
    const dialog = byRole("alertdialog", en.discard.title);
    expect(dialog.textContent).toContain(en.discard.text);
    await click(byRole("button", en.discard.cancel, dialog));
    expect(push).not.toHaveBeenCalled();
    expect((field("custom-api-name") as HTMLInputElement).value).toBe(
      "Shop API v2",
    );
  });

  it("says that the test login is deleted when one exists, and deletes it", async () => {
    window.history.replaceState(null, "", `${NEW}?step=login&draft=${D}`);
    const api = client();
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        draftId={D}
        initial={{
          state: {
            ...basics(),
            auth: { type: "bearer", headerName: "Authorization", prefix: "" },
            secretsSet: ["token"],
          },
          step: "login",
        }}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    await click(byRole("button", en.nav.discard));
    const dialog = byRole("alertdialog", en.discard.title);
    expect(dialog.textContent).toContain(en.discard.textLogin);
    await click(byRole("button", en.discard.confirm, dialog));
    await settle();
    expect(api.deleteDraft).toHaveBeenCalledWith(W, D);
    expect(push).toHaveBeenCalledWith(`/workspaces/${W}/custom-apis`);
  });
});

describe("the builder's steps: Discard on a saved custom API", () => {
  it.each<Locale>(["en", "de"])(
    "asks about the changes only, never the saved custom API (%s)",
    async (locale) => {
      const c = labels(locale);
      const definition = definitionFixture();
      window.history.replaceState(
        null,
        "",
        `/workspaces/${W}/custom-apis/${definition.id}?step=basics`,
      );
      ({ unmount } = await mountI18n(
        <CustomApiBuilder
          workspaceId={W}
          definition={definition}
          canEdit
          projects={[]}
          api={client() as unknown as BuilderClient}
        />,
        locale,
      ));
      await settle();
      await typeInto(field("custom-api-name"), "Shop API v2");
      await settle();
      await click(byRole("button", c.nav.discard));
      const dialog = byRole("alertdialog", c.discard.titleSaved);
      expect(dialog.textContent).toContain(c.discard.textSaved);
      expect(dialog.textContent).not.toContain(c.discard.title);
      expect(byRole("button", c.discard.confirmSaved, dialog)).toBeTruthy();
      await click(byRole("button", c.discard.cancel, dialog));
      expect(push).not.toHaveBeenCalled();
    },
  );

  it("names the deleted test login when one exists", async () => {
    const definition = definitionFixture();
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}?step=login&draft=${D}`,
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        draftId={D}
        initial={{
          state: {
            ...basics(),
            auth: { type: "bearer", headerName: "Authorization", prefix: "" },
            secretsSet: ["token"],
          },
          step: "login",
        }}
        api={client() as unknown as BuilderClient}
      />,
    ));
    await settle();
    await click(byRole("button", en.nav.discard));
    const dialog = byRole("alertdialog", en.discard.titleSaved);
    expect(dialog.textContent).toContain(en.discard.textSavedLogin);
  });
});

describe("the builder's steps: unsaved means differs from where it started", () => {
  it("compares the edited part only (not the stored secret names or the last test)", () => {
    const start = basics();
    expect(unsavedWork({ ...start, secretsSet: ["token"] }, start, {})).toBe(
      false,
    );
    expect(unsavedWork({ ...start, name: "Other" }, start, {})).toBe(true);
    expect(unsavedWork(start, start, { token: "typed" })).toBe(true);
    expect(unsavedWork(start, start, { token: "" })).toBe(false);
    expect(editedPart({ ...start, lastTest: null })).toBe(editedPart(start));
  });

  it("typing into a field and putting the old value back asks nothing", async () => {
    await mountNew(basics());
    const name = field("custom-api-name");
    await typeInto(name, "Shop API v2");
    await settle();
    expect(dirtyChecks().length).toBeGreaterThan(0);
    await typeInto(name, "Shop API");
    await settle();
    expect(dirtyChecks()).toHaveLength(0);
  });

  it("a saved definition edited and restored is clean again", async () => {
    const definition = definitionFixture();
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}?step=basics`,
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        api={client() as unknown as BuilderClient}
      />,
    ));
    await settle();
    const name = field("custom-api-name");
    expect(dirtyChecks()).toHaveLength(0);
    await typeInto(name, "Shop API!");
    await settle();
    expect(dirtyChecks().length).toBeGreaterThan(0);
    await typeInto(name, "Shop API");
    await settle();
    expect(dirtyChecks()).toHaveLength(0);
  });
});
