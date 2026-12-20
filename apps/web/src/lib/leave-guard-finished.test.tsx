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
 * Navigation API).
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

/** Templates, then the wizard: work on Sources, Scope, Review, then Done. */
async function walkToDone(setup: Setup): Promise<Kit> {
  const kit = await startHistory(setup, ["/templates", "/w/stores"], loadKit);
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
  return kit;
}

describe.each(SETUPS)("a finished flow ($name)", (setup) => {
  it("one Back from Done leaves the page, past every step, asking nothing", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => kit.page.setDone(true));
    await settle(kit);
    model.codeMoves = 0;
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/templates");
    expect(question()).toBeNull();
    // The module only carried the reader's one press on.
    expect(model.codeMoves).toBeGreaterThan(0);
  });

  it("not marked finished, Back from Done shows the step before it", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/w/stores?step=review");
    expect(question()).toBeNull();
  });

  it("let go (the page unmounts, or the flow starts again): Back is a plain Back", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => kit.page.setDone(true));
    await settle(kit);
    await kit.act(async () => kit.page.setDone(false));
    await settle(kit);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    expect(where(), describeHistory()).toBe("/w/stores?step=review");
  });

  it("while a guard holds unsaved work, the guard's own rules decide Back", async () => {
    const kit = await walkToDone(setup);
    await kit.act(async () => kit.page.setDone(true));
    await kit.act(async () => kit.page.setDirty(true));
    await settle(kit);
    await kit.act(async () => user.back());
    await settle(kit, 120);
    // A state above where the work began: the step before, guarded
    // there, as without a finished flow; never off the page unasked.
    expect(where(), describeHistory()).toBe("/w/stores?step=review");
    expect(question()).toBeNull();
  });
});
