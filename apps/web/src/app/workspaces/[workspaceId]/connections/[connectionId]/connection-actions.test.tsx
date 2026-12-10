// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CommandRegistryProvider,
  useRegisteredCommands,
  type Command,
} from "@/lib/commands/registry";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle, typeInto } from "@/test/interact";

import { ConnectionActions } from "./connection-actions";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
}));
const remove = vi.fn();
const impact = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  deleteConnection: (...args: unknown[]) => remove(...args),
  connectionDatasetImpact: (...args: unknown[]) => impact(...args),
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
  push.mockReset();
  remove.mockReset();
  impact.mockReset();
});

async function mount(canDelete = true, datasetKeys: string[] = []) {
  ({ unmount } = await mountI18n(
    <CommandRegistryProvider>
      <ConnectionActions
        workspaceId="w"
        connectionId="c"
        connectionName="Railway apps"
        oauthProvider={null}
        canDelete={canDelete}
        datasetKeys={datasetKeys}
      />
      <Probe />
    </CommandRegistryProvider>,
  ));
}

const button = (text: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  );

const modal = () => document.querySelector('[data-slot="modal"]');

describe("ConnectionActions (the danger zone)", () => {
  it("deletes behind a type-to-confirm question naming the source, and leaves Sync now to the header", async () => {
    await mount();
    expect(button("Sync now")).toBeUndefined();
    expect(registered).toEqual([]);
    expect(document.querySelector("#danger-zone h2")?.textContent).toBe(
      "Danger zone",
    );
    await click(button("Delete connection…")!);
    await settle();
    expect(modal()?.textContent).toContain("Delete “Railway apps”?");
    const confirm = [...modal()!.querySelectorAll("button")].find(
      (element) => element.textContent === "Delete",
    )!;
    expect(confirm.disabled).toBe(true);
    await typeInto(
      modal()!.querySelector("input") as HTMLInputElement,
      "Railway apps",
    );
    expect(confirm.disabled).toBe(false);
    remove.mockResolvedValue({ revocation: null });
    await click(confirm);
    await settle();
    expect(remove).toHaveBeenCalledWith("w", "c");
    // A plain delete is told on the Connected list.
    expect(push).toHaveBeenCalledWith("/workspaces/w/sources?deleted=1");
  });

  it("names the dashboards and screens that show its data", async () => {
    impact.mockResolvedValue({
      keys: ["deployments"],
      preparations: [],
      models: [],
      dashboards: [
        { id: "d1", name: "Ops board", widgets: [], viaFilter: false },
      ],
      screens: [{ id: "s1", name: "Lobby", dashboardId: "d1" }],
      hidden: 0,
    });
    await mount(true, ["deployments"]);
    await click(button("Delete connection…")!);
    await settle();
    expect(impact).toHaveBeenCalledWith("w", "c", ["deployments"]);
    expect(modal()?.textContent).toContain(
      "The dashboard “Ops board” shows its data.",
    );
    expect(modal()?.textContent).toContain("The screen “Lobby” shows it.");
  });

  it("a refused delete says why in the card, and stays", async () => {
    await mount();
    await click(button("Delete connection…")!);
    await settle();
    await typeInto(
      modal()!.querySelector("input") as HTMLInputElement,
      "Railway apps",
    );
    remove.mockRejectedValue(new Error("boom"));
    await click(
      [...modal()!.querySelectorAll("button")].find(
        (element) => element.textContent === "Delete",
      )!,
    );
    await settle();
    expect(push).not.toHaveBeenCalled();
    expect(
      document.querySelector('#danger-zone [role="alert"]')?.textContent,
    ).toContain("Not removed");
  });

  it("is nothing for a role that may not delete", async () => {
    await mount(false);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});
