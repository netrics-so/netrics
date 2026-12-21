import { expect, it, vi } from "vitest";

import {
  describeHistory,
  model,
  startHistory,
  user,
  type Setup,
} from "./leave-guard-test-history";

/*
 * The finished flow (finishPageStates) with the wizard as the tab's first
 * entry (a bookmark, a link from mail): one case for one setup, in a file
 * of its own (leave-guard-finished-first-<n>.test.tsx), since a jsdom
 * history cannot be emptied: only a file's first case has nothing below.
 *
 * Rule 5: the walk from Done stops on the first entry and never steps
 * back from it. Rule 4: nothing of the flow is left queued; Install
 * another and new work: Back between steps is the guard's as ever (one
 * step, nothing asked, the guard armed again there).
 */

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

const where = () => window.location.pathname + window.location.search;
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const onLiveExtra = () =>
  typeof (window.history.state as Record<string, unknown> | null)?.[
    "netricsLeaveGuard"
  ] === "string";

export function firstEntryCase(setup: Setup): void {
  it(`the wizard as the tab's first entry (${setup.name}): Back from Done stops there; Install another's work is guarded as ever`, async () => {
    const kit = await startHistory(setup, ["/w/stores"], loadKit);
    const settle = (ms = 40) =>
      kit.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
      });
    const { unmount } = await kit.mountI18n(kit.h(kit.Wizard));
    try {
      await settle();
      await kit.act(async () => kit.page.setDirty(true));
      await settle();
      for (const step of ["scope", "review"]) {
        await kit.act(async () =>
          kit.guard.pushPageState(`/w/stores?step=${step}`),
        );
        await settle();
      }
      await kit.act(async () => kit.page.setDirty(false));
      await kit.act(async () => kit.guard.pushPageState("/w/stores?step=done"));
      await settle();
      await kit.act(async () => kit.page.setDone(true));
      await settle();

      // Rule 5: one Back walks to the first entry and stops there.
      await kit.act(async () => user.back());
      await settle(120);
      expect(where(), describeHistory()).toBe("/w/stores");
      if (setup.navigation) expect(model.index).toBe(0);
      expect(question()).toBeNull();
      // Rule 2 for a step still waiting (without the Navigation API its
      // Back from the first entry went nowhere): a Forward at once is a
      // Forward, never undone.
      model.codeMoves = 0;
      await kit.act(async () => user.forward());
      await settle(700);
      expect(where(), describeHistory()).toBe("/w/stores?step=scope");
      expect(model.codeMoves).toBe(0);
      // And Back from there walks to the first entry again.
      await kit.act(async () => user.back());
      await settle(700);
      expect(where(), describeHistory()).toBe("/w/stores");

      // Rule 4: Install another lets the flow go; new work on Sources.
      await kit.act(async () => kit.page.setDone(false));
      await kit.act(async () =>
        kit.guard.pushPageState("/w/stores?step=sources"),
      );
      await settle();
      await kit.act(async () => kit.page.setDirty(true));
      await settle();
      await kit.act(async () =>
        kit.guard.pushPageState("/w/stores?step=scope"),
      );
      await settle();
      expect(onLiveExtra(), describeHistory()).toBe(true);
      await kit.act(async () => user.back());
      await settle(120);
      expect(where(), describeHistory()).toBe("/w/stores?step=sources");
      expect(question()).toBeNull();
      expect(onLiveExtra(), describeHistory()).toBe(true);
    } finally {
      await unmount();
    }
  });
}
