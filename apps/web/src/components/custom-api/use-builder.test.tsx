// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomApiDraft } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { DefinitionHeader } from "@/app/workspaces/[workspaceId]/custom-apis/[definitionId]/definition-header";
import {
  emptyBuilderState,
  resolveBuilderStep,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { mountI18n } from "@/lib/i18n/test-render";
import { dirtyChecks } from "@/lib/leave-check";
import { writeStoredBuilder } from "@/lib/custom-api-storage";
import { commonDe } from "@/messages/common/de";
import { commonEn } from "@/messages/common/en";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle, typeInto } from "@/test/interact";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import { CustomApiBuilder } from "./builder";
import { CustomApiRequestError } from "@/lib/custom-api";
import { builderEntry, builderPath, withQuery } from "./use-builder";
import type { BuilderClient } from "./builder-actions";
import { definitionFixture } from "./definition-fixture";
import { DRAFT, D, W } from "./test-fixtures";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace, refresh: () => {} }),
}));
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

// The builder's state and its step in the URL (plan Task 21): useBuilder
// behind the real CustomApiBuilder, in a browser-like document.

const en = customApiEn.customApi;
const LOCALES: Locale[] = ["en", "de"];
const labels = (locale: Locale) =>
  (locale === "de" ? customApiDe : customApiEn).customApi;
const NEW = `/workspaces/${W}/custom-apis/new`;

/** Basics and Login complete (no login), the Request not yet. */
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
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

/** The builder of a new custom API on `url`, with `state` loaded. */
async function mountNew(
  url: string,
  state: BuilderState,
  locale: Locale = "en",
) {
  window.history.replaceState(null, "", url);
  const api = client();
  ({ unmount } = await mountI18n(
    <CustomApiBuilder
      workspaceId={W}
      canEdit
      projects={[]}
      initial={{ state }}
      api={api as unknown as BuilderClient}
    />,
    locale,
  ));
  await settle();
  return api;
}

/** The step's own heading (the frame's title is the page's h1). */
const stepHeading = () => document.querySelector("section h2")?.textContent;

describe("useBuilder: the step in the URL", () => {
  it("?step=paging with an incomplete request resolves to request", async () => {
    // The rule, then the page.
    expect(resolveBuilderStep("paging", basics())).toBe("request");
    expect(resolveBuilderStep("login", basics())).toBe("login");
    expect(resolveBuilderStep("nope", basics())).toBe("basics");
    const replace = vi.spyOn(window.history, "replaceState");
    const pushState = vi.spyOn(window.history, "pushState");
    await mountNew(`${NEW}?step=paging`, basics());
    expect(stepHeading()).toBe(en.steps.request);
    expect(window.location.search).toBe("?step=request");
    // In place: Back does not return to the step that was not open.
    expect(replace).toHaveBeenCalled();
    expect(pushState).not.toHaveBeenCalled();
  });

  it("going to a later step pushes, resolving an unreachable step replaces", async () => {
    const api = await mountNew(NEW, basics());
    expect(stepHeading()).toBe(en.steps.basics);
    const before = window.history.length;
    await click(byRole("button", en.nav.continue));
    await settle();
    // The draft is created on entering Login, then the step gets an entry
    // of its own above Basics (the guard's extra entry, armed once the
    // draft made the builder dirty on its first entry, is taken over).
    expect(api.createDraft).toHaveBeenCalledOnce();
    expect(window.history.length).toBe(before + 1);
    expect(window.location.search).toBe(`?draft=${D}&step=login`);
    expect(
      (window.history.state as Record<string, unknown>).netricsPageStep,
    ).toBe(true);
    expect(stepHeading()).toBe(en.steps.login);
    // The focus is on the step's name.
    expect(document.activeElement?.textContent).toBe(en.steps.login);
    // A URL typed ahead of what is filled in (Forward onto it, or a link):
    // the first open step, in place of the entry.
    const replace = vi.spyOn(window.history, "replaceState");
    const pushState = vi.spyOn(window.history, "pushState");
    await act(async () => {
      window.history.pushState(null, "", `${NEW}?draft=${D}&step=review`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle();
    expect(stepHeading()).toBe(en.steps.request);
    expect(window.location.search).toBe(`?draft=${D}&step=request`);
    const to = (calls: unknown[][]) =>
      calls
        .map(([, , url]) => String(url))
        .filter((u) => u.includes("step=request"));
    expect(to(replace.mock.calls)).toEqual([`${NEW}?draft=${D}&step=request`]);
    expect(to(pushState.mock.calls)).toEqual([]);
  });

  it("Back in the browser shows the step of the entry, without a request", async () => {
    const api = await mountNew(NEW, basics());
    await click(byRole("button", en.nav.continue));
    await settle();
    expect(stepHeading()).toBe(en.steps.login);
    const calls = api.updateDraft.mock.calls.length;
    await act(async () => {
      window.history.replaceState(null, "", NEW);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle();
    expect(stepHeading()).toBe(en.steps.basics);
    expect(api.updateDraft.mock.calls.length).toBe(calls);
    // That entry was written before the draft existed: it gets the
    // draft's id in place (a reload there restores the draft), and the
    // next step's entry names it too.
    expect(window.location.search).toBe(`?draft=${D}`);
    await click(byRole("button", en.nav.continue));
    await settle();
    expect(window.location.search).toBe(`?draft=${D}&step=login`);
    expect(api.createDraft).toHaveBeenCalledOnce();
  });

  it.each(LOCALES)(
    "the Stepper links done steps only, and says each state (%s)",
    async (locale) => {
      const c = labels(locale);
      await mountNew(`${NEW}?step=login`, basics(), locale);
      const nav = byRole("navigation", c.stepper.label);
      const links = allByRole("link", undefined, nav).map((a) =>
        a.textContent?.replace(/\s+/g, " "),
      );
      expect(links).toEqual([`${c.steps.basics}, ${c.stepper.done}`]);
      expect(nav.querySelector('[aria-current="step"]')?.textContent).toContain(
        c.steps.login,
      );
      // Request and later: plain text, not yet available.
      expect(nav.textContent).toContain(
        `${c.steps.request}, ${c.stepper.upcoming}`,
      );
      expect(nav.textContent).toContain(
        c.stepper.stepOf.replace("{current}", "2").replace("{total}", "6"),
      );
    },
  );

  it("a second Save while one runs is ignored; a refused save keeps the input and shows one banner", async () => {
    const definition = definitionFixture();
    const api = client();
    let refuse: (cause: unknown) => void = () => {};
    api.saveDefinitionVersion.mockImplementation(
      () => new Promise((_, reject) => (refuse = reject)),
    );
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}?step=review`,
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(stepHeading()).toBe(en.steps.review);
    const save = byRole("button", en.review.saveVersion);
    await act(async () => {
      save.click();
      save.click();
    });
    expect(api.saveDefinitionVersion).toHaveBeenCalledOnce();
    await act(async () => refuse(new Error("offline")));
    await settle();
    expect(allByRole("alert").length).toBe(1);
    expect(push).not.toHaveBeenCalled();
    expect(stepHeading()).toBe(en.steps.review);
  });
});

describe("useBuilder: helpers", () => {
  it("builderEntry: the builder's own entries, not another tab of the definition", () => {
    const path = "/workspaces/w/custom-apis/d";
    const at = (query: string) => new URL(`https://x.test${path}${query}`);
    expect(builderEntry(at("?step=login"), path)).toBe(true);
    expect(builderEntry(at("?tab=builder&step=review"), path)).toBe(true);
    // An unknown tab shows the builder too.
    expect(builderEntry(at("?tab=nope"), path)).toBe(true);
    expect(builderEntry(at("?tab=connections"), path)).toBe(false);
    expect(builderEntry(at("?tab=history"), path)).toBe(false);
    expect(builderEntry(at(""), "/workspaces/w/custom-apis/e")).toBe(false);
  });

  it("withQuery keeps the other parameters and drops emptied ones", () => {
    expect(withQuery("?draft=d&tab=builder", { step: "login" })).toBe(
      "?draft=d&tab=builder&step=login",
    );
    expect(withQuery("?step=login", { step: null })).toBe("");
  });
});

describe("useBuilder: unsaved work", () => {
  it("the header's Archive asks once about unsaved builder edits; Stay archives nothing and keeps them", async () => {
    const definition = definitionFixture();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}`,
    );
    ({ unmount } = await mountI18n(
      <>
        <DefinitionHeader
          workspaceId={W}
          definition={definition}
          connectionCount={1}
          access={{ canCreate: true, canUpdate: true }}
        />
        <CustomApiBuilder
          workspaceId={W}
          definition={definition}
          canEdit
          projects={[]}
          api={client() as unknown as BuilderClient}
        />
      </>,
    ));
    await settle();
    const name = document.querySelector<HTMLInputElement>("#custom-api-name")!;
    await typeInto(name, "Shop API v2");
    await settle();
    await click(allByRole("button", en.menu.more)[0]!);
    for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
      await settle();
    await click(
      allByRole("menuitem").find(
        (item) => item.textContent === en.menu.archive,
      )!,
    );
    await click(
      byRole(
        "button",
        en.menu.archive,
        byRole("alertdialog", "Archive Shop API?"),
      ),
    );
    // One leave question, not one per guard.
    // No test login yet: the question is about unsaved changes.
    const questions = allByRole("alertdialog").filter((dialog) =>
      dialog.textContent?.includes(commonEn.common.leaveUnsaved),
    );
    expect(questions).toHaveLength(1);
    await click(byRole("button", /^(Stay|Bleiben)$/, questions[0]!));
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    expect(queryByRole("alertdialog")).toBeNull();
    expect(
      document.querySelector<HTMLInputElement>("#custom-api-name")!.value,
    ).toBe("Shop API v2");
  });

  it("a clean builder registers nothing: Archive asks only its own question", async () => {
    const definition = definitionFixture();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}`,
    );
    ({ unmount } = await mountI18n(
      <>
        <DefinitionHeader
          workspaceId={W}
          definition={definition}
          connectionCount={1}
          access={{ canCreate: true, canUpdate: true }}
        />
        <CustomApiBuilder
          workspaceId={W}
          definition={definition}
          canEdit
          projects={[]}
          api={client() as unknown as BuilderClient}
        />
      </>,
    ));
    await settle();
    await click(allByRole("button", en.menu.more)[0]!);
    for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
      await settle();
    await click(
      allByRole("menuitem").find(
        (item) => item.textContent === en.menu.archive,
      )!,
    );
    await click(
      byRole(
        "button",
        en.menu.archive,
        byRole("alertdialog", "Archive Shop API?"),
      ),
    );
    await settle();
    expect(document.body.textContent).not.toContain(
      commonEn.common.leaveUnsaved,
    );
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe("useBuilder: fix round 1", () => {
  const savedAt = (query = "") => {
    const definition = definitionFixture();
    window.history.replaceState(
      null,
      "",
      `/workspaces/${W}/custom-apis/${definition.id}${query}`,
    );
    return definition;
  };

  it("a secret typed alone on a saved definition is unsaved work: leaving asks", async () => {
    const definition = savedAt("?step=login");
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
    expect(stepHeading()).toBe(en.steps.login);
    expect(dirtyChecks()).toHaveLength(0);
    const token = document.querySelector<HTMLInputElement>(
      "#custom-api-secret-token",
    )!;
    await typeInto(token, "a-new-token");
    await settle();
    expect(dirtyChecks().length).toBeGreaterThan(0);
  });

  it("a ?draft= without a copy in this tab is dropped in place and asks nothing", async () => {
    window.history.replaceState(null, "", `${NEW}?draft=${D}&step=basics`);
    const api = client();
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        draftId={D}
        step="basics"
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(window.location.search).toBe("?step=basics");
    expect(dirtyChecks()).toHaveLength(0);
    expect(stepHeading()).toBe(en.steps.basics);
  });

  it("a session copy restored after a reload is unsaved work, on its step", async () => {
    writeStoredBuilder(W, D, {
      state: basics(),
      step: "login",
      definitionId: null,
      baseVersion: null,
    });
    window.history.replaceState(null, "", `${NEW}?draft=${D}`);
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        canEdit
        projects={[]}
        draftId={D}
        api={client() as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(stepHeading()).toBe(en.steps.login);
    expect(window.location.search).toBe(`?draft=${D}&step=login`);
    expect(dirtyChecks().length).toBeGreaterThan(0);
    writeStoredBuilder(W, D, null);
  });

  it("a saved version replaces the builder's entry, and the footer has no Save draft", async () => {
    const definition = savedAt("?step=review");
    const api = client();
    api.saveDefinitionVersion.mockResolvedValue({
      definition: { ...definition, currentVersion: 3 },
    } as never);
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    expect(document.body.textContent).not.toContain("Save draft");
    await click(byRole("button", en.review.saveVersion));
    await settle();
    expect(replace).toHaveBeenCalledWith(`/workspaces/${W}/custom-apis`);
    expect(push).not.toHaveBeenCalled();
  });

  it("writes the draft only onto its own entries, never onto the page it is left for", async () => {
    await mountNew(NEW, basics());
    await click(byRole("button", en.nav.continue));
    await settle();
    expect(window.location.search).toBe(`?draft=${D}&step=login`);
    // Leaving: the router shows the list's URL before the builder goes.
    await act(async () => {
      window.history.pushState(null, "", `/workspaces/${W}/custom-apis`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle();
    expect(window.location.search).toBe("");
  });

  it("a project that went missing is an ordinary refusal of Save mine anyway, not 'deleted' (#1207 N-1)", async () => {
    const definition = savedAt("?step=review");
    const api = client();
    api.saveDefinitionVersion.mockRejectedValueOnce(
      new CustomApiRequestError(409, "custom_api_definition_stale"),
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    await click(byRole("button", en.review.saveVersion));
    await settle();
    api.getDefinition.mockResolvedValue({
      definition: { ...definition, currentVersion: 7 },
    } as never);
    api.saveDefinitionVersion.mockRejectedValueOnce(
      new CustomApiRequestError(404, "project_not_found"),
    );
    const choice = () => byRole("alert", /Someone else saved this meanwhile/);
    await click(byRole("button", "Save mine anyway", choice()));
    await settle();
    expect(document.body.textContent).not.toContain("deleted this meanwhile");
    expect(byRole("button", "Save mine anyway", choice())).toBeTruthy();
  });

  it("a stale save opens the save conflict choice as one alert; Save mine anyway names the version there now (#1207)", async () => {
    const definition = savedAt("?step=review");
    const api = client();
    api.saveDefinitionVersion.mockRejectedValueOnce(
      new CustomApiRequestError(409, "custom_api_definition_stale"),
    );
    ({ unmount } = await mountI18n(
      <CustomApiBuilder
        workspaceId={W}
        definition={definition}
        canEdit
        projects={[]}
        api={api as unknown as BuilderClient}
      />,
    ));
    await settle();
    await click(byRole("button", en.review.saveVersion));
    await settle();
    expect(allByRole("alert")).toHaveLength(1);
    expect(byRole("alert", /Someone else saved this meanwhile/)).toBeTruthy();
    // Save stays possible, and only shows the choice again.
    await click(byRole("button", en.review.saveVersion));
    expect(api.saveDefinitionVersion).toHaveBeenCalledTimes(1);
    api.getDefinition.mockResolvedValue({
      definition: { ...definition, currentVersion: 7 },
    } as never);
    api.saveDefinitionVersion.mockResolvedValue({
      definition: { ...definition, currentVersion: 8 },
    } as never);
    await click(
      byRole(
        "button",
        "Save mine anyway",
        byRole("alert", /Someone else saved this meanwhile/),
      ),
    );
    await settle();
    expect(api.saveDefinitionVersion).toHaveBeenCalledTimes(2);
    expect(api.saveDefinitionVersion.mock.calls[1]![2]).toMatchObject({
      baseVersion: 7,
    });
    expect(replace).toHaveBeenCalledWith(`/workspaces/${W}/custom-apis`);
  });

  it("a modified click on a done step leaves it to the browser", async () => {
    const api = await mountNew(`${NEW}?step=login`, basics());
    const link = allByRole(
      "link",
      undefined,
      byRole("navigation", en.stepper.label),
    )[0]!;
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      metaKey: true,
    });
    await act(async () => link.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(api.updateDraft).not.toHaveBeenCalled();
    expect(stepHeading()).toBe(en.steps.login);
  });

  it("Archive with unsaved edits, then Leave: the archive goes out and no dialog stays", async () => {
    const definition = savedAt();
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            definition: { ...definition, archivedAt: "2026-12-12T10:00:00Z" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetch);
    ({ unmount } = await mountI18n(
      <>
        <DefinitionHeader
          workspaceId={W}
          definition={definition}
          connectionCount={1}
          access={{ canCreate: true, canUpdate: true }}
        />
        <CustomApiBuilder
          workspaceId={W}
          definition={definition}
          canEdit
          projects={[]}
          api={client() as unknown as BuilderClient}
        />
      </>,
    ));
    await settle();
    await typeInto(
      document.querySelector<HTMLInputElement>("#custom-api-name")!,
      "Shop API v2",
    );
    await settle();
    await click(allByRole("button", en.menu.more)[0]!);
    for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
      await settle();
    await click(
      allByRole("menuitem").find(
        (item) => item.textContent === en.menu.archive,
      )!,
    );
    await click(
      byRole(
        "button",
        en.menu.archive,
        byRole("alertdialog", "Archive Shop API?"),
      ),
    );
    const question = allByRole("alertdialog").find(
      (dialog) =>
        dialog.textContent?.includes(en.errors.leave) ||
        dialog.textContent?.includes("unsaved"),
    )!;
    await click(byRole("button", /^(Leave|Verlassen)$/, question));
    await settle(60);
    expect(fetch).toHaveBeenCalledOnce();
    expect(queryByRole("alertdialog")).toBeNull();
  });
});

describe("useBuilder: fix round 2", () => {
  it.each(LOCALES)(
    "the leave question names the test login only when one was given (%s)",
    async (locale) => {
      const c = labels(locale);
      const common = (locale === "de" ? commonDe : commonEn).common;
      const ask = async (state: BuilderState) => {
        window.history.replaceState(null, "", NEW);
        ({ unmount } = await mountI18n(
          <>
            <a href="/elsewhere">away</a>
            <CustomApiBuilder
              workspaceId={W}
              canEdit
              projects={[]}
              draftId={null}
              initial={{ state }}
              api={client() as unknown as BuilderClient}
            />
          </>,
          locale,
        ));
        await settle();
        await typeInto(
          document.querySelector<HTMLInputElement>("#custom-api-name")!,
          "Edited API",
        );
        await settle();
        await click(
          document.querySelector<HTMLAnchorElement>("a[href='/elsewhere']")!,
        );
        const text = allByRole("alertdialog")
          .map((dialog) => dialog.textContent)
          .join(" ");
        await unmount?.();
        unmount = null;
        return text;
      };
      // "No login" (a draft may exist, but no login was given).
      const none = await ask(basics());
      expect(none).toContain(common.leaveUnsaved);
      expect(none).not.toContain(c.errors.leave);
      // A login stored on the draft.
      const withLogin = await ask({
        ...basics(),
        auth: { type: "bearer", headerName: "Authorization", prefix: "Bearer" },
        secretsSet: ["token"],
      } as BuilderState);
      expect(withLogin).toContain(c.errors.leave);
    },
  );

  it("the builder's own path does not depend on the URL at its first render", async () => {
    expect(builderPath(W, null)).toBe(NEW);
    expect(builderPath(W, "d")).toBe(`/workspaces/${W}/custom-apis/d`);
    // Entered without a loading boundary: the list's URL is still shown
    // when the builder first renders.
    const api = await mountNew(`/workspaces/${W}/custom-apis`, basics());
    await act(async () => {
      window.history.pushState(null, "", NEW);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle();
    await click(byRole("button", en.nav.continue));
    await settle();
    expect(api.createDraft).toHaveBeenCalledOnce();
    // Back onto the entry written before the draft: it gets the draft.
    await act(async () => {
      window.history.replaceState(null, "", NEW);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle();
    expect(window.location.search).toBe(`?draft=${D}`);
  });
});
