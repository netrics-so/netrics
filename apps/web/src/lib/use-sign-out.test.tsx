// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerLeaveCheck } from "./leave-check";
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
const endNoticeSession = vi.fn();
vi.mock("./notify/notify-provider", () => ({
  endNoticeSession: () => endNoticeSession(),
}));

let state: SignOut;
const KEPT = "netrics.deletedWorkspace";
function Probe() {
  state = useSignOut();
  return null;
}

let root: ReturnType<typeof createRoot> | null = null;
beforeEach(async () => {
  push.mockReset();
  signOut.mockReset();
  endNoticeSession.mockReset();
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

  it("ends the session's notices before it goes to the sign-in page", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    const order: string[] = [];
    endNoticeSession.mockImplementation(() => order.push("notices"));
    push.mockImplementation(() => order.push("push"));
    await act(() => state.signOut());
    expect(order).toEqual(["notices", "push"]);
  });

  it("drops a deleted workspace's kept name, not when signing out failed", async () => {
    window.sessionStorage.setItem(KEPT, '{"name":"Acme","userId":"u","at":1}');
    signOut.mockRejectedValue(new Error("offline"));
    await act(() => state.signOut());
    expect(window.sessionStorage.getItem(KEPT)).not.toBeNull();
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    await act(() => state.signOut());
    expect(window.sessionStorage.getItem(KEPT)).toBeNull();
  });

  it("stay: signs out in place, ends the notices, goes nowhere", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    let outcome: string | null = null;
    await act(async () => {
      outcome = await state.signOut({ stay: true });
    });
    expect(outcome).toBe("signed-out");
    expect(endNoticeSession).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    expect(state.pending).toBe(false);
  });

  it("keeps the notices when signing out failed", async () => {
    signOut.mockRejectedValue(new Error("offline"));
    await act(() => state.signOut());
    expect(endNoticeSession).not.toHaveBeenCalled();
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

  it("asks a page with unsaved changes first, and stays when told to", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    let answer = false;
    const asked = vi.fn(async () => answer);
    const unregister = registerLeaveCheck({ dirty: () => true, ask: asked });
    try {
      let outcome: string | undefined;
      await act(async () => {
        outcome = await state.signOut();
      });
      expect(asked).toHaveBeenCalledTimes(1);
      expect(outcome).toBe("stayed");
      expect(signOut).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(state.pending).toBe(false);
      answer = true;
      await act(async () => {
        outcome = await state.signOut();
      });
      expect(outcome).toBe("signed-out");
      expect(push).toHaveBeenCalledWith("/login");
    } finally {
      unregister();
    }
  });
});
