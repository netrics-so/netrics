// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  CommandRegistryProvider,
  useRegisterCommands,
  type Command,
} from "@/lib/commands/registry";
import { RECENT_KEY } from "@/lib/commands/recent";
import { mountI18n } from "@/lib/i18n/test-render";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import { CommandPalette } from "./command-palette";
import { PaletteProvider, usePalette, type PaletteState } from "./palette";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  localStorage.clear();
  document.body.innerHTML = "";
});

const ran: string[] = [];
const cmd = (
  id: string,
  group: Command["group"],
  label: string,
  hint?: string,
): Command => ({
  id,
  group,
  label,
  ...(hint ? { hint } : {}),
  run: () => {
    ran.push(id);
  },
});

const COMMANDS: Command[] = [
  cmd("page:dashboards", "pages", "Dashboards", "Build"),
  cmd("page:sources", "pages", "Connected", "Data"),
  cmd("action:add-source", "actions", "Add a source"),
  cmd("dashboard:d1", "dashboards", "Revenue overview"),
  cmd("source:s1", "sources", "Stripe production", "Stripe"),
];

let palette: PaletteState;
function Probe() {
  palette = usePalette();
  return null;
}

function PageCommand() {
  useRegisterCommands([cmd("page-own:sync", "actions", "Sync Stripe now")]);
  return null;
}

async function open(
  props: { loading?: boolean; failed?: boolean; page?: boolean } = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountI18n(
    <CommandRegistryProvider>
      <PaletteProvider>
        <Probe />
        {props.page ? <PageCommand /> : null}
        <CommandPalette
          commands={COMMANDS}
          loading={props.loading ?? false}
          failed={props.failed ?? false}
        />
      </PaletteProvider>
    </CommandRegistryProvider>,
    locale,
  ));
  await act(async () => palette.openPalette());
  await settle();
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

const input = () =>
  document.querySelector<HTMLInputElement>('[data-slot="command-input"]')!;
const options = () =>
  [...document.querySelectorAll('[role="option"]')].map(
    (option) =>
      option.querySelector('[data-slot="command-item-label"]')!.textContent,
  );
const headings = () =>
  [...document.querySelectorAll("[cmdk-group-heading]")].map(
    (heading) => heading.textContent,
  );
const selected = () =>
  document.querySelector('[role="option"][aria-selected="true"]')?.textContent;

async function type(text: string) {
  const field = input();
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!.call(field, text);
  await act(async () => {
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

async function press(key: string) {
  await act(async () => {
    input().dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
  await settle();
}

const t = shellEn.shell.palette;

describe("CommandPalette", () => {
  it("lists pages and actions under their headings while nothing is typed", async () => {
    await open();
    expect(headings()).toEqual([t.groups.pages, t.groups.actions]);
    expect(options()).toEqual(["Dashboards", "Connected", "Add a source"]);
    expect(selected()).toContain("Dashboards");
    expect(input().placeholder).toBe(t.placeholder);
  });

  it("filters as you type, named things included, the first row selected", async () => {
    await open();
    await type("stripe");
    expect(headings()).toEqual([t.groups.sources]);
    expect(options()).toEqual(["Stripe production"]);
    expect(selected()).toContain("Stripe production");
    await type(">");
    expect(options()).toEqual(["Add a source"]);
  });

  it("says so when nothing matches", async () => {
    await open();
    await type("zzzz");
    expect(options()).toEqual([]);
    expect(document.body.textContent).toContain(t.empty);
  });

  it("runs the chosen row after closing and lists it under recent next time", async () => {
    ran.length = 0;
    await open();
    await type("revenue");
    await press("Enter");
    expect(palette.open).toBe(false);
    expect(ran).toEqual(["dashboard:d1"]);
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual([
      "dashboard:d1",
    ]);
    await act(async () => palette.openPalette());
    await settle();
    expect(input().value).toBe("");
    expect(headings()[0]).toBe(t.groups.recent);
    expect(options()[0]).toBe("Revenue overview");
  });

  it("does not remember actions as recent", async () => {
    await open();
    await type(">add");
    await press("Enter");
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it("shows that the workspace is still being searched, not that nothing was found", async () => {
    await open({ loading: true });
    await type("zzzz");
    expect(document.body.textContent).toContain(t.loading);
    expect(document.body.textContent).not.toContain(t.empty);
  });

  it("notes in one line that some things could not be loaded", async () => {
    await open({ failed: true });
    expect(
      document.querySelector('[data-slot="command-note"]')?.textContent,
    ).toBe(t.failed);
    expect(options()).toContain("Dashboards");
  });

  it("lists a page's own commands while the page is mounted", async () => {
    await open({ page: true });
    await type("sync");
    expect(options()).toEqual(["Sync Stripe now"]);
  });

  it("speaks German", async () => {
    await open({}, "de");
    const de = shellDe.shell.palette;
    expect(input().placeholder).toBe(de.placeholder);
    expect(
      document.querySelector('[data-slot="command-footer"]')?.textContent,
    ).toBe(
      `${de.keys.moveKey}${de.keys.move}${de.keys.openKey}${de.keys.open}${de.keys.actionsOnlyKey}${de.keys.actionsOnly}`,
    );
  });

  it("limits a long group and says how many more there are", async () => {
    const many = Array.from({ length: 60 }, (_, n) =>
      cmd(`dashboard:${n}`, "dashboards", `Board ${n}`),
    );
    ({ unmount } = await mountI18n(
      <PaletteProvider>
        <Probe />
        <CommandPalette commands={many} />
      </PaletteProvider>,
    ));
    await act(async () => palette.openPalette());
    await settle();
    await type("board");
    expect(options()).toHaveLength(50);
    expect(
      document.querySelector('[data-slot="command-more"]')?.textContent,
    ).toMatch(/^10 more/);
  });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, refresh() {} }),
}));
