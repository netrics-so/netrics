// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSignOut, type SignOut } from "./use-sign-out";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
}));
const signOut = vi.fn();
vi.mock("./auth", () => ({ signOut: () => signOut() }));

let state: SignOut;
function Probe() {
  state = useSignOut();
  return null;
}

let root: ReturnType<typeof createRoot> | null = null;
beforeEach(async () => {
  push.mockReset();
  signOut.mockReset();
  root = createRoot(document.createElement("div"));
  await act(async () => root!.render(<Probe />));
});
afterEach(async () => {
  await act(async () => root!.unmount());
});

describe("useSignOut", () => {
  it("goes to the sign-in page when it worked", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    await act(() => state.signOut());
    expect(push).toHaveBeenCalledWith("/login");
    expect(state.failed).toBe(false);
  });

  it("is idle again and says it failed when the request throws", async () => {
    signOut.mockRejectedValue(new Error("offline"));
    await act(() => state.signOut());
    expect(state.pending).toBe(false);
    expect(state.failed).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });

  it("also when the server answers with an error", async () => {
    signOut.mockResolvedValue({ data: null, error: { status: 500 } });
    await act(() => state.signOut());
    expect(state.pending).toBe(false);
    expect(state.failed).toBe(true);
    // A retry that works clears it.
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    await act(() => state.signOut());
    expect(state.failed).toBe(false);
    expect(push).toHaveBeenCalledWith("/login");
  });
});
