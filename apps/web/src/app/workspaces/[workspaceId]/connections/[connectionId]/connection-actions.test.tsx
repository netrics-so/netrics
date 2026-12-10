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

let registered: readonly Command[] = [];
function Probe() {
  registered = useRegisteredCommands();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(canDelete = true) {
  ({ unmount } = await mountI18n(
    <CommandRegistryProvider>
      <ConnectionActions
        workspaceId="w"
        connectionId="c"
        connectionName="Railway apps"
        oauthProvider={null}
        canDelete={canDelete}
      />
      <Probe />
    </CommandRegistryProvider>,
  ));
}

const button = (text: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  );

describe("ConnectionActions (the danger zone)", () => {
  it("deletes behind a confirmation, and leaves Sync now to the header", async () => {
    await mount();
    expect(button("Sync now")).toBeUndefined();
    expect(registered).toEqual([]);
    await act(async () => button("Delete connection")!.click());
    expect(document.body.textContent).toContain("Delete “Railway apps”?");
    expect(button("Cancel")).toBeDefined();
  });

  it("is nothing for a role that may not delete", async () => {
    await mount(false);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});
