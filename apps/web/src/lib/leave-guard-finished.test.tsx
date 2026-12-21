// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  describeHistory,
  model,
  SETUPS,
  startHistory,
  user,
  type Setup,
} from "./leave-guard-test-history";

/*
 * A finished flow (finishPageStates, useFinishedPageStates): a wizard of
 * `?step=` states on one page, its work guarded at Back, installs on
 * Review and shows Done. Once Done is marked finished, one Back press
 * leaves the page, past every step the wizard pushed, to the entry before
 * it; before that, Back walks the steps one at a time and asks nothing
 * between them. In all six setups (Next's history patch not at all,
 * outside or inside the module's wrapper; with and without the
 * Navigation API). The wizard as the tab's first entry needs a history
 * of its own: leave-guard-finished-first-*.test.tsx.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const QUESTION = "Leave the wizard?";

async function loadKit() {
  vi.resetModules();
  const React = await import("react");
  const guard = await import("./leave-guard");
  const { mountI18n } = await import("@/lib/i18n/test-render");
  const { useState, createElement: h, act } = React;
  const page = {
    setDirty: (_: boolean) => {},
    setDone: (_: boolean) => {},
  };
  function Wizard() {
    const [dirty, setDirty] = useState(false);
    const [done, setDone] = useState(false);
    page.setDirty = setDirty;
    page.setDone = setDone;
    guard.useFinishedPageStates(done);
    return guard.useLeaveGuard(dirty, QUESTION, { history: true });
  }
  return { guard, mountI18n, h, act, page, Wizard };
}
type Kit = Awaited<ReturnType<typeof loadKit>>;

const settle = async (kit: Kit, ms = 40) =>
  kit.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const where = () => window.location.pathname + window.location.search;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/**
 * The wizard after `before` (Templates, or nothing: the wizard as the
 * tab's first entry): work on Sources, Scope, Review, then Done.
 */
async function walkToDone(
  setup: Setup,
  before: string[] = ["/templates"],
): Promise<Kit> {
  const kit = await startHistory(setup, [...before, "/w/stores"], loadKit);
  ({ unmount } = await kit.mountI18n(kit.h(kit.Wizard)));
  await settle(kit);
  await kit.act(async () => kit.page.setDirty(true));
  await settle(kit);
  for (const step of ["scope", "review"]) {
    await kit.act(async () =>
      kit.guard.pushPageState(`/w/stores?step=${step}`),
    );
    await settle(kit);
  }
  // Installed: the work is clean, the page moves on to Done.
  await kit.act(async () => kit.page.setDirty(false));
  await kit.act(async () => kit.guard.pushPageState("/w/stores?step=done"));
  await settle(kit);
  await kit.act(async () => kit.page.setDone(true));
  await settle(kit);
  return kit;
}

describe.each(SETUPS)("a finished flow ($name)", (setup) => {
  it("rule 1: it only carries on a Back the reader pressed (one press leaves, past every step; no press, no move)", async () => {
    const kit = await walkToDone(setup);
    model.codeMoves = 0;
    await settle(kit, 600);
    expect(model.codeMoves).toBe(0);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/templates");
    expect(question()).toBeNull();
    expect(model.codeMoves).toBeGreaterThan(0);
  });

  it("rule 2: it never acts on Forward (Back leaves; Forward returns; Forward again goes on)", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/templates");
    model.codeMoves = 0;
    await kit.act(async () => user.forward());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/w/stores");
    // The wizard shows Done there: the flow is marked on that entry.
    await kit.act(async () => kit.page.setDone(false));
    await kit.act(async () => kit.page.setDone(true));
    await settle(kit);
    await kit.act(async () => user.forward());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/w/stores?step=scope");
    await settle(kit, 600);
    expect(where(), describeHistory()).toBe("/w/stores?step=scope");
    expect(model.codeMoves).toBe(0);
  });

  it("rule 2 across a back/forward-cache stay: nothing queued survives pagehide; a Forward after the restore is a Forward", async () => {
    const kit = await walkToDone(setup);
    // The walk's step leaves the document (its Back goes to another
    // document): no popstate comes back to this one.
    const back = window.history.back;
    window.history.back = () => {};
    await kit.act(async () => user.back());
    await settle(kit, 40);
    window.dispatchEvent(new Event("pagehide"));
    const shown = new Event("pageshow");
    Object.defineProperty(shown, "persisted", { value: true });
    window.dispatchEvent(shown);
    window.history.back = back;
    const landed = where();
    model.codeMoves = 0;
    await kit.act(async () => user.forward());
    await settle(kit, 700);
    expect(where(), describeHistory()).not.toBe(landed);
    expect(model.codeMoves).toBe(0);
  });

  it("rule 2 after the module's own steps: the flow follows them, and a Forward stays a Forward (M5)", async () => {
    const kit = await walkToDone(setup);
    // Work on Done, then saved: the guard's extra entry stays, retired.
    await kit.act(async () => kit.page.setDirty(true));
    await settle(kit);
    await kit.act(async () => kit.page.setDirty(false));
    await settle(kit);
    // The page closes a state of its own (backPageState): the module's
    // own Back, past the retired entry and the one it stands for.
    await kit.act(async () => kit.guard.backPageState());
    await settle(kit, 120);
    const after = where();
    model.codeMoves = 0;
    await kit.act(async () => user.forward());
    await settle(kit, 700);
    expect(where(), describeHistory()).not.toBe(after);
    expect(model.codeMoves).toBe(0);
  });

  it("rule 3: while a guard holds unsaved work, the guard's own rules decide Back", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => kit.page.setDirty(true));
    await settle(kit);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    // A state above where the work began: the step before, guarded
    // there, as without a finished flow; never off the page unasked.
    expect(where(), describeHistory()).toBe("/w/stores?step=review");
    expect(question()).toBeNull();
  });

  it("rule 4: it never outlives its flow (released, Back is a plain Back)", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => kit.page.setDone(false));
    await settle(kit);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/w/stores?step=review");
  });
});
