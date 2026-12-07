// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CommandRegistryProvider,
  useRegisteredCommands,
  type Command,
} from "@/lib/commands/registry";
import { mountI18n } from "@/lib/i18n/test-render";

import { ConnectionActions } from "./connection-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const sync = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  triggerConnectionSync: (...args: unknown[]) => sync(...args),
}));

let registered: readonly Command[] = [];
function Probe() {
  registered = useRegisteredCommands();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  sync.mockReset();
  document.body.innerHTML = "";
});

async function mount(props: { canSync?: boolean; canUpdate?: boolean } = {}) {
  ({ unmount } = await mountI18n(
    <CommandRegistryProvider>
      <ConnectionActions
        workspaceId="w"
        connectionId="c"
        connectionName="Railway apps"
        oauthProvider={null}
        canSync={props.canSync ?? true}
        canUpdate={props.canUpdate ?? true}
        canDelete
      />
      <Probe />
    </CommandRegistryProvider>,
  ));
}

const labels = () => registered.map((command) => command.label);
const button = (text: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  )!;

describe("ConnectionActions in the command palette", () => {
  it("offers Sync now while the page could sync", async () => {
    await mount();
    expect(labels()).toEqual(["Sync Railway apps now"]);
  });

  it("does not offer it where the page cannot sync", async () => {
    await mount({ canSync: false });
    expect(labels()).toEqual([]);
  });

  it("leaves it out while the page is busy, as the button is disabled", async () => {
    // A sync that has not answered yet.
    let finish: () => void = () => {};
    sync.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    await mount();
    await act(async () => {
      void registered[0]!.run();
    });
    expect(button("Sync now").disabled).toBe(true);
    expect(labels()).toEqual([]);
    await act(async () => finish());
    expect(labels()).toEqual(["Sync Railway apps now"]);
  });

  it("leaves it out while a removal is being confirmed", async () => {
    await mount();
    await act(async () => button("Delete connection").click());
    expect(button("Sync now").disabled).toBe(true);
    expect(labels()).toEqual([]);
  });
});
