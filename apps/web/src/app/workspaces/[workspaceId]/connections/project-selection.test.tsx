// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
  SelectedResource,
} from "@netrics/contracts";
import { can, WORKSPACE_ROLES, type Locale } from "@netrics/domain";

import { AppPicker } from "./app-picker";
import {
  ProjectSelection,
  ProjectSelectionEditor,
  pickerState,
  selectionSavable,
  SYNCED_SHOWN,
  SYNCED_STEP,
  SyncedProjects,
  SyncedProjectsReadOnly,
  syncedPage,
} from "./project-selection";
import { apiErrorMessage, ApiError } from "@/lib/api";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import {
  accessibleDescription,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// The synced projects of a connection (#782), in English and German.

let mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const unmount of mounted) await unmount();
  mounted = [];
  document.body.innerHTML = "";
});
/** Mounts `ui` in a DOM and returns its container, for role queries. */
async function view(ui: ReactNode, locale: Locale = "en") {
  const before = new Set(document.body.children);
  const { unmount } = await mountI18n(ui, locale);
  mounted.push(unmount);
  return [...document.body.children].find(
    (element) => !before.has(element),
  ) as HTMLElement;
}
const items = (within: HTMLElement) =>
  allByRole("listitem", undefined, within).map((item) => item.textContent);

const connector = {
  id: "vercel",
  configSchema: {
    type: "object",
    properties: { teamId: { type: "string", title: "Team ID" } },
  },
} as unknown as ConnectorCatalogEntry;

function render(
  locale: Locale,
  config: Record<string, unknown>,
  synced?: SelectedResource[] | null,
) {
  return renderI18n(
    <ProjectSelection
      workspaceId="w"
      connection={{ id: "c", config } as unknown as ConnectionDetail}
      connector={connector}
      synced={synced}
    />,
    locale,
  );
}

describe("project selection (#782)", () => {
  it("offers the change and says that removed projects keep their data", () => {
    const en = render("en", {});
    expect(en).toContain("Synced projects");
    expect(en).toContain("the data already collected is kept");
    expect(en).toContain("Change project selection");
    const de = render("de", {});
    expect(de).toContain("Synchronisierte Projekte");
    expect(de).toContain("bereits importierte Daten bleiben erhalten");
    expect(de).toContain("Projektauswahl ändern");
  });

  it("a refused check still opens the picker, so failing projects can be removed", () => {
    // The token no longer lists the selected project: Vercel's check
    // refuses, and the stored selection must stay reachable.
    const refused = pickerState({
      check: { ok: false, message: "The token no longer has access." },
      resources: [],
      selection: ["prj_a"],
    });
    expect(refused).toEqual({
      resources: [],
      selection: ["prj_a"],
      refusal: "The token no longer has access.",
    });
    // The picker lists the stored project as not listed, to be unticked.
    const html = renderI18n(
      <AppPicker
        texts="connections.projects"
        resources={refused.resources}
        value={refused.selection}
        onChange={() => {}}
      />,
      "en",
    );
    expect(html).toContain("prj_a");
    expect(html).toContain("Not currently listed");
    expect(html).toContain("Clear selection");
  });

  it("offers a project without Web Analytics, marked as deployments only (#871)", () => {
    const state = pickerState({
      check: { ok: true },
      resources: [
        { id: "prj_a", name: "alpha-site", kind: "project" },
        {
          id: "prj_g",
          name: "gamma-docs",
          kind: "project",
          metadata: { webAnalytics: false },
        },
      ],
      selection: ["prj_a", "prj_g"],
    });
    expect(state.refusal).toBeNull();
    expect(state.resources.map((resource) => resource.id)).toEqual([
      "prj_a",
      "prj_g",
    ]);
    expect(state.selection).toEqual(["prj_a", "prj_g"]);
    for (const [locale, note] of [
      ["en", "Deployments only: Web Analytics is not enabled"],
      ["de", "Nur Deployments: Web Analytics ist nicht aktiviert"],
    ] as const) {
      const html = renderI18n(
        <ProjectSelectionEditor
          resources={state.resources}
          refusal={null}
          selection={state.selection}
          dirty={false}
          pending={null}
          onChange={() => {}}
          onCancel={() => {}}
        />,
        locale,
      );
      expect(html).toContain("gamma-docs");
      expect(html).toContain(note);
      // Only the project without Web Analytics carries the note.
      expect(html.split(note)).toHaveLength(2);
    }
  });

  it("the picker names projects, with their IDs beside the names", () => {
    const picker = (locale: Locale) =>
      renderI18n(
        <AppPicker
          texts="connections.projects"
          resources={[{ id: "prj_a", name: "alpha-site", kind: "project" }]}
          value={["prj_a", "prj_gone"]}
          onChange={() => {}}
        />,
        locale,
      );
    const en = picker("en");
    expect(en).toContain("Projects to sync");
    expect(en).toContain("alpha-site");
    expect(en).toContain("prj_a");
    expect(en).toContain("2 projects selected");
    expect(en).toContain("Not currently listed");
    expect(en).not.toContain("apps");
    const de = picker("de");
    expect(de).toContain("Projekte für die Synchronisierung");
    expect(de).toContain("2 Projekte ausgewählt");
    expect(de).not.toContain("Apps");
  });
});

describe("the synced projects up front, and at least one required (#854)", () => {
  it("names the synced projects without loading the list, IDs where no name is known", async () => {
    const synced = [
      { id: "prj_a", name: "alpha-site" },
      { id: "prj_b", name: null },
    ];
    const en = render("en", {}, synced);
    expect(en).toContain("Selected projects (2):");
    // The configured selection, not a promise of data: a project is only
    // synced while the token sees it; its analytics while enabled.
    expect(en).toContain(
      "A selected project is only synced while the token can see it; its Web Analytics only while they are enabled.",
    );
    expect(en).not.toContain("are synced");
    expect(
      items(
        await view(
          <ProjectSelection
            workspaceId="w"
            connection={{ id: "c", config: {} } as unknown as ConnectionDetail}
            connector={connector}
            synced={synced}
          />,
        ),
      ),
    ).toEqual(["alpha-site", "prj_b"]);
    // A named project is shown by its name only.
    expect(en).not.toContain("prj_a");
    expect(en).toContain("Change project selection");
    const de = render("de", {}, synced);
    expect(
      items(
        await view(
          <ProjectSelection
            workspaceId="w"
            connection={{ id: "c", config: {} } as unknown as ConnectionDetail}
            connector={connector}
            synced={synced}
          />,
          "de",
        ),
      ),
    ).toEqual(["alpha-site", "prj_b"]);
    expect(de).toContain("Ausgewählte Projekte (2):");
    expect(de).toContain(
      "Ein ausgewähltes Projekt wird nur synchronisiert, solange das Token es sehen kann; seine Web Analytics nur, solange sie aktiviert sind.",
    );
    expect(render("en", {}, [synced[0]!])).toContain("Selected project (1):");
    expect(render("de", {}, [synced[0]!])).toContain(
      "Ausgewähltes Projekt (1):",
    );
  });

  it("says all projects when no selection is stored", () => {
    // Qualified: the team of the settings; without Web Analytics, deployments only (#871).
    const en = render("en", {}, null);
    expect(en).toContain("Selection: all current and future projects.");
    expect(en).toContain(
      "Synced are the projects the token lists (for the Team ID in the settings, if one is set); projects without Web Analytics are synced for their deployments only.",
    );
    const de = render("de", {}, null);
    expect(de).toContain("Auswahl: alle aktuellen und zukünftigen Projekte.");
    expect(de).toContain(
      "von Projekten ohne Web Analytics nur die Deployments.",
    );
  });

  it("says nothing about the selection while it is unknown", async () => {
    // An API from before the field: no claim either way.
    const en = render("en", {});
    expect(en).not.toContain("Selected project");
    expect(en).not.toContain("Selection:");
    expect(en).not.toContain("No project is selected");
    expect(
      queryByRole(
        "list",
        undefined,
        await view(
          <ProjectSelection
            workspaceId="w"
            connection={{ id: "c", config: {} } as unknown as ConnectionDetail}
            connector={connector}
            synced={undefined}
          />,
        ),
      ),
    ).toBeNull();
  });

  it("a stored empty selection collects nothing and says how to fix it", async () => {
    const en = render("en", {}, []);
    expect(en).toContain(
      "No project is selected, so this connection collects nothing new.",
    );
    expect(en).toContain(
      "Use “Change project selection” to choose at least one project (or all projects); the data already collected is kept.",
    );
    // Deleting is no way to keep the history: it goes with the connection.
    expect(en).toContain(
      "Deleting the connection instead also deletes the data it collected.",
    );
    expect(
      byRole("status", undefined, await view(<SyncedProjects selection={[]} />))
        .textContent,
    ).toContain("No project is selected");
    const de = render("de", {}, []);
    expect(de).toContain(
      "Kein Projekt ist ausgewählt, deshalb importiert diese Verbindung nichts Neues.",
    );
    expect(de).toContain("„Projektauswahl ändern“");
    expect(de).toContain(
      "Wenn du stattdessen die Verbindung löschst, werden auch ihre importierten Daten gelöscht.",
    );
  });

  it("cuts a long list short", async () => {
    const many = Array.from({ length: 23 }, (_, index) => ({
      id: `prj_${index}`,
      name: `site-${index}`,
    }));
    const en = await view(<SyncedProjects selection={many} />, "en");
    expect(en.textContent).toContain("Selected projects (23):");
    const list = byRole("list", undefined, en);
    expect(
      items(list).filter((item) => item?.startsWith("site-")),
    ).toHaveLength(20);
    expect(items(list)).toContain("and 3 more");
    const de = await view(<SyncedProjects selection={many} />, "de");
    expect(de.textContent).toContain("und 3 weitere");
    // The rest opens in place: a button that names the list it controls.
    const showAll = byRole("button", "Show all 23", en);
    expect(showAll.getAttribute("aria-expanded")).toBe("false");
    expect(showAll.getAttribute("aria-controls")).toBe(list.id);
    expect(allByRole("button", "Show fewer", en)).toHaveLength(0);
    byRole("button", "Alle 23 anzeigen", de);
    // A short list has nothing to open.
    const short = await view(
      <SyncedProjects selection={many.slice(0, SYNCED_SHOWN)} />,
      "en",
    );
    expect(allByRole("button", undefined, short)).toHaveLength(0);
    expect(short.textContent).not.toContain("more");
  });

  it("opens the whole stored list, by stored names, and closes it again", async () => {
    const many = Array.from({ length: 23 }, (_, index) => ({
      id: `prj_${index}`,
      name: index === 22 ? null : `site-${index}`,
    }));
    // What "Show all 23" leaves on the page.
    const en = await view(
      <SyncedProjects selection={many} initialLimit={23} />,
      "en",
    );
    const shown = items(en);
    expect(shown).toHaveLength(23);
    expect(shown).toContain("site-21");
    expect(shown).toContain("prj_22");
    expect(en.textContent).not.toContain("and 0 more");
    expect(allByRole("button", /Show all/, en)).toHaveLength(0);
    expect(
      byRole("button", "Show fewer", en).getAttribute("aria-expanded"),
    ).toBe("true");
    byRole(
      "button",
      "Weniger anzeigen",
      await view(<SyncedProjects selection={many} initialLimit={23} />, "de"),
    );
  });

  it("a very long list opens in steps, never all at once", async () => {
    const huge = Array.from({ length: 70_000 }, (_, index) => index);
    const closed = syncedPage(huge, SYNCED_SHOWN);
    expect(closed.shown).toHaveLength(SYNCED_SHOWN);
    expect(closed).toMatchObject({
      rest: 70_000 - SYNCED_SHOWN,
      next: SYNCED_STEP,
      expanded: false,
    });
    const once = syncedPage(huge, SYNCED_SHOWN + closed.next);
    expect(once.shown).toHaveLength(SYNCED_SHOWN + SYNCED_STEP);
    expect(once.expanded).toBe(true);
    // The last step shows what is left.
    const last = syncedPage(huge, 69_900);
    expect(last).toMatchObject({ rest: 100, next: 100 });
    expect(syncedPage(huge, 70_000)).toMatchObject({ rest: 0, next: 0 });
    // The button says how many the step adds, not "all".
    const selection = huge.map((index) => ({ id: `prj_${index}`, name: null }));
    const en = await view(<SyncedProjects selection={selection} />, "en");
    expect(items(en).filter((item) => item?.startsWith("prj_"))).toHaveLength(
      SYNCED_SHOWN,
    );
    byRole("button", "Show 500 more", en);
    byRole(
      "button",
      "500 weitere anzeigen",
      await view(<SyncedProjects selection={selection} />, "de"),
    );
  });

  it("someone who cannot change the connection sees the selection too", async () => {
    const viewer = (
      locale: Locale,
      selection: SelectedResource[] | null | undefined,
    ) =>
      renderI18n(
        <SyncedProjectsReadOnly connectorId="vercel" selection={selection} />,
        locale,
      );
    const en = viewer("en", [
      { id: "prj_a", name: "alpha-site" },
      { id: "prj_b", name: null },
    ]);
    expect(en).toContain("Synced projects");
    expect(en).toContain("Selected projects (2):");
    const card = await view(
      <SyncedProjectsReadOnly
        connectorId="vercel"
        selection={[
          { id: "prj_a", name: "alpha-site" },
          { id: "prj_b", name: null },
        ]}
      />,
    );
    byRole("heading", "Synced projects", card);
    expect(items(card)).toEqual(["alpha-site", "prj_b"]);
    expect(en).toContain(
      "A selected project is only synced while the token can see it; its Web Analytics only while they are enabled.",
    );
    // No form, and no pointer at a button they do not have.
    expect(en).not.toContain("Change project selection");
    expect(allByRole("button", undefined, card)).toHaveLength(0);
    expect(card.querySelector("form")).toBeNull();
    expect(viewer("de", [{ id: "prj_a", name: "alpha-site" }])).toContain(
      "Ausgewähltes Projekt (1):",
    );
    expect(viewer("en", null)).toContain(
      "Selection: all current and future projects.",
    );
    // A stored empty selection: why nothing syncs, and whom to ask.
    const none = viewer("en", []);
    expect(
      byRole(
        "status",
        undefined,
        await view(<SyncedProjectsReadOnly selection={[]} />),
      ).textContent,
    ).toContain(
      "No project is selected, so this connection collects nothing new. The data already collected is kept. Ask an owner, admin or editor of this workspace to choose at least one project (or all projects).",
    );
    expect(none).not.toContain("Change project selection");
    expect(none).not.toContain("delet");
    expect(viewer("de", [])).toContain(
      "Bitte einen Inhaber, Admin oder Bearbeiter dieses Workspace, mindestens ein Projekt (oder alle Projekte) auszuwählen.",
    );
    // Unknown (an older API): no card at all.
    expect(viewer("en", undefined)).toBe("");
  });

  const editor = (
    locale: Locale,
    selection: string[] | null,
    options: { dirty?: boolean; refusal?: string | null } = {},
  ) =>
    view(
      <ProjectSelectionEditor
        connectorId="vercel"
        providerName="Vercel"
        resources={[{ id: "prj_a", name: "alpha-site", kind: "project" }]}
        refusal={options.refusal ?? null}
        selection={selection}
        dirty={options.dirty ?? true}
        pending={null}
        onChange={() => {}}
        onCancel={() => {}}
      />,
      locale,
    );
  const saveButton = (within: HTMLElement, label: string) =>
    byRole("button", label, within) as HTMLButtonElement;

  it("an empty selection cannot be saved: Save is disabled, with the hint", async () => {
    expect(selectionSavable(null)).toBe(true);
    expect(selectionSavable(["prj_a"])).toBe(true);
    expect(selectionSavable([])).toBe(false);
    const button = saveButton(await editor("en", []), "Save project selection");
    expect(button.type).toBe("submit");
    expect(button.disabled).toBe(true);
    // The button refers to the hint shown with the empty list.
    expect(accessibleDescription(button)).toBe(
      "Select at least one project, or choose all projects: an empty selection cannot be saved.",
    );
    const de = await editor("de", []);
    expect(saveButton(de, "Projektauswahl speichern").disabled).toBe(true);
    expect(de.textContent).toContain(
      "Wähle mindestens ein Projekt aus oder alle Projekte: Eine leere Auswahl kann nicht gespeichert werden.",
    );
  });

  it("one project, or all projects, can be saved once changed", async () => {
    for (const selection of [["prj_a"], null]) {
      const button = saveButton(
        await editor("en", selection),
        "Save project selection",
      );
      expect(button.disabled).toBe(false);
      expect(accessibleDescription(button)).toBe("");
    }
    // Unchanged: nothing to save.
    expect(
      saveButton(
        await editor("en", ["prj_a"], { dirty: false }),
        "Save project selection",
      ).disabled,
    ).toBe(true);
  });

  it("a refused check explains the options and keeps the picker", async () => {
    const refusal = "The token no longer has access to a selected project.";
    const enView = await editor("en", ["prj_a", "prj_gone"], { refusal });
    const en = enView.textContent ?? "";
    expect(en).toContain(refusal);
    expect(en).toContain(
      "restore the token’s access to it in Vercel and load the list again, or choose another project; the data already collected is kept either way.",
    );
    expect(en).toContain(
      "Deleting this connection instead also deletes the data it collected.",
    );
    expect(en).toContain("at least one has to stay selected");
    // Reduced to one project it can still be saved.
    byRole("checkbox", /prj_gone/, enView);
    expect(saveButton(enView, "Save project selection").disabled).toBe(false);
    // Reduced to none it cannot.
    expect(
      saveButton(await editor("en", [], { refusal }), "Save project selection")
        .disabled,
    ).toBe(true);
    const de = (await editor("de", ["prj_a"], { refusal })).textContent;
    expect(de).toContain(
      "Stelle den Zugriff des Tokens darauf bei Vercel wieder her und lade die Liste neu, oder wähle ein anderes Projekt",
    );
    expect(de).toContain(
      "Wenn du stattdessen diese Verbindung löschst, werden auch ihre importierten Daten gelöscht.",
    );
    expect(de).toContain("mindestens eines muss ausgewählt bleiben");
  });

  it("the API's refusal of an empty selection is worded in both languages", () => {
    const refused = new ApiError(400, "resource_selection_empty");
    expect(apiErrorMessage(refused, "en")).toBe(
      "Select at least one project, or all projects. An empty selection cannot be saved.",
    );
    expect(apiErrorMessage(refused, "de")).toBe(
      "Wähle mindestens ein Projekt oder alle Projekte aus. Eine leere Auswahl kann nicht gespeichert werden.",
    );
  });

  it("the app picker of the stores keeps its own note for an empty selection", () => {
    const html = renderI18n(
      <AppPicker resources={[]} value={[]} onChange={() => {}} />,
      "en",
    );
    expect(html).not.toContain("cannot be saved");
  });

  describe("deleting is offered only to those who can (#854)", () => {
    // What the connection's page renders for a role, by its permissions.
    const page = (role: (typeof WORKSPACE_ROLES)[number], locale: Locale) =>
      can(role, "connections:update")
        ? renderI18n(
            <ProjectSelection
              workspaceId="w"
              connection={
                { id: "c", config: {} } as unknown as ConnectionDetail
              }
              connector={connector}
              synced={[]}
              canDelete={can(role, "connections:delete")}
            />,
            locale,
          )
        : renderI18n(<SyncedProjectsReadOnly selection={[]} />, locale);
    const refused = (role: (typeof WORKSPACE_ROLES)[number], locale: Locale) =>
      renderI18n(
        <ProjectSelectionEditor
          connectorId="vercel"
          providerName="Vercel"
          resources={[]}
          refusal="The token no longer has access to a selected project."
          selection={["prj_a"]}
          dirty={false}
          pending={null}
          canDelete={can(role, "connections:delete")}
          onChange={() => {}}
          onCancel={() => {}}
        />,
        locale,
      );
    const OWN = {
      en: "Deleting the connection instead also deletes the data it collected.",
      de: "Wenn du stattdessen die Verbindung löschst, werden auch ihre importierten Daten gelöscht.",
    };
    const OWN_REFUSED = {
      en: "Deleting this connection instead also deletes the data it collected.",
      de: "Wenn du stattdessen diese Verbindung löschst, werden auch ihre importierten Daten gelöscht.",
    };
    const ASK = {
      en: "If the connection should be deleted instead, ask an owner or admin: deleting it also deletes the data it collected.",
      de: "Soll die Verbindung stattdessen gelöscht werden, bitte einen Inhaber oder Admin darum: Dabei werden auch ihre importierten Daten gelöscht.",
    };

    it("the roles are the ones the permissions name", () => {
      expect(
        WORKSPACE_ROLES.map((role) => [
          role,
          can(role, "connections:update"),
          can(role, "connections:delete"),
        ]),
      ).toEqual([
        ["owner", true, true],
        ["admin", true, true],
        ["editor", true, false],
        ["viewer", false, false],
      ]);
    });

    for (const role of WORKSPACE_ROLES)
      for (const locale of ["en", "de"] as const)
        it(`${role}, ${locale}: a stored empty selection and a refused check`, () => {
          const none = page(role, locale);
          const help = refused(role, locale);
          if (can(role, "connections:delete")) {
            expect(none).toContain(OWN[locale]);
            expect(none).not.toContain(ASK[locale]);
            expect(help).toContain(OWN_REFUSED[locale]);
            expect(help).not.toContain(ASK[locale]);
          } else if (can(role, "connections:update")) {
            // Can change the selection, has no Delete button: ask for it,
            // and still learn that deleting removes the data.
            expect(none).toContain(ASK[locale]);
            expect(none).not.toContain(OWN[locale]);
            expect(none).toContain(
              locale === "de"
                ? "„Projektauswahl ändern“"
                : "“Change project selection”",
            );
            expect(help).toContain(ASK[locale]);
            expect(help).not.toContain(OWN_REFUSED[locale]);
            expect(help).toContain(
              locale === "de"
                ? "mindestens eines muss ausgewählt bleiben"
                : "at least one has to stay selected",
            );
          } else {
            // Cannot change it either: whom to ask, nothing about deleting.
            expect(none).toContain(
              locale === "de"
                ? "Bitte einen Inhaber, Admin oder Bearbeiter dieses Workspace"
                : "Ask an owner, admin or editor of this workspace",
            );
            expect(none).not.toContain(ASK[locale]);
            expect(none).not.toContain(OWN[locale]);
          }
        });
  });
});

// Each connector with project selection speaks of itself (fix round 1 of
// plan Task 16): Vercel's Team ID and Web Analytics only for Vercel.
describe.each(["en", "de"] as const)("wording per connector (%s)", (locale) => {
  const vercelOnly = /Team|Web Analytics/;
  const editor = (connectorId: string, providerName: string) =>
    renderI18n(
      <ProjectSelectionEditor
        connectorId={connectorId}
        providerName={providerName}
        resources={[{ id: "1000", name: "Default project", kind: "project" }]}
        refusal="Refused"
        selection={null}
        dirty={false}
        pending={null}
        onChange={() => {}}
        onCancel={() => {}}
      />,
      locale,
    );

  it("PostHog: no Vercel words; the provider by name where access is restored", () => {
    const html = editor("posthog", "PostHog");
    expect(html).not.toMatch(vercelOnly);
    expect(html).not.toContain("Vercel");
    expect(html).toContain("PostHog");
    const synced = renderI18n(
      <SyncedProjects selection={null} connectorId="posthog" />,
      locale,
    );
    expect(synced).not.toMatch(vercelOnly);
    const listed = renderI18n(
      <SyncedProjects
        selection={[{ id: "1000", name: "Default project" }]}
        connectorId="posthog"
        canChange={false}
      />,
      locale,
    );
    expect(listed).not.toMatch(vercelOnly);
  });

  it("Vercel: the Team ID and Web Analytics notes stay", () => {
    const html = editor("vercel", "Vercel");
    expect(html).toMatch(/Team/);
    expect(html).toContain("Vercel");
    expect(
      renderI18n(
        <SyncedProjects selection={null} connectorId="vercel" />,
        locale,
      ),
    ).toMatch(/Web Analytics/);
  });
});
