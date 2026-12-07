import { afterEach, describe, expect, it, vi } from "vitest";

import { confirmLeave, registerLeaveCheck } from "./leave-check";

const removals: (() => void)[] = [];
afterEach(() => {
  for (const remove of removals.splice(0)) remove();
});
const register = (check: () => Promise<boolean>) =>
  removals.push(registerLeaveCheck(check));

describe("confirmLeave", () => {
  it("lets the page go when nothing is registered", async () => {
    expect(await confirmLeave()).toBe(true);
  });

  it("asks each check and goes only when all say leave", async () => {
    const first = vi.fn(async () => true);
    const second = vi.fn(async () => true);
    register(first);
    register(second);
    expect(await confirmLeave()).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("stays at the first stay, and asks no further", async () => {
    const stay = vi.fn(async () => false);
    const later = vi.fn(async () => true);
    register(stay);
    register(later);
    expect(await confirmLeave()).toBe(false);
    expect(later).not.toHaveBeenCalled();
  });

  it("forgets a check once removed", async () => {
    const remove = registerLeaveCheck(async () => false);
    remove();
    expect(await confirmLeave()).toBe(true);
  });
});
