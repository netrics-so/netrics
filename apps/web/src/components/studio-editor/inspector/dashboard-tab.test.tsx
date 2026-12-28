// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUILTIN_THEMES } from "@netrics/domain";

import { accessibleDescription } from "@/test/roles";
import { commonEn } from "@/messages/common/en";
import { studioEn } from "@/messages/studio/en";

import { accentHint, themeChoice } from "./dashboard-tab";
import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  type,
  focusOn,
  undoAll,
} from "./test-studio";
import { choose } from "@/test/interact";

/*
 * The Dashboard tab (spec "The slide inspector", "Dashboard tab"; web UI
 * redesign, stage 5), in the real Studio with nothing selected: the name as an
 * unfinished text, references that no longer resolve (Review Focus 5), the
 * projects list that failed, the accent's contrast hint (#1327), the look and
 * the rotation, and the dashboard's problems.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.dashboardTab;
const words = studioEn.studio.inspector;
const dark = BUILTIN_THEMES.netrics_dark.tokens;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const settings = {
  showHeader: true,
  autoAdvance: true,
  defaultSlideSeconds: 20,
  transition: "fade",
  themeBuiltin: "netrics_dark",
  themeId: null,
  accentColor: null,
  logoImageId: null,
} as const;

async function openDashboardTab() {
  await click(byRole("tab", new RegExp(`^${words.dashboard}`), inspector()));
  await settle(30);
}

/** The tab's panel. */
const panel = () => byRole("tabpanel", undefined, inspector());

const bar = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;

describe("the Dashboard tab", () => {
  it("an empty name is an unfinished text", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const name = byRole("textbox", t.name, panel());
    expect((name as HTMLInputElement).value).toBe("Sales");
    await type(name, "");
    // Held, not taken: the draft keeps its name, the field says so and
    // Save names it.
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toContain(t.nameMissing);
    expect(bar().querySelector("h1")?.textContent).toBe("Sales");
    await click(byRole("button", commonEn.common.save, bar()));
    // Its own words: "Finish or clear" does not fit an empty name (#1467).
    expect(byRole("link", t.nameMissing)).toBeTruthy();
    // A name again: taken, and nothing held.
    await type(name, "Revenue");
    expect(name.getAttribute("aria-invalid")).toBeNull();
    expect(bar().querySelector("h1")?.textContent).toBe("Revenue");
  });

  it("an emptied Default duration says what to enter, not “Finish or clear”", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const duration = byRole("spinbutton", t.duration, panel());
    await type(duration, "");
    // Held, not taken: Save names it in its own words.
    await click(byRole("button", commonEn.common.save, bar()));
    expect(byRole("link", t.durationMissing)).toBeTruthy();
    expect(document.body.textContent).not.toContain(
      studioEn.studio.session.unfinished.replace("{label}", t.duration),
    );
  });

  it("Undo and Discard clear an emptied Name", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const name = () => byRole("textbox", t.name, panel());
    // Renamed, then emptied: held. Undo takes the rename back, and the
    // held text with it.
    await type(name(), "Revenue");
    await type(name(), "");
    expect(name().getAttribute("aria-invalid")).toBe("true");
    await click(byRole("button", studioEn.studio.editor.undo, bar()));
    expect((name() as HTMLInputElement).value).toBe("Sales");
    expect(name().getAttribute("aria-invalid")).toBeNull();
    await click(byRole("button", commonEn.common.save, bar()));
    expect(document.body.textContent).not.toContain(t.nameMissing);
    // Emptied again, then Discard: gone too.
    await type(name(), "");
    expect(name().getAttribute("aria-invalid")).toBe("true");
    await click(byRole("button", studioEn.studio.bar.more, bar()));
    await click(byRole("menuitem", studioEn.studio.bar.discard));
    const question = allByRole("alertdialog")[0] ?? allByRole("dialog")[0]!;
    await click(byRole("button", studioEn.studio.editor.discard, question));
    expect((name() as HTMLInputElement).value).toBe("Sales");
    expect(name().getAttribute("aria-invalid")).toBeNull();
  });

  it("a deleted custom theme and an archived project are shown as unavailable and kept", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }], {
        projectId: ID(70),
        settings: { ...settings, themeBuiltin: null, themeId: ID(40) },
      }),
      testLoad({
        themes: {
          builtins: [
            { key: "netrics_dark", name: "netrics Dark", tokens: dark },
          ],
          custom: [],
        },
        degradable: {
          projects: [
            {
              id: ID(70),
              name: "Old shop",
              archivedAt: "2026-11-01T00:00:00Z",
            },
            { id: ID(71), name: "Shop", archivedAt: null },
          ],
          devices: [],
          convertible: [],
          goals: [],
        },
      } as never),
    ));
    await openDashboardTab();
    const theme = byRole("combobox", t.theme, panel());
    const project = byRole("combobox", t.project, panel());
    expect(theme.textContent).toBe(t.themeUnavailable);
    expect(accessibleDescription(theme)).toContain(t.themeUnavailableHint);
    expect(project.textContent).toBe(t.archived.replace("{name}", "Old shop"));
    // Another edit keeps both: nothing is silently replaced.
    await click(byRole("switch", t.header, panel()));
    expect(
      byRole("switch", t.header, panel()).getAttribute("aria-checked"),
    ).toBe("false");
    expect(byRole("combobox", t.theme, panel()).textContent).toBe(
      t.themeUnavailable,
    );
    expect(byRole("combobox", t.project, panel()).textContent).toBe(
      t.archived.replace("{name}", "Old shop"),
    );
    // And Save sends both as they are (Review Focus 5).
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") sent.push(String(init.body));
        return new Response("{}", { status: 503 });
      }),
    );
    await click(byRole("button", commonEn.common.save, bar()));
    await settle(50);
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0]!) as {
      projectId: string;
      settings: { themeId: string | null };
    };
    expect(body.projectId).toBe(ID(70));
    expect(body.settings.themeId).toBe(ID(40));
  });

  it("the projects list null: the current project and the load error", async () => {
    const reads: string[] = [];
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }], { projectId: ID(7) }),
      testLoad({
        degradable: {
          projects: null,
          devices: [],
          convertible: [],
          goals: [],
        },
      } as never),
    ));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        reads.push(String(input));
        return new Response("{}", { status: 503 });
      }),
    );
    await openDashboardTab();
    const project = byRole("combobox", t.project, panel());
    expect(project.textContent).toBe(t.currentProject);
    expect(accessibleDescription(project)).toContain(
      studioEn.studio.lists.projects.failed,
    );
    // Opening it says what failed and offers Try again, which reads the
    // list again.
    await click(project);
    const popup = byRole("dialog", studioEn.studio.lists.projects.failed);
    const retry = byRole("button", "Try again: projects", popup);
    await click(retry);
    expect(
      reads.some((url) => url.endsWith(`/workspaces/${ID(3)}/projects`)),
    ).toBe(true);
  });

  it("the accent's contrast hint in its warning and error wording, and \"Use the theme's accent\" clears it", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }], {
        settings: { ...settings, accentColor: "#20242c" },
      }),
    ));
    await openDashboardTab();
    const accent = () => byRole("textbox", t.accent, panel());
    // Too low: the error wording, and the field is marked.
    const fail = accentHint("#20242c", dark, "en");
    expect(fail.level).toBe("fail");
    expect(accent().getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(accent())).toContain(fail.text);
    // Hard to read: the warning wording, not an error.
    await type(accent(), "#6b7280");
    const warn = accentHint("#6b7280", dark, "en");
    expect(warn.level).toBe("warn");
    expect(accessibleDescription(accent())).toContain(warn.text);
    expect(accent().getAttribute("aria-invalid")).toBeNull();
    // Drawn as a warning (#1443), not in the description's muted look.
    const hintLine = document.getElementById(
      accent().getAttribute("aria-describedby")!.split(" ").at(-1)!,
    )!;
    expect(hintLine.textContent).toBe(warn.text);
    expect(
      hintLine
        .querySelector('[data-slot="inline-message"]')
        ?.getAttribute("data-tone"),
    ).toBe("warn");
    // "Use the theme's accent": no accent of its own, the theme's shown.
    await click(byRole("button", t.useThemeAccent, panel()));
    expect(accessibleDescription(accent())).toContain(t.accentTheme);
    expect((accent() as HTMLInputElement).value).toBe(dark.accent);
    expect(allByRole("button", t.useThemeAccent, panel())).toHaveLength(0);
    // The button went: the focus is on the accent's text, not on the
    // page.
    expect(document.activeElement).toBe(accent());
  });

  it("Logo and Show header", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const logo = byRole("group", t.logo, panel());
    expect(logo.textContent).toContain(studioEn.studio.images.none);
    const header = byRole("switch", t.header, panel());
    expect(header.getAttribute("aria-checked")).toBe("true");
    expect(accessibleDescription(header)).toContain(t.headerHelp);
    await click(header);
    expect(
      byRole("switch", t.header, panel()).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("Advance automatically off says only the first slide shows; Default duration; Transition Fade/None", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const advance = byRole("switch", t.advance, panel());
    expect(accessibleDescription(advance)).toContain(t.advanceHelp);
    await click(advance);
    expect(
      byRole("switch", t.advance, panel()).getAttribute("aria-checked"),
    ).toBe("false");
    const duration = byRole("spinbutton", t.duration, panel());
    expect(duration.getAttribute("aria-valuemin")).toBe("5");
    expect(duration.getAttribute("aria-valuemax")).toBe("3600");
    expect((duration as HTMLInputElement).value).toBe("20");
    await type(duration, "45");
    // The slide's head reads the new default.
    expect(inspector().textContent).toContain("1 of 1 · 45 s");
    const none = byRole("radio", t.none, panel());
    expect(byRole("radio", t.fade, panel()).getAttribute("aria-checked")).toBe(
      "true",
    );
    await click(none);
    expect(byRole("radio", t.none, panel()).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("the dashboard's problems at the top of the tab", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const duration = byRole("spinbutton", t.duration, panel());
    await type(duration, "3");
    // The tab is marked, and its first item is the problems list.
    expect(
      byRole("tab", new RegExp(`^${words.dashboard}`), inspector()).textContent,
    ).toContain(words.tabProblem);
    const list = byRole("group", studioEn.studio.session.problems, panel());
    const name = byRole("textbox", t.name, panel());
    expect(
      list.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(panel().textContent).toContain(
      studioEn.studio.document.problems.defaultDuration
        .replace("{min}", "5")
        .replace("{max}", "3,600"),
    );
  });
});

describe("theme and accent (web UI redesign, stage 5)", () => {
  it("names a theme choice by builtin or custom id, the default when none", () => {
    expect(themeChoice({ themeBuiltin: "paper", themeId: null })).toBe(
      "builtin:paper",
    );
    expect(themeChoice({ themeBuiltin: null, themeId: null })).toBe(
      "builtin:netrics_dark",
    );
    // A custom theme wins over a builtin left in the settings.
    expect(themeChoice({ themeBuiltin: "paper", themeId: "t1" })).toBe(
      "custom:t1",
    );
  });

  it("judges an accent at each level, with its ratio in the language", () => {
    expect(accentHint("#ffffff", dark, "en")).toEqual({
      level: "pass",
      text: "Contrast 18.44:1 against the widget surface: readable.",
    });
    const warn = accentHint("#6b7280", dark, "en");
    expect(warn.level).toBe("warn");
    expect(warn.text).toContain("3.81:1");
    const fail = accentHint("#20242c", dark, "de");
    expect(fail.level).toBe("fail");
    expect(fail.text).toContain("1,18:1");
  });
});

describe("one Undo per action in the Dashboard tab (#1466)", () => {
  it("the name, the accent's hex and the duration typed join one step each; theme, project, the theme's accent, header, advance and transition are one each", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({
        themes: {
          builtins: [
            { key: "netrics_dark", name: "netrics Dark", tokens: dark },
            {
              key: "light",
              name: "Light",
              tokens: BUILTIN_THEMES.light.tokens,
            },
          ],
          custom: [],
        },
        degradable: {
          projects: [{ id: ID(71), name: "Shop", archivedAt: null }],
          devices: [],
          convertible: [],
          goals: [],
        },
      } as never),
    ));
    await openDashboardTab();
    const name = byRole("textbox", t.name, panel());
    await focusOn(name);
    await type(name, "Sales 2");
    await type(name, "Sales 24");
    await choose(byRole("combobox", t.theme, panel()), /^Light/);
    await choose(byRole("combobox", t.project, panel()), "Shop");
    const accent = byRole("textbox", t.accent, panel());
    await focusOn(accent);
    await type(accent, "#6b728");
    await type(accent, "#6b7280");
    await click(byRole("button", t.useThemeAccent, panel()));
    await click(byRole("switch", t.header, panel()));
    await click(byRole("switch", t.advance, panel()));
    const duration = byRole("spinbutton", t.duration, panel());
    await focusOn(duration);
    await type(duration, "4");
    await type(duration, "45");
    await click(byRole("radio", t.none, panel()));
    expect(await undoAll()).toBe(9);
  });
});

describe("a step and a pick are one Undo each; typing joins (#1466)", () => {
  it("five clicks on + are five steps; digits typed are one", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const plus = () =>
      allByRole("button", words.increase, panel()).find(
        (button) => button.tabIndex === -1,
      )!;
    for (let n = 0; n < 5; n++) await click(plus());
    expect(
      (byRole("spinbutton", t.duration, panel()) as HTMLInputElement).value,
    ).toBe("25");
    expect(await undoAll()).toBe(5);
    const duration = byRole("spinbutton", t.duration, panel());
    await focusOn(duration);
    await type(duration, "3");
    await type(duration, "30");
    await type(duration, "300");
    expect(await undoAll()).toBe(1);
  });

  it("a number typed and then left (written tidily on blur) is one step", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const duration = byRole("spinbutton", t.duration, panel());
    await focusOn(duration);
    await type(duration, "0");
    await type(duration, "045");
    // Leaving it writes "45": no change of the draft, no second step.
    await focusOn(byRole("textbox", t.name, panel()));
    expect((duration as HTMLInputElement).value).toBe("45");
    expect(await undoAll()).toBe(1);
  });

  it("two picks in the colour picker, each closed on its colour, are two steps; moves inside one pick join", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    await openDashboardTab();
    const picker = panel().querySelector<HTMLInputElement>(
      'input[type="color"]',
    )!;
    const pickTo = async (hex: string) => {
      await type(picker, hex);
    };
    const close = async () => {
      await act(async () => {
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    await focusOn(picker);
    await pickTo("#112233");
    await pickTo("#223344");
    await close();
    await pickTo("#334455");
    await close();
    expect(await undoAll()).toBe(2);
  });
});

describe("the Dashboard tab's logo (#1466)", () => {
  it("a logo chosen and one removed are two steps", async () => {
    const photo = {
      id: ID(51),
      name: "Logo.png",
      contentType: "image/png",
      width: 400,
      height: 400,
      bytes: 1000,
      createdAt: "2026-10-01T00:00:00.000Z",
    };
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [photo] } as never),
    ));
    await openDashboardTab();
    const images = studioEn.studio.images;
    const logo = () => byRole("group", t.logo, panel());
    await click(byRole("button", images.change, logo()));
    await click(
      byRole("button", "Logo.png", byRole("dialog", images.chooseTitle)),
    );
    expect(logo().textContent).toContain("Logo.png");
    await click(byRole("button", images.remove, logo()));
    expect(await undoAll()).toBe(2);
  });
});
