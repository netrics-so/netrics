// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceTheme } from "@netrics/contracts";
import { BUILTIN_THEMES } from "@netrics/domain";

import { parseHex } from "@netrics/ui/lib/hex-color";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { byRole } from "@/test/roles";
import { settingsEn } from "@/messages/settings/en";

import { ThemeInUseModal } from "./theme-in-use-modal";
import { useThemeEditor } from "./use-theme-editor";

const updateTheme = vi.fn();
const loadTheme = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateTheme: (...args: unknown[]) => updateTheme(...args) as unknown,
  loadTheme: (...args: unknown[]) => loadTheme(...args) as unknown,
}));

const t = settingsEn.themes.editor;
const WS = "00000000-0000-4000-8000-000000000001";
const ID = "00000000-0000-4000-8000-0000000000a1";

const THEME: WorkspaceTheme = {
  id: ID,
  name: "Signal",
  base: "netrics_dark",
  tokens: { ...BUILTIN_THEMES.netrics_dark.tokens },
  version: 3,
  warnings: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-10T00:00:00.000Z",
};

type Editor = ReturnType<typeof useThemeEditor>;
let editor: Editor;
let unmount: (() => Promise<void>) | null = null;

const onSaved = vi.fn();
function Harness({ theme }: { theme: WorkspaceTheme }) {
  editor = useThemeEditor(WS, theme, { onSaved, leave: LEAVE });
  return editor.conflict.banner;
}
/** The page's way out, which every caller passes (no empty fallback). */
const LEAVE = { label: "All themes", onLeave: () => {} };
// The way out is required: a gone theme's Banner never has an empty
// button.
// @ts-expect-error `leave` is required
void (() => useThemeEditor(WS, THEME, { onSaved }));

async function mount(theme: WorkspaceTheme = THEME) {
  unmount = (await mountI18n(createElement(Harness, { theme }))).unmount;
}

beforeEach(() => {
  updateTheme.mockReset();
  loadTheme.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("useThemeEditor", () => {
  it("is clean for a theme opened and not touched", async () => {
    await mount();
    expect(editor.dirty).toBe(false);
    expect(editor.failing).toBe(0);
    expect(editor.draft.tokens).toEqual(THEME.tokens);
  });

  it("a half-typed hex keeps the last colour, blocks Save with its reason and is not sent", async () => {
    await mount();
    await act(async () => editor.setText("accent", "#12", null));
    expect(editor.draft.tokens.accent).toBe(THEME.tokens.accent);
    expect(editor.draft.texts.accent).toBe("#12");
    expect(editor.dirty).toBe(true);
    expect(editor.saveBlockedReason).toBe(t.invalidColours);
    let saved = true;
    await act(async () => {
      saved = await editor.save();
    });
    expect(saved).toBe(false);
    expect(updateTheme).not.toHaveBeenCalled();
  });

  it("typing #1a2b3c key by key takes no colour before it is whole", async () => {
    await mount();
    const pairsBefore = editor.pairs;
    const seen: string[] = [];
    for (let n = 1; n <= "#1a2b3c".length; n += 1) {
      const text = "#1a2b3c".slice(0, n);
      await act(async () => editor.setText("background", text, parseHex(text)));
      seen.push(editor.draft.tokens.background);
      if (n < 7) expect(editor.pairs).toEqual(pairsBefore);
    }
    // The short form "#1a2" names #11aa22, which is never taken.
    expect(seen).not.toContain("#11aa22");
    expect(seen.slice(0, 6)).toEqual(Array(6).fill(THEME.tokens.background));
    expect(seen[6]).toBe("#1a2b3c");
    // A short form arrives once the field takes it (setToken).
    await act(async () => editor.setText("accent", "#abc", "#aabbcc"));
    expect(editor.draft.tokens.accent).toBe(THEME.tokens.accent);
    await act(async () => editor.setToken("accent", "#aabbcc"));
    expect(editor.draft.tokens.accent).toBe("#aabbcc");
  });

  it("a pair that falls below AA appears in pairs; one below 3:1 blocks Save", async () => {
    await mount();
    // Muted a little darker: below 4.5:1 on the surface, still above 3:1.
    await act(async () => editor.setToken("muted", "#6b7280"));
    const muted = editor.pairs.filter((pair) => !pair.passes);
    expect(muted.length).toBeGreaterThan(0);
    expect(editor.failing).toBe(muted.length);
    expect(editor.tooLow).toBe(0);
    expect(editor.saveBlockedReason).toBeNull();
    // Said at the colour's field, not as an error.
    expect(editor.fieldWarnings.muted).toMatch(/below AA/);
    expect(editor.fieldErrors.tokens.muted).toBeUndefined();
    // Text the colour of its surface: below 3:1, the server would refuse.
    await act(async () =>
      editor.setToken("text", THEME.tokens.surface.toLowerCase()),
    );
    const text = editor.pairs.find((pair) => pair.id === "text-surface")!;
    expect(text.passes).toBe(false);
    expect(text.ratio).toBeLessThan(3);
    expect(editor.saveBlockedReason).toBe(t.raiseContrast);
    // Text on surface and text on background.
    expect(editor.tooLow).toBe(2);
    expect(editor.fieldErrors.tokens.text).toMatch(/:1/);
  });

  it("blocks Save without a name, and trims the name it sends", async () => {
    await mount();
    await act(async () => editor.setName("   "));
    expect(editor.saveBlockedReason).toBe(settingsEn.themes.list.nameRequired);
    await act(async () => editor.setName("  Lobby  "));
    expect(editor.saveBlockedReason).toBeNull();
    updateTheme.mockResolvedValue({
      theme: { ...THEME, name: "Lobby", version: 4 },
    });
    await act(async () => {
      await editor.save();
    });
    expect(updateTheme.mock.calls[0]![2]).toMatchObject({ name: "Lobby" });
    expect(editor.draft.name).toBe("Lobby");
    expect(editor.dirty).toBe(false);
  });

  it("save sends version and only the draft", async () => {
    await mount();
    await act(async () => {
      editor.setText("accent", "#AABBCC", "#aabbcc");
      editor.setToken("accent", "#aabbcc");
      editor.setTextSize(1.15);
    });
    expect(editor.dirty).toBe(true);
    updateTheme.mockResolvedValue({
      theme: {
        ...THEME,
        tokens: { ...THEME.tokens, accent: "#aabbcc", fontScale: 1.15 },
        version: 4,
      },
    });
    let saved = false;
    await act(async () => {
      saved = await editor.save();
    });
    expect(saved).toBe(true);
    expect(updateTheme).toHaveBeenCalledTimes(1);
    expect(updateTheme).toHaveBeenCalledWith(WS, ID, {
      version: 3,
      name: "Signal",
      tokens: { ...THEME.tokens, accent: "#aabbcc", fontScale: 1.15 },
    });
    expect(editor.dirty).toBe(false);
    // The next save sends the version the server answered.
    await act(async () => editor.setName("Signal 2"));
    updateTheme.mockResolvedValue({
      theme: { ...THEME, name: "Signal 2", version: 5 },
    });
    await act(async () => {
      await editor.save();
    });
    expect(updateTheme.mock.calls[1]![2]).toMatchObject({ version: 4 });
  });

  it("a double save sends once", async () => {
    await mount();
    await act(async () => editor.setName("Lobby"));
    let answer: (value: unknown) => void = () => {};
    updateTheme.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await act(async () => {
      void editor.save();
      void editor.save();
    });
    expect(updateTheme).toHaveBeenCalledTimes(1);
    await act(async () => answer({ theme: { ...THEME, name: "Lobby" } }));
  });

  it("a 409 opens the save conflict choice and keeps the draft; Load theirs asks, then replaces it and clears dirty (#1207)", async () => {
    await mount();
    await act(async () => {
      editor.setName("Mine");
      editor.setToken("accent", "#ddeeff");
    });
    updateTheme.mockRejectedValue(new ApiError(409, "version_conflict"));
    let saved = true;
    await act(async () => {
      saved = await editor.save();
    });
    expect(saved).toBe(false);
    expect(editor.conflict.open).toBe(true);
    expect(editor.error).toBe(null);
    expect(editor.draft.name).toBe("Mine");
    expect(editor.draft.tokens.accent).toBe("#ddeeff");
    expect(editor.dirty).toBe(true);

    const theirs: WorkspaceTheme = {
      ...THEME,
      name: "Theirs",
      tokens: { ...THEME.tokens, accent: "#a0c4ff" },
      version: 4,
    };
    loadTheme.mockResolvedValue({ theme: theirs });
    await click(byRole("button", "Load theirs", byRole("alert")));
    await click(byRole("button", "Discard and load", byRole("alertdialog")));
    expect(loadTheme).toHaveBeenCalledWith(WS, ID);
    expect(editor.conflict.open).toBe(false);
    expect(editor.dirty).toBe(false);
    expect(editor.draft.name).toBe("Theirs");
    expect(editor.draft.tokens.accent).toBe("#a0c4ff");
    expect(editor.draft.texts.accent).toBe("#a0c4ff");
    updateTheme.mockReset();
    updateTheme.mockResolvedValue({ theme: { ...theirs, version: 5 } });
    await act(async () => editor.setName("Theirs 2"));
    await act(async () => {
      await editor.save();
    });
    expect(updateTheme.mock.calls[0]![2]).toMatchObject({ version: 4 });
  });

  it("Save mine anyway after a 409 sends the draft naming the version there now (#1207)", async () => {
    await mount();
    await act(async () => editor.setName("Mine"));
    updateTheme.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await act(async () => {
      await editor.save();
    });
    loadTheme.mockResolvedValue({
      theme: { ...THEME, name: "Theirs", version: 7 },
    });
    updateTheme.mockResolvedValueOnce({
      theme: { ...THEME, name: "Mine", version: 8 },
    });
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(updateTheme.mock.calls[1]![2]).toMatchObject({
      version: 7,
      name: "Mine",
    });
    expect(editor.conflict.open).toBe(false);
    expect(editor.dirty).toBe(false);
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ version: 8 }),
    );
  });

  it("Save mine anyway with a name taken meanwhile marks the name field; the choice says it was not saved (#1207 M-2)", async () => {
    await mount();
    await act(async () => editor.setName("Mine"));
    updateTheme.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await act(async () => {
      await editor.save();
    });
    loadTheme.mockResolvedValue({ theme: { ...THEME, version: 7 } });
    updateTheme.mockRejectedValueOnce(new ApiError(409, "theme_name_taken"));
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(editor.fieldErrors.name).toBeTruthy();
    expect(editor.conflict.open).toBe(true);
    expect(byRole("alert").textContent).toContain(
      "Not saved: fix what is marked first.",
    );
  });

  it("Save mine anyway says why it cannot save: a pair below 3:1 (#1207 M-6)", async () => {
    await mount();
    await act(async () => editor.setName("Mine"));
    updateTheme.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    await act(async () => {
      await editor.save();
    });
    await act(async () => editor.setToken("text", editor.draft.tokens.surface));
    expect(editor.saveBlockedReason).toBeTruthy();
    await click(byRole("button", "Save mine anyway", byRole("alert")));
    expect(loadTheme).not.toHaveBeenCalled();
    expect(byRole("alert").textContent).toContain(editor.saveBlockedReason!);
  });

  it("a taken name lands at the name, another failure is the general error; the input stays", async () => {
    await mount();
    await act(async () => editor.setName("Lobby"));
    updateTheme.mockRejectedValueOnce(new ApiError(409, "theme_name_taken"));
    await act(async () => {
      await editor.save();
    });
    expect(editor.fieldErrors.name).toBeTruthy();
    expect(editor.error).toBeNull();
    // Typing again clears the field's error.
    await act(async () => editor.setName("Lobby 2"));
    expect(editor.fieldErrors.name).toBeUndefined();
    updateTheme.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await act(async () => {
      await editor.save();
    });
    expect(editor.error).toBeTruthy();
    expect(editor.draft.name).toBe("Lobby 2");
    expect(editor.dirty).toBe(true);
  });

  it("reset returns to the base and is dirty", async () => {
    await mount({
      ...THEME,
      tokens: { ...THEME.tokens, accent: "#123456", fontScale: 1.3 },
    });
    await act(async () => editor.setText("text", "#ff", null));
    await act(async () => editor.reset());
    expect(editor.draft.tokens).toEqual(BUILTIN_THEMES.netrics_dark.tokens);
    expect(editor.draft.texts.text).toBe(
      BUILTIN_THEMES.netrics_dark.tokens.text,
    );
    expect(editor.dirty).toBe(true);
    expect(editor.saveBlockedReason).toBeNull();
  });
});

describe("ThemeInUseModal", () => {
  it("has exactly one button and names each dashboard as a link to it in the Studio", async () => {
    unmount = (
      await mountI18n(
        createElement(ThemeInUseModal, {
          workspaceId: "w1",
          open: true,
          themeName: "Signal",
          dashboards: [
            { id: "d1", name: "Lobby" },
            { id: "d2", name: "Sales" },
          ],
          onOpenChange: () => {},
        }),
      )
    ).unmount;
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("“Signal” is still in use");
    expect(dialog.textContent).toContain("These 2 dashboards use it.");
    const links = [...dialog.querySelectorAll("a")].map((link) => [
      link.textContent,
      link.getAttribute("href"),
    ]);
    expect(links).toEqual([
      ["Lobby", "/workspaces/w1/dashboards/d1/studio"],
      ["Sales", "/workspaces/w1/dashboards/d2/studio"],
    ]);
    const buttons = dialog.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe("Close");
  });
});
