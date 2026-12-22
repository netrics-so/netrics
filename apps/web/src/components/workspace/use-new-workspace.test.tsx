// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceEn } from "@/messages/workspace/en";

import { useNewWorkspace, type NewWorkspace } from "./use-new-workspace";

/*
 * The new workspace's form state and its one request (spec "Name your
 * workspace", "New workspace"): the demo box, the name's limits, one
 * request at a time, and what each refusal of POST /v1/workspaces does
 * (Review Focus 2: a stale form that meets 403 email_not_confirmed).
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const createWorkspace = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createWorkspace: (...args: unknown[]) => createWorkspace(...args) as unknown,
}));

const { ApiError } = await import("@/lib/api");

const t = workspaceEn.workspace.newWorkspace;
const CREATED = {
  workspace: { id: "00000000-0000-4000-8000-0000000000a1", name: "Acme" },
  demoDashboardId: null,
};

let form: NewWorkspace;
function Probe({ onGate }: { onGate?: () => void }) {
  form = useNewWorkspace(onGate ? { onGate } : {});
  return null;
}

let unmount: (() => Promise<void>) | null = null;
async function mount(onGate?: () => void) {
  ({ unmount } = await mountI18n(<Probe onGate={onGate} />));
}
async function type(name: string) {
  await act(async () => form.setName(name));
}
async function submit() {
  let result: Awaited<ReturnType<NewWorkspace["submit"]>> = null;
  await act(async () => {
    result = await form.submit();
  });
  return result;
}

beforeEach(() => {
  refresh.mockReset();
  createWorkspace.mockReset();
  createWorkspace.mockResolvedValue(CREATED);
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

describe("useNewWorkspace", () => {
  it("demo starts ticked and is sent as withDemo", async () => {
    await mount();
    expect(form.demo).toBe(true);
    expect(form.dirty).toBe(false);
    await type("  Acme  ");
    expect(form.dirty).toBe(true);
    expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
    // Trimmed, with the box as it is.
    expect(createWorkspace).toHaveBeenCalledWith("Acme", true);
    // Pending stays on: the caller leaves for the new workspace.
    expect(form.pending).toBe(true);
  });

  it("an unticked box is sent as withDemo false, and is unsaved work", async () => {
    await mount();
    await act(async () => form.setDemo(false));
    expect(form.dirty).toBe(true);
    await type("Acme");
    await submit();
    expect(createWorkspace).toHaveBeenCalledWith("Acme", false);
  });

  it("a name of spaces is the field's error and sends nothing", async () => {
    await mount();
    for (const name of ["", "   ", "\t "]) {
      await type(name);
      expect(await submit()).toBeNull();
      expect(form.nameError).toBe(t.nameRequired);
      expect(form.error).toBeNull();
    }
    expect(createWorkspace).not.toHaveBeenCalled();
    // Typing clears it.
    await type("A");
    expect(form.nameError).toBeNull();
  });

  it("a name over 100 characters is the field's error and sends nothing", async () => {
    await mount();
    await type("x".repeat(101));
    expect(await submit()).toBeNull();
    expect(form.nameError).toBe("Use at most 100 characters.");
    expect(createWorkspace).not.toHaveBeenCalled();
    // 100 after trimming is fine (the server trims too).
    await type(` ${"x".repeat(100)} `);
    await submit();
    expect(createWorkspace).toHaveBeenCalledWith("x".repeat(100), true);
  });

  it("a double submit sends one request", async () => {
    let answer: (value: unknown) => void = () => {};
    createWorkspace.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    await mount();
    await type("Acme");
    let first: Promise<unknown> = Promise.resolve();
    let second: Promise<unknown> = Promise.resolve();
    await act(async () => {
      first = form.submit();
      second = form.submit();
    });
    expect(form.pending).toBe(true);
    await act(async () => {
      answer(CREATED);
      await first;
    });
    expect(await second).toBeNull();
    expect(createWorkspace).toHaveBeenCalledTimes(1);
    // After a success, still one: the form is on its way out.
    await submit();
    expect(createWorkspace).toHaveBeenCalledTimes(1);
  });

  it("403 email_not_confirmed reloads into the step: onGate is called and no error text is set", async () => {
    createWorkspace.mockRejectedValue(new ApiError(403, "email_not_confirmed"));
    const onGate = vi.fn();
    await mount(onGate);
    await type("Acme");
    expect(await submit()).toBeNull();
    expect(onGate).toHaveBeenCalledOnce();
    expect(form.error).toBeNull();
    expect(form.nameError).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("403 email_not_confirmed without onGate refreshes the page", async () => {
    createWorkspace.mockRejectedValue(new ApiError(403, "email_not_confirmed"));
    await mount();
    await type("Acme");
    await submit();
    expect(refresh).toHaveBeenCalledOnce();
    expect(form.error).toBeNull();
    expect(form.pending).toBe(false);
  });

  it("another failure is the error and keeps the name", async () => {
    const cases: [unknown, string][] = [
      [new ApiError(429, "too_many_requests"), t.tooMany],
      [new TypeError("Failed to fetch"), t.unreachable],
      [new ApiError(500, "internal_error"), t.failed],
      [new ApiError(502, "request_failed"), t.failed],
      [
        new ApiError(401, "unauthorized"),
        "Your session has expired — sign in again.",
      ],
      [
        new ApiError(400, "invalid_request"),
        "The request was invalid — check your input.",
      ],
    ];
    await mount();
    await act(async () => form.setDemo(false));
    for (const [cause, message] of cases) {
      createWorkspace.mockRejectedValueOnce(cause);
      await type("Acme");
      expect(await submit()).toBeNull();
      expect(form.error).toBe(message);
      expect(form.name).toBe("Acme");
      expect(form.demo).toBe(false);
      expect(form.pending).toBe(false);
    }
    // Tried again: the error is cleared while it runs, and it works.
    await submit();
    expect(form.error).toBeNull();
    expect(createWorkspace).toHaveBeenCalledTimes(cases.length + 1);
  });
});
