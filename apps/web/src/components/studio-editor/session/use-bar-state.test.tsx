// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import { renderHook } from "../test-hook";
import { useSaveReason } from "./use-bar-state";

// Why a save cannot start (call 8), for every control that saves: Save,
// Make primary (a clean draft too) and the banner's "Try again" (#1455).

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.unstubAllGlobals();
});

async function reason(
  clean: boolean,
  {
    saving = false,
    waiting = false,
    dirty = false,
    online = true,
  }: { saving?: boolean; waiting?: boolean; dirty?: boolean; online?: boolean },
) {
  vi.stubGlobal("navigator", { ...navigator, onLine: online });
  const value = {
    session: { saving, waiting },
    dirty,
  } as unknown as StudioContextValue;
  const hook = await renderHook(useSaveReason, clean ? { clean } : {}, {
    wrap: (node) => <StudioProvider value={value}>{node}</StudioProvider>,
  });
  const answer = hook.current();
  await hook.unmount();
  return answer;
}

describe("useSaveReason", () => {
  it("Save: nothing to save, offline, a check, a save, the most pressing first", async () => {
    expect(await reason(false, {})).toBe("No changes to save.");
    expect(await reason(false, { dirty: true })).toBeNull();
    expect(await reason(false, { dirty: true, online: false })).toBe(
      "You are offline. Your changes stay here until you save.",
    );
    expect(await reason(false, { dirty: true, waiting: true })).toBe(
      "Waiting for a check to finish.",
    );
    expect(
      await reason(false, { dirty: true, saving: true, online: false }),
    ).toBe("Saving…");
  });

  it("a control that saves a clean draft too (Make primary): offline and a check stop it, a clean draft does not", async () => {
    expect(await reason(true, {})).toBeNull();
    expect(await reason(true, { online: false })).toBe(
      "You are offline. Your changes stay here until you save.",
    );
    expect(await reason(true, { waiting: true })).toBe(
      "Waiting for a check to finish.",
    );
  });
});
