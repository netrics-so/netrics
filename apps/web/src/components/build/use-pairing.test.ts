// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceEn } from "@/messages/workspace/en";

import { groupPairingCode, usePairing, type Pairing } from "./use-pairing";

/*
 * The pairing form's hook (spec "Pair a screen"; Review Focus 4): a code
 * typed in lower case, with spaces or a dash is the same code, shown
 * grouped as the TV shows it; the lookup that suggests a name runs once
 * per complete code; a wrong, expired or used code is the Code field's
 * error and leaves the other fields; a double click pairs once. The codes
 * here are the obviously fake fixture codes the tests use everywhere.
 */

const lookupPairing = vi.fn();
const approveDevice = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  lookupPairing: (...args: unknown[]) => lookupPairing(...args) as unknown,
  approveDevice: (...args: unknown[]) => approveDevice(...args) as unknown,
}));

const t = workspaceEn.devices.pairing;
const DASH = "00000000-0000-4000-8000-0000000000d1";

let pairing: Pairing;
function Probe(props: Parameters<typeof usePairing>[0]) {
  pairing = usePairing(props);
  return null;
}

let unmount: (() => Promise<void>) | null = null;
async function mount(props: Partial<Parameters<typeof usePairing>[0]> = {}) {
  ({ unmount } = await mountI18n(
    createElement(Probe, {
      workspaceId: "w1",
      initialDashboardId: DASH,
      ...props,
    }),
  ));
}
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
async function type(text: string) {
  await act(async () => pairing.setCode(text));
  await settle();
}

/** A promise with its resolve and reject in reach. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  lookupPairing.mockReset();
  approveDevice.mockReset();
  lookupPairing.mockResolvedValue({ pairing: { platform: "web" } });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

describe("groupPairingCode", () => {
  it("shows a code in upper case, grouped in fours, without the spaces", () => {
    expect(groupPairingCode("abcd")).toBe("ABCD");
    expect(groupPairingCode("abcde")).toBe("ABCD-E");
    expect(groupPairingCode(" ab cd-ef gh ")).toBe("ABCD-EFGH");
    // A dash typed after four characters stays out of the way.
    expect(groupPairingCode("ABCD-")).toBe("ABCD");
    // Never longer than a code.
    expect(groupPairingCode("ABCDEFGHJK")).toBe("ABCD-EFGH");
  });
});

describe("usePairing", () => {
  it('"abcd efgh", "ABCD-EFGH" and "abcdefgh" are the same complete code', async () => {
    await mount();
    for (const typed of ["abcd efgh", "ABCD-EFGH", "abcdefgh"]) {
      await type(typed);
      expect(pairing.code).toBe("ABCD-EFGH");
    }
    // One code: looked up once, whichever way it was typed.
    expect(lookupPairing.mock.calls).toEqual([["ABCDEFGH"]]);
  });

  it("seven characters are not complete and look nothing up", async () => {
    await mount();
    await type("abcd efg");
    expect(pairing.code).toBe("ABCD-EFG");
    expect(lookupPairing).not.toHaveBeenCalled();
    expect(pairing.suggestedName).toBeNull();
    // Submitting says what is missing and sends nothing.
    await act(async () => void (await pairing.submit()));
    expect(pairing.codeError).toBe(t.codeIncomplete);
    expect(approveDevice).not.toHaveBeenCalled();
  });

  it("the lookup runs once per complete code, again when the code changes", async () => {
    await mount({ initialCode: "acde fghj" });
    expect(pairing.code).toBe("ACDE-FGHJ");
    expect(lookupPairing.mock.calls).toEqual([["ACDEFGHJ"]]);
    await type("ACDE-FGH");
    await type("ACDE-FGHJ");
    expect(lookupPairing).toHaveBeenCalledTimes(1);
    await type("ACDE-FGHK");
    expect(lookupPairing.mock.calls).toEqual([["ACDEFGHJ"], ["ACDEFGHK"]]);
  });

  it("the suggested name fills an untouched Name and never overwrites a typed one", async () => {
    await mount();
    expect(pairing.name).toBe("");
    await type("ABCD-EFGH");
    expect(pairing.suggestedName).toBe("Browser");
    expect(pairing.name).toBe("Browser");
    // A device that reports no platform is an Apple TV app before #406.
    lookupPairing.mockResolvedValue({ pairing: { platform: null } });
    await type("ABCD-EFGJ");
    expect(pairing.name).toBe("Apple TV");

    await act(async () => pairing.setName("Lobby left"));
    lookupPairing.mockResolvedValue({ pairing: { platform: "ipados" } });
    await type("ABCD-EFGK");
    expect(pairing.suggestedName).toBe("iPad");
    expect(pairing.name).toBe("Lobby left");
  });

  it("an answer for a code no longer typed changes nothing", async () => {
    const slow = deferred<unknown>();
    lookupPairing.mockReturnValueOnce(slow.promise);
    await mount();
    await type("ABCD-EFGH");
    await type("ABCD");
    await act(async () => slow.resolve({ pairing: { platform: "ios" } }));
    await settle();
    expect(pairing.suggestedName).toBeNull();
    expect(pairing.name).toBe("");
  });

  it("an expired or used code sets codeError and leaves the other fields", async () => {
    await mount();
    await type("ABCD-EFGH");
    await act(async () => pairing.setName("Lobby left"));
    approveDevice.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    let result: unknown;
    await act(async () => {
      result = await pairing.submit();
    });
    expect(result).toBeNull();
    expect(pairing.codeError).toBe(t.codeInvalid);
    expect(pairing.error).toBeNull();
    expect(pairing.code).toBe("ABCD-EFGH");
    expect(pairing.name).toBe("Lobby left");
    expect(pairing.dashboardId).toBe(DASH);
    expect(pairing.dirty).toBe(true);
    // A changed code takes the error away.
    await type("ABCD-EFGJ");
    expect(pairing.codeError).toBeNull();
  });

  it("a code the lookup does not know is the Code field's error at once", async () => {
    lookupPairing.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await mount({ initialCode: "ABCD-EFGH" });
    expect(pairing.codeError).toBe(t.codeInvalid);
    expect(pairing.name).toBe("");
  });

  it("a code the lookup or a Pair screen already rejected is not sent again (each costs an attempt)", async () => {
    lookupPairing.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await mount({ initialCode: "ABCD-EFGH" });
    expect(pairing.codeError).toBe(t.codeInvalid);
    await act(async () => void (await pairing.submit()));
    expect(approveDevice).not.toHaveBeenCalled();
    expect(pairing.codeError).toBe(t.codeInvalid);

    // Another code is sent; rejected by the server, it is not sent twice.
    lookupPairing.mockResolvedValue({ pairing: { platform: "web" } });
    approveDevice.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await type("ABCD-EFGJ");
    await act(async () => void (await pairing.submit()));
    await act(async () => void (await pairing.submit()));
    expect(approveDevice).toHaveBeenCalledTimes(1);
    // A new code is sent again.
    await type("ABCD-EFGK");
    await act(async () => void (await pairing.submit()));
    expect(approveDevice).toHaveBeenCalledTimes(2);
  });

  it("any other failure is the form's error and keeps the input", async () => {
    await mount();
    await type("ABCD-EFGH");
    approveDevice.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => void (await pairing.submit()));
    expect(pairing.error).not.toBeNull();
    expect(pairing.codeError).toBeNull();
    expect(pairing.code).toBe("ABCD-EFGH");
    expect(pairing.name).toBe("Browser");
    // A dashboard gone meanwhile is not the code's problem.
    approveDevice.mockRejectedValueOnce(
      new ApiError(404, "dashboard_not_found"),
    );
    await act(async () => void (await pairing.submit()));
    expect(pairing.codeError).toBeNull();
    expect(pairing.dashboardError).not.toBeNull();
  });

  it("submit twice runs one request", async () => {
    const answer = deferred<unknown>();
    approveDevice.mockReturnValue(answer.promise);
    await mount();
    await type("abcd efgh");
    let first: Promise<unknown> = Promise.resolve();
    let second: Promise<unknown> = Promise.resolve();
    await act(async () => {
      first = pairing.submit();
      second = pairing.submit();
    });
    expect(pairing.submitting).toBe(true);
    await act(async () =>
      answer.resolve({ device: { id: "s9", name: "Browser" } }),
    );
    expect(approveDevice).toHaveBeenCalledTimes(1);
    expect(approveDevice).toHaveBeenCalledWith("w1", {
      code: "ABCDEFGH",
      name: "Browser",
      dashboardId: DASH,
    });
    expect(await first).toEqual({ deviceId: "s9", name: "Browser" });
    // The second sent nothing: the first one reports.
    expect(await second).toBeNull();
    expect(pairing.submitting).toBe(false);
  });

  it("is dirty while it differs from how it opened; edit then revert is clean; clean after pairing", async () => {
    await mount({ initialCode: "ABCD-EFGH" });
    expect(pairing.dirty).toBe(false);
    await act(async () => pairing.setDashboardId(null));
    expect(pairing.dirty).toBe(true);
    await act(async () => pairing.setDashboardId(DASH));
    expect(pairing.dirty).toBe(false);
    await act(async () => pairing.setName("Lobby"));
    expect(pairing.dirty).toBe(true);
    await act(async () => pairing.setName("Browser"));
    expect(pairing.dirty).toBe(false);
    await type("abcd-efgh ");
    expect(pairing.dirty).toBe(false);

    await act(async () => pairing.setName("Lobby"));
    approveDevice.mockResolvedValue({ device: { id: "s9", name: "Lobby" } });
    await act(async () => void (await pairing.submit()));
    expect(pairing.dirty).toBe(false);
  });

  it("a name left empty takes the suggestion; without one it is the Name field's error", async () => {
    await mount();
    await type("ABCD-EFGH");
    await act(async () => pairing.setName("   "));
    approveDevice.mockResolvedValue({ device: { id: "s9", name: "Browser" } });
    await act(async () => void (await pairing.submit()));
    expect(approveDevice.mock.calls[0]![1]).toMatchObject({ name: "Browser" });

    await unmount?.();
    lookupPairing.mockRejectedValue(new TypeError("Failed to fetch"));
    approveDevice.mockClear();
    await mount();
    await type("ABCD-EFGH");
    await act(async () => void (await pairing.submit()));
    expect(pairing.nameError).toBe(t.nameRequired);
    expect(approveDevice).not.toHaveBeenCalled();
  });
});
