// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useProjectSwitch, type ProjectSwitch } from "./use-project-switch";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
}));

const setActiveProject = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  setActiveProject: (...args: unknown[]) => setActiveProject(...args),
}));

let current: ProjectSwitch;
function Probe() {
  current = useProjectSwitch("w1", null);
  return null;
}

let root: Root | null = null;
beforeEach(() => {
  refresh.mockReset();
  setActiveProject.mockReset();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("useProjectSwitch", () => {
  it("lets only one of two calls in the same tick switch", async () => {
    let finish: () => void = () => {};
    setActiveProject.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Probe />));
    // Both before React re-renders: the same instance, the same tick (the
    // palette and a switcher holding the shell's one instance).
    const { choose } = current;
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    await act(async () => {
      first = choose("p1");
      second = choose("p2");
      expect(await second).toBe("busy");
      finish();
      expect(await first).toBe("switched");
    });
    expect(setActiveProject).toHaveBeenCalledTimes(1);
    expect(setActiveProject).toHaveBeenCalledWith("w1", "p1");
    expect(current.activeId).toBe("p1");
    // Free again afterwards.
    setActiveProject.mockResolvedValue(undefined);
    await act(async () => {
      expect(await current.choose(null)).toBe("switched");
    });
  });
});
