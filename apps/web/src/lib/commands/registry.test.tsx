// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import {
  COMMAND_GROUPS,
  CommandRegistryProvider,
  createCommandRegistry,
  useRegisterCommands,
  useRegisteredCommands,
  type Command,
} from "./registry";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const command = (id: string, label = id): Command => ({
  id,
  group: "actions",
  label,
  run() {},
});

describe("createCommandRegistry", () => {
  it("lists the commands of every owner, in the order they came", () => {
    const registry = createCommandRegistry();
    const a = {};
    const b = {};
    registry.set(a, [command("a1"), command("a2")]);
    registry.set(b, [command("b1")]);
    expect(registry.snapshot().map((c) => c.id)).toEqual(["a1", "a2", "b1"]);
    registry.set(a, [command("a3")]);
    expect(registry.snapshot().map((c) => c.id)).toEqual(["a3", "b1"]);
    registry.remove(a);
    expect(registry.snapshot().map((c) => c.id)).toEqual(["b1"]);
  });

  it("tells subscribers about changes, and keeps the snapshot otherwise", () => {
    const registry = createCommandRegistry();
    let calls = 0;
    const stop = registry.subscribe(() => (calls += 1));
    const before = registry.snapshot();
    expect(registry.snapshot()).toBe(before);
    registry.set({}, [command("x")]);
    expect(calls).toBe(1);
    expect(registry.snapshot()).not.toBe(before);
    stop();
    registry.set({}, [command("y")]);
    expect(calls).toBe(1);
  });

  it("knows the groups in display order", () => {
    expect(COMMAND_GROUPS).toEqual([
      "recent",
      "pages",
      "actions",
      "dashboards",
      "sources",
      "screens",
      "goals",
      "people",
      "projects",
      "workspaces",
    ]);
  });
});

describe("useRegisterCommands", () => {
  let root: Root | null = null;
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("registers a component's commands while it is mounted", async () => {
    let seen: readonly Command[] = [];
    let setLabel: (label: string) => void = () => {};
    let setShown: (shown: boolean) => void = () => {};
    function Page() {
      const [label, set] = useState("Sync all");
      setLabel = set;
      useRegisterCommands([command("page:sync", label)]);
      return null;
    }
    function Palette() {
      seen = useRegisteredCommands();
      return null;
    }
    function App() {
      const [shown, set] = useState(true);
      setShown = set;
      return (
        <CommandRegistryProvider>
          {shown ? <Page /> : null}
          <Palette />
        </CommandRegistryProvider>
      );
    }
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root!.render(<App />));
    expect(seen.map((c) => c.label)).toEqual(["Sync all"]);
    await act(async () => setLabel("Sync everything"));
    expect(seen.map((c) => c.label)).toEqual(["Sync everything"]);
    await act(async () => setShown(false));
    expect(seen).toEqual([]);
  });

  it("does nothing outside a registry", async () => {
    function Page() {
      useRegisterCommands([command("x")]);
      return <p>page</p>;
    }
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root!.render(<Page />));
    expect(document.body.textContent).toBe("page");
  });
});
