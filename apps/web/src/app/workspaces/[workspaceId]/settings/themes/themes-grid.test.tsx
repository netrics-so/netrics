// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUILTIN_THEME_KEYS,
  BUILTIN_THEMES,
  type BuiltinThemeKey,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { settingsDe } from "@/messages/settings/de";
import { settingsEn } from "@/messages/settings/en";

import type { ThemeCard } from "./theme-rows";
import { NAVIGATION_GIVE_UP_MS, ThemesGrid } from "./themes-grid";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
}));

const createTheme = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createTheme: (...args: unknown[]) => createTheme(...args) as unknown,
  deleteTheme: (...args: unknown[]) => deleteTheme(...args) as unknown,
}));
const deleteTheme = vi.fn();

const t = settingsEn.themes.list;
const de = settingsDe.themes.list;
const REASON = "You can view this workspace.";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const EN_NAMES = settingsEn.themes.builtinNames;

function custom(n: number, name: string, failingPairs = 0): ThemeCard {
  return {
    id: ID(n),
    name,
    kind: "custom",
    base: "netrics_dark",
    baseName: EN_NAMES.netrics_dark,
    failingPairs,
    tokens: BUILTIN_THEMES.netrics_dark.tokens,
  };
}

const BUILTIN: ThemeCard[] = BUILTIN_THEME_KEYS.map((key: BuiltinThemeKey) => ({
  id: key,
  name: EN_NAMES[key],
  kind: "builtin",
  base: key,
  baseName: EN_NAMES[key],
  failingPairs: 0,
  tokens: BUILTIN_THEMES[key].tokens,
}));

const CUSTOM = [custom(1, "Signal", 2), custom(2, "Lobby")];

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  createTheme.mockReset();
  deleteTheme.mockReset();
  refresh.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

async function mount(
  options: {
    custom?: ThemeCard[];
    readOnlyReason?: string | null;
    query?: string;
    locale?: "en" | "de";
  } = {},
) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/w1/settings/themes${options.query ?? ""}`,
  );
  ({ unmount } = await mountI18n(
    <Page
      initial={options.custom ?? CUSTOM}
      readOnlyReason={options.readOnlyReason ?? null}
    />,
    options.locale ?? "en",
  ));
}

/** The server page's part: the list it renders, which a refresh renews. */
let serve: (custom: ThemeCard[]) => void = () => {};
function Page({
  initial,
  readOnlyReason,
}: {
  initial: ThemeCard[];
  readOnlyReason: string | null;
}) {
  const [custom, setCustom] = useState(initial);
  serve = setCustom;
  return (
    <ThemesGrid
      workspaceId="w1"
      custom={custom}
      builtin={BUILTIN}
      readOnlyReason={readOnlyReason}
    />
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

/** Opens a custom card's menu and picks Delete, then confirms. */
async function deleteCard(name: string) {
  const card = cards(t.custom).find((element) => titleOf(element) === name)!;
  await act(async () => {
    card.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    card.dispatchEvent(new PointerEvent("pointerenter"));
  });
  const trigger = card.querySelector<HTMLElement>(
    `button[aria-label="Actions for ${name}"]`,
  )!;
  await act(async () => trigger.click());
  await settle();
  const item = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((element) => element.textContent === t.delete)!;
  await act(async () => item.click());
  await settle();
  const confirm = [
    ...document.querySelectorAll<HTMLElement>('[data-slot="modal"] button'),
  ].find((element) => element.textContent === t.deleteConfirm)!;
  await act(async () => confirm.click());
  await settle();
}

const list = (name: string) =>
  document.querySelector<HTMLElement>(`ul[aria-label="${name}"]`);
const cards = (name: string) => [
  ...(list(name)?.querySelectorAll<HTMLElement>("article") ?? []),
];
const titleOf = (card: HTMLElement) =>
  card.querySelector("h3")?.textContent ?? "";
const buttons = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>("button")].filter(
    (button) =>
      button.textContent === name ||
      button.getAttribute("aria-label")?.startsWith(name),
  );
const description = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

describe("ThemesGrid", () => {
  it("shows the workspace's themes and the built-ins as cards from the fixtures", async () => {
    await mount();
    expect(
      [...document.querySelectorAll("h2")].map((h) => h.textContent),
    ).toEqual([t.custom, t.builtin]);

    const own = cards(t.custom);
    expect(own.map(titleOf)).toEqual(["Signal", "Lobby"]);
    const link = own[0]!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe(
      `/workspaces/w1/settings/themes/${ID(1)}`,
    );
    expect(link.textContent).toBe("Signal");
    expect(own[0]!.textContent).toContain("Based on netrics Dark");
    expect(own[0]!.textContent).toContain("2 pairs below AA");
    expect(own[1]!.textContent).toContain("AA");
    expect(own[1]!.textContent).not.toContain("below AA");
    // Its actions in its menu, named after it.
    expect(
      own[0]!.querySelector('button[aria-label="Actions for Signal"]'),
    ).not.toBeNull();

    const builtins = cards(t.builtin);
    expect(builtins.map(titleOf)).toEqual(
      BUILTIN_THEME_KEYS.map((key) => EN_NAMES[key]),
    );
    for (const card of builtins) {
      // No link and no menu: Customize is the card's one action.
      expect(card.querySelector("a")).toBeNull();
      expect(card.querySelectorAll("button")).toHaveLength(1);
      expect(card.querySelector("button")!.textContent).toBe(t.customize);
    }
    expect(document.body.textContent).not.toContain("Back to settings");
  });

  it("uses the theme preview as it is: its wrapper carries no @netrics/ui colour class", async () => {
    await mount();
    for (const preview of document.querySelectorAll(".theme-preview")) {
      let element = preview.parentElement;
      while (element && element.tagName !== "ARTICLE") {
        // The frame draws the line around the preview in the package's
        // line colour (#1256): chrome around the surface, not on it.
        const frame =
          element.getAttribute("data-slot") === "theme-preview-frame";
        const classes = frame
          ? element.className
              .split(/\s+/)
              .filter((name) => name !== "border-line")
              .join(" ")
          : element.className;
        expect(classes).not.toMatch(
          /(^|\s)(bg|text|ring|border|fill|stroke)-(?!\[|\d|xs|sm|base|lg|xl|start|end|center|left|right)/,
        );
        element = element.parentElement;
      }
    }
    expect(document.querySelectorAll(".theme-preview")).toHaveLength(
      CUSTOM.length + BUILTIN.length,
    );
  });

  it("without custom themes shows the empty state in place of their list", async () => {
    await mount({ custom: [] });
    expect(list(t.custom)).toBeNull();
    const empty = document.querySelector('[data-empty="true"]');
    expect(empty?.textContent).toContain(t.emptyTitle);
    expect(empty?.textContent).toContain(t.emptyDescription);
    expect(cards(t.builtin)).toHaveLength(BUILTIN.length);
  });

  it("speaks German", async () => {
    await mount({ locale: "de" });
    expect(document.body.textContent).toContain(de.custom);
    expect(document.body.textContent).toContain(de.builtin);
    expect(document.body.textContent).toContain("2 Paare unter AA");
    expect(buttons(document, de.newTheme)).not.toHaveLength(0);
  });

  it("a role without dashboards:update sees New theme and Customize disabled with the reason", async () => {
    await mount({ readOnlyReason: REASON });
    const header = document.querySelector('[data-slot="page-header"]')!;
    const create = buttons(header, t.newTheme)[0]!;
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(description(create)).toContain(REASON);

    for (const card of cards(t.builtin)) {
      const customize = card.querySelector("button")!;
      expect(customize.getAttribute("aria-disabled")).toBe("true");
      expect(description(customize)).toContain(REASON);
      await act(async () => customize.click());
    }
    expect(createTheme).not.toHaveBeenCalled();
  });

  it("a role without dashboards:update opens nothing at ?new=1 and drops the parameter", async () => {
    await mount({ readOnlyReason: REASON, query: "?new=1" });
    expect(document.querySelector('[data-slot="flyout"]')).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("opens the New theme flyout at ?new=1 with a name and the built-ins to start from", async () => {
    await mount({ query: "?new=1" });
    const flyout = document.querySelector<HTMLElement>('[data-slot="flyout"]');
    expect(flyout).not.toBeNull();
    expect(flyout!.textContent).toContain(t.newTheme);
    expect(flyout!.querySelector("input")).not.toBeNull();
    const options = [...flyout!.querySelectorAll('[role="radio"]')];
    expect(options.map((option) => option.textContent)).toEqual(
      BUILTIN_THEME_KEYS.map((key) => EN_NAMES[key]),
    );
    expect(options[0]!.getAttribute("aria-checked")).toBe("true");
  });

  it("Customize copies the built-in under a free name and opens the copy", async () => {
    createTheme.mockResolvedValue({ theme: { id: ID(7) } });
    await mount({ custom: [custom(1, "Copy of Paper")] });
    const paper = cards(t.builtin).find((card) => titleOf(card) === "Paper")!;
    const customize = paper.querySelector("button")!;
    await act(async () => {
      customize.click();
      customize.click();
    });
    expect(createTheme).toHaveBeenCalledTimes(1);
    expect(createTheme).toHaveBeenCalledWith("w1", {
      name: "Copy of Paper 2",
      base: "paper",
    });
    expect(push).toHaveBeenCalledWith(
      `/workspaces/w1/settings/themes/${ID(7)}`,
    );
  });

  it("keeps every Customize busy until the editor has opened: a second card makes no second copy", async () => {
    let answer: (value: unknown) => void = () => {};
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount();
    const [dark, light, paper] = cards(t.builtin).map((card) =>
      card.querySelector("button")!,
    );
    await act(async () => dark!.click());
    // While the copy is made: the others cannot start one.
    expect(light!.disabled).toBe(true);
    expect(paper!.disabled).toBe(true);
    await act(async () => answer({ theme: { id: ID(7) } }));
    await settle();
    expect(push).toHaveBeenCalledWith(
      `/workspaces/w1/settings/themes/${ID(7)}`,
    );
    // The editor is on its way: still busy, nothing more is sent.
    createTheme.mockResolvedValue({ theme: { id: ID(8) } });
    await act(async () => {
      light!.click();
      paper!.click();
    });
    await settle();
    expect(createTheme).toHaveBeenCalledTimes(1);
    expect(light!.disabled).toBe(true);
  });

  it("after a delete, the focus moves to the next card's link", async () => {
    deleteTheme.mockResolvedValue(undefined);
    refresh.mockImplementation(() => serve([CUSTOM[1]!]));
    await mount();
    await deleteCard("Signal");
    expect(deleteTheme).toHaveBeenCalledWith("w1", ID(1));
    expect(cards(t.custom).map(titleOf)).toEqual(["Lobby"]);
    const link = cards(t.custom)[0]!.querySelector("a")!;
    expect(document.activeElement).toBe(link);
  });

  it("after the last card is deleted, the focus moves to New theme", async () => {
    deleteTheme.mockResolvedValue(undefined);
    refresh.mockImplementation(() => serve([]));
    await mount({ custom: [custom(1, "Signal")] });
    await deleteCard("Signal");
    expect(list(t.custom)).toBeNull();
    const header = document.querySelector('[data-slot="page-header"]')!;
    expect(document.activeElement).toBe(buttons(header, t.newTheme)[0]);
  });

  it("lets the cards act again when the page is restored from the back/forward cache", async () => {
    createTheme.mockResolvedValue({ theme: { id: ID(7) } });
    await mount();
    const buttonsOf = () =>
      cards(t.builtin).map((card) => card.querySelector("button")!);
    await act(async () => buttonsOf()[0]!.click());
    await settle();
    expect(buttonsOf()[1]!.disabled).toBe(true);
    await act(async () => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    expect(buttonsOf()[1]!.disabled).toBe(false);
    await act(async () => buttonsOf()[1]!.click());
    await settle();
    expect(createTheme).toHaveBeenCalledTimes(2);
  });

  it("gives a navigation that never lands up after its time, and the cards act again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      createTheme.mockResolvedValue({ theme: { id: ID(7) } });
      await mount();
      const second = () => cards(t.builtin)[1]!.querySelector("button")!;
      await act(async () =>
        cards(t.builtin)[0]!.querySelector("button")!.click(),
      );
      await settle();
      expect(push).toHaveBeenCalledTimes(1);
      await act(async () => {
        vi.advanceTimersByTime(NAVIGATION_GIVE_UP_MS - 100);
      });
      expect(second().disabled).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
      expect(second().disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
