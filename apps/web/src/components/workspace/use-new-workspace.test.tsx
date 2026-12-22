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
const listWorkspacesInBrowser = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createWorkspace: (...args: unknown[]) => createWorkspace(...args) as unknown,
  listWorkspacesInBrowser: (...args: unknown[]) =>
    listWorkspacesInBrowser(...args) as unknown,
}));

const { ApiError } = await import("@/lib/api");

const t = workspaceEn.workspace.newWorkspace;
/** A workspace the person had before, named as the new one will be. */
const OLD = {
  id: "00000000-0000-4000-8000-0000000000b1",
  name: "Acme",
  role: "owner",
  activeProjectId: null,
};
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
  listWorkspacesInBrowser.mockReset();
  listWorkspacesInBrowser.mockResolvedValue({ workspaces: [OLD] });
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
      [new SyntaxError("Unexpected token"), t.failed],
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

  it("the same field failure again is told again", async () => {
    await mount();
    await type("   ");
    await submit();
    const first = form.told;
    await submit();
    expect(form.nameError).toBe(t.nameRequired);
    expect(form.told).toBe(first + 1);
  });

  it("a new submit shows only its own failure", async () => {
    createWorkspace.mockRejectedValueOnce(
      new ApiError(429, "too_many_requests"),
    );
    await mount();
    await type("Acme");
    await submit();
    expect(form.error).toBe(t.tooMany);
    const told = form.told;
    // Then a validation failure: the Banner's failure is gone.
    await type("  ");
    await submit();
    expect(form.error).toBeNull();
    expect(form.nameError).toBe(t.nameRequired);
    expect(form.told).toBe(told + 1);
    // And a server failure clears the field's.
    createWorkspace.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await type("Acme");
    await submit();
    expect(form.nameError).toBeNull();
    expect(form.error).toBe(t.failed);
  });

  it("an unreadable answer after the server made it goes on to that workspace, without a second request", async () => {
    // The answer fails to parse, but the workspace exists.
    createWorkspace.mockRejectedValueOnce(new SyntaxError("bad json"));
    listWorkspacesInBrowser
      .mockResolvedValueOnce({ workspaces: [OLD] })
      .mockResolvedValueOnce({
        workspaces: [OLD, { ...OLD, id: CREATED.workspace.id }],
      });
    await mount();
    await type("Acme");
    // An older workspace with the same name is not taken for the new one.
    expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
    expect(createWorkspace).toHaveBeenCalledTimes(1);
    expect(form.error).toBeNull();
  });

  it("an unreadable answer and nothing made: the general failure, and a retry sends again", async () => {
    createWorkspace.mockRejectedValueOnce(new SyntaxError("bad json"));
    await mount();
    await type("Acme");
    expect(await submit()).toBeNull();
    expect(form.error).toBe(t.failed);
    expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
    expect(createWorkspace).toHaveBeenCalledTimes(2);
  });

  it("a lost answer that cannot be checked: a retry checks first and never makes a second one", async () => {
    // The request is lost on its way back, and so is the check after it.
    createWorkspace.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    listWorkspacesInBrowser
      .mockResolvedValueOnce({ workspaces: [OLD] })
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      // Back online: the server had made it.
      .mockResolvedValueOnce({
        workspaces: [OLD, { ...OLD, id: CREATED.workspace.id }],
      });
    await mount();
    await type("Acme");
    expect(await submit()).toBeNull();
    expect(form.error).toBe(t.unreachable);
    expect(form.pending).toBe(false);
    expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
    expect(createWorkspace).toHaveBeenCalledTimes(1);
  });

  it("the network down before anything is sent: unreachable, and nothing is sent", async () => {
    listWorkspacesInBrowser.mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    await mount();
    await type("Acme");
    expect(await submit()).toBeNull();
    expect(form.error).toBe(t.unreachable);
    expect(createWorkspace).not.toHaveBeenCalled();
  });

  describe("a server error after the request was sent (fix round 2)", () => {
    const MADE = { ...OLD, id: CREATED.workspace.id };

    it("502 api_unreachable from the proxy: the outcome is checked and the workspace made is adopted", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(502, "api_unreachable"),
      );
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockResolvedValueOnce({ workspaces: [OLD, MADE] });
      await mount();
      await type("Acme");
      expect(await submit()).toEqual({ workspaceId: MADE.id });
      expect(createWorkspace).toHaveBeenCalledTimes(1);
    });

    it("a 5xx whose check fails: the retry checks first and adopts, never a second POST", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(504, "request_failed"),
      );
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockRejectedValueOnce(new ApiError(502, "api_unreachable"))
        .mockResolvedValueOnce({ workspaces: [OLD, MADE] });
      await mount();
      await type("Acme");
      expect(await submit()).toBeNull();
      expect(form.error).toBe(t.failed);
      expect(await submit()).toEqual({ workspaceId: MADE.id });
      expect(createWorkspace).toHaveBeenCalledTimes(1);
    });

    it("a 5xx and nothing made: the general failure, and a retry sends once more", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(500, "internal_error"),
      );
      await mount();
      await type("Acme");
      expect(await submit()).toBeNull();
      expect(form.error).toBe(t.failed);
      expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
      expect(createWorkspace).toHaveBeenCalledTimes(2);
    });

    it("502 api_unreachable reads as could not be reached", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(502, "api_unreachable"),
      );
      await mount();
      await type("Acme");
      await submit();
      expect(form.error).toBe(t.unreachable);
    });

    it("a new workspace the person does not own (an invitation accepted elsewhere) is never adopted", async () => {
      createWorkspace.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockResolvedValue({
          workspaces: [OLD, { ...MADE, role: "editor" }],
        });
      await mount();
      await type("Acme");
      expect(await submit()).toBeNull();
      expect(form.error).toBe(t.unreachable);
      // Nothing of theirs was made: the retry sends.
      expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
      expect(createWorkspace).toHaveBeenCalledTimes(2);
    });

    it("a retry with another name while unknown: the first one, found, is adopted and named", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(502, "api_unreachable"),
      );
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({ workspaces: [OLD, MADE] });
      await mount();
      await type("Acme");
      await submit();
      await type("Beta");
      expect(await submit()).toEqual({
        workspaceId: MADE.id,
        adopted: "Acme",
      });
      expect(createWorkspace).toHaveBeenCalledTimes(1);
    });

    it("a retry with the box changed while unknown: adopted and named too", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(503, "request_failed"),
      );
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({ workspaces: [OLD, MADE] });
      await mount();
      await type("Acme");
      await submit();
      await act(async () => form.setDemo(false));
      expect(await submit()).toEqual({
        workspaceId: MADE.id,
        adopted: "Acme",
      });
    });

    it("a retry with another name while unknown, none made: the new values are sent", async () => {
      createWorkspace.mockRejectedValueOnce(
        new ApiError(502, "api_unreachable"),
      );
      listWorkspacesInBrowser
        .mockResolvedValueOnce({ workspaces: [OLD] })
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({ workspaces: [OLD] });
      await mount();
      await type("Acme");
      await submit();
      await type("Beta");
      await act(async () => form.setDemo(false));
      expect(await submit()).toEqual({ workspaceId: CREATED.workspace.id });
      expect(createWorkspace).toHaveBeenLastCalledWith("Beta", false);
      expect(createWorkspace).toHaveBeenCalledTimes(2);
    });

    it("a 401 on the read before the first request: the session wording, nothing sent", async () => {
      listWorkspacesInBrowser.mockRejectedValueOnce(
        new ApiError(401, "unauthorized"),
      );
      await mount();
      await type("Acme");
      expect(await submit()).toBeNull();
      expect(form.error).toBe("Your session has expired — sign in again.");
      expect(createWorkspace).not.toHaveBeenCalled();
    });
  });
});
