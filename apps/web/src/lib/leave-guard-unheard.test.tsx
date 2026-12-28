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
 * A step back the module takes while nobody hears popstate (#1220, M2):
 * releaseHistoryGuard and backPageState called with no history guard
 * mounted and no finished flow. Their Back is not queued as one of the
 * module's own: a queued step would wait for a listener and take the
 * next Back the reader presses, once a guard is mounted, for its own,
 * so that Back would leave unsaved work without a question.
 */

const Q = "Leave the editor?";

type Kit = Awaited<ReturnType<typeof loadKit>>;
async function loadKit() {
  vi.resetModules();
  const React = await import("react");
  const guard = await import("./leave-guard");
  const { mountI18n } = await import("@/lib/i18n/test-render");
  const { useState, createElement: h, Fragment, act } = React;
  const page = { type: (_: string) => {}, show: (_: boolean) => {} };
  function Editor() {
    const [text, setText] = useState("");
    page.type = setText;
    return h(
      Fragment,
      null,
      h("output", { "data-testid": "editor" }, text),
      guard.useLeaveGuard(text !== "", Q, { history: true }),
    );
  }
  function Host() {
    const [shown, setShown] = useState(true);
    page.show = setShown;
    return shown ? h(Editor) : null;
  }
  const { unmount } = await mountI18n(h(Host));
  return { act, guard, page, unmount };
}

let kit: Kit | null = null;
afterEach(async () => {
  await kit?.unmount();
  kit = null;
  document.body.innerHTML = "";
});

const url = () => window.location.pathname + window.location.search;
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const passes = (ms: number) =>
  kit!.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
async function settle() {
  let last = "";
  for (let i = 0; i < 80; i++) {
    await passes(15);
    const now = `${url()}|${question() ?? ""}|${model.index}|${window.history.length}`;
    if (now === last) break;
    last = now;
  }
}
async function does(action: () => void) {
  await kit!.act(async () => action());
  await settle();
}

/**
 * A dirty editor on `/ed` (its extra entry above), then the editor goes
 * (another view of the page, a close in place without a release): the
 * page stands on the extra entry with no guard mounted.
 */
async function onUnheardExtraEntry(setup: Setup, saved = false) {
  kit = await startHistory(setup, ["/before", "/ed"], loadKit);
  await settle();
  await does(() => kit!.page.type("e"));
  // On the guard's extra entry, above the floor.
  expect(
    typeof (window.history.state as Record<string, unknown> | null)?.[
      "netricsLeaveGuard"
    ],
    describeHistory(),
  ).toBe("string");
  // Saved: the extra entry stays, retired (a twin of its floor).
  if (saved) await does(() => kit!.page.type(""));
  await does(() => kit!.page.show(false));
}

describe.each(SETUPS)("a step back while nobody listens: $name", (setup) => {
  it("releaseHistoryGuard from a saved extra entry resolves, and the next guard's Back asks", async () => {
    await onUnheardExtraEntry(setup, true);
    let released = false;
    await does(() => {
      void kit!.guard.releaseHistoryGuard().then(() => (released = true));
    });
    expect(released, describeHistory()).toBe(true);
    expect(url()).toBe("/ed");

    await does(() => kit!.page.show(true));
    await does(() => kit!.page.type("again"));
    user.back();
    await settle();
    expect(question(), describeHistory()).toContain(Q);
    expect(url()).toBe("/ed");
  });

  it("backPageState steps back, and the next guard's Back asks", async () => {
    await onUnheardExtraEntry(setup);
    await does(() => kit!.guard.backPageState());
    expect(url(), describeHistory()).toBe("/before");
    // Back to the editor's page by the reader's Forward.
    user.forward();
    await settle();
    expect(url()).toBe("/ed");

    await does(() => kit!.page.show(true));
    await does(() => kit!.page.type("again"));
    user.back();
    await settle();
    expect(question(), describeHistory()).toContain(Q);
    expect(url()).toBe("/ed");
  });

  it("a guard that mounts before the step has landed: the step stays the module's own, the page stands on the floor", async () => {
    await onUnheardExtraEntry(setup, true);
    const floor = model.index - 1;
    await does(() => {
      void kit!.guard.releaseHistoryGuard();
      kit!.page.show(true);
    });
    expect(url(), describeHistory()).toBe("/ed");
    expect(model.index, describeHistory()).toBe(floor);
    await does(() => kit!.page.type("again"));
    user.back();
    await settle();
    expect(question(), describeHistory()).toContain(Q);
  });
});
