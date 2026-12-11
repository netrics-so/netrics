// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  confirmLeave,
  registerLeaveCheck,
  type LeaveCheck,
} from "./leave-check";

const removals: (() => void)[] = [];
afterEach(() => {
  for (const remove of removals.splice(0)) remove();
  document.body.innerHTML = "";
});
const register = (check: LeaveCheck) =>
  removals.push(registerLeaveCheck(check));

/** A check that is dirty or not, answers `answer` and records its calls. */
function check(dirty: boolean, answer = true) {
  return {
    dirty: vi.fn(() => dirty),
    ask: vi.fn(async () => answer),
    left: vi.fn(),
  };
}

describe("confirmLeave", () => {
  it("lets the page go when nothing is registered", async () => {
    expect(await confirmLeave()).toBe(true);
  });

  it("lets the page go without asking when nothing is dirty", async () => {
    const clean = check(false);
    register(clean);
    expect(await confirmLeave()).toBe(true);
    expect(clean.ask).not.toHaveBeenCalled();
  });

  it("two dirty guards ask once", async () => {
    const first = check(true);
    const second = check(true);
    register(first);
    register(second);
    expect(await confirmLeave()).toBe(true);
    expect(first.ask).toHaveBeenCalledTimes(1);
    expect(second.ask).not.toHaveBeenCalled();
    // Both hear that the page is being left (no second question later).
    expect(first.left).toHaveBeenCalledTimes(1);
    expect(second.left).toHaveBeenCalledTimes(1);
  });

  it("asks the first dirty guard, not a clean one before it", async () => {
    const clean = check(false);
    const dirty = check(true);
    register(clean);
    register(dirty);
    expect(await confirmLeave()).toBe(true);
    expect(clean.ask).not.toHaveBeenCalled();
    expect(dirty.ask).toHaveBeenCalledTimes(1);
    expect(clean.left).not.toHaveBeenCalled();
  });

  it("Stay resolves false for the navigation and runs no second dialog", async () => {
    const stay = check(true, false);
    const later = check(true);
    register(stay);
    register(later);
    expect(await confirmLeave()).toBe(false);
    expect(stay.ask).toHaveBeenCalledTimes(1);
    expect(later.ask).not.toHaveBeenCalled();
    expect(stay.left).not.toHaveBeenCalled();
    expect(later.left).not.toHaveBeenCalled();
  });

  it("forgets a check once removed", async () => {
    const remove = registerLeaveCheck(check(true, false));
    remove();
    expect(await confirmLeave()).toBe(true);
  });

  it("after Stay the focus returns to the element that had it", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    register({
      dirty: () => true,
      // The dialog takes the focus and leaves it on nothing.
      ask: async () => {
        field.blur();
        return false;
      },
    });
    expect(await confirmLeave()).toBe(false);
    expect(document.activeElement).toBe(field);
  });

  it("after Stay the focus goes to returnFocusTo when the element that had it is gone", async () => {
    const trigger = document.createElement("button");
    const layer = document.createElement("input");
    document.body.append(trigger, layer);
    layer.focus();
    register({
      dirty: () => true,
      ask: async () => {
        // The palette closed: its field is gone.
        layer.remove();
        return false;
      },
    });
    expect(await confirmLeave({ returnFocusTo: trigger })).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("after Stay leaves the focus alone where the dialog put it back", async () => {
    const trigger = document.createElement("button");
    const field = document.createElement("input");
    document.body.append(trigger, field);
    register({
      dirty: () => true,
      ask: async () => {
        field.focus();
        return false;
      },
    });
    expect(await confirmLeave({ returnFocusTo: trigger })).toBe(false);
    expect(document.activeElement).toBe(field);
  });
});
