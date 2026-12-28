// @vitest-environment jsdom
import { act, useState } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { CommandRegistryProvider } from "@/lib/commands/registry";
import { mountI18n, settled } from "@/lib/i18n/test-render";
import { NotifyProvider } from "@/lib/notify/notify-provider";
import { shellEn } from "@/messages/shell/en";

import { PaletteProvider, usePalette, type PaletteState } from "./palette";
import { ShellPalette, type ShellPaletteProps } from "./shell-palette";

/*
 * The shell's palette (ShellPalette): the shell's pages and actions under
 * the member's permissions, the menu's action only where the menu can be
 * toggled (not on a phone, followed while the palette is open), and its
 * commands built again only when what they show changes.
 */

const built = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/lib/commands/built-in", async (original) => {
  const actual = await original<typeof import("@/lib/commands/built-in")>();
  return {
    ...actual,
    builtInCommands: (...args: Parameters<typeof actual.builtInCommands>) => {
      built.count += 1;
      return actual.builtInCommands(...args);
    },
  };
});
vi.mock("@/lib/commands/use-named-things", async () => {
  const { NO_NAMED_THINGS } = await import("@/lib/commands/named");
  const state = { things: NO_NAMED_THINGS, loading: false, failed: false };
  return { useNamedThings: () => state };
});
vi.mock("next/navigation", () => {
  const router = { push() {}, replace() {}, refresh() {} };
  return {
    useRouter: () => router,
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(window.location.search),
  };
});

/** The phone media query's state and listeners, as a test sets them. */
const media = { wide: true, listeners: new Set<() => void>() };
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => {
  media.wide = true;
  media.listeners.clear();
  built.count = 0;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-width") ? media.wide : false;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) =>
      media.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      media.listeners.delete(listener),
    addListener() {},
    removeListener() {},
  }));
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.innerHTML = "";
});

const PROPS: ShellPaletteProps = {
  workspaceId: "w1",
  workspaces: [{ id: "w1", name: "Acme" }],
  projects: [],
  activeProjectId: null,
  projectSwitch: {
    activeId: null,
    pending: null,
    failed: null,
    choose: async () => "switched",
    dismiss() {},
  },
  language: null,
  permissions: { viewDevices: true, createConnections: true },
  menu: "full",
  toggleMenu() {},
};

let palette: PaletteState;
let rerender: () => void = () => {};
function Host() {
  palette = usePalette();
  const [, setCount] = useState(0);
  rerender = () => setCount((count) => count + 1);
  return <ShellPalette {...PROPS} />;
}

async function open() {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <CommandRegistryProvider>
        <PaletteProvider>
          <Host />
        </PaletteProvider>
      </CommandRegistryProvider>
    </NotifyProvider>,
  ));
  await act(async () => palette.openPalette());
  expect(await settled()).toBe(true);
}

const t = shellEn.shell.palette;
const labels = () =>
  [...document.querySelectorAll('[role="option"]')].map(
    (option) =>
      option.querySelector('[data-slot="command-item-label"]')!.textContent,
  );

describe("ShellPalette", () => {
  it("lists the shell's pages and actions, the menu's action where the menu can be toggled", async () => {
    await open();
    expect(labels()).toContain(t.actions.minimizeMenu);
    expect(labels()).toContain(t.actions.signOut);
  });

  it("follows a change to a phone's size while open: the menu's action goes, and comes back", async () => {
    await open();
    expect(labels()).toContain(t.actions.minimizeMenu);
    await act(async () => {
      media.wide = false;
      for (const listener of [...media.listeners]) listener();
    });
    expect(await settled()).toBe(true);
    expect(labels()).not.toContain(t.actions.minimizeMenu);
    await act(async () => {
      media.wide = true;
      for (const listener of [...media.listeners]) listener();
    });
    expect(await settled()).toBe(true);
    expect(labels()).toContain(t.actions.minimizeMenu);
  });

  it("builds its commands again only when what they show changes, not at every render", async () => {
    await open();
    const before = built.count;
    expect(before).toBeGreaterThan(0);
    await act(async () => rerender());
    await act(async () => rerender());
    expect(await settled()).toBe(true);
    expect(built.count).toBe(before);
  });
});
