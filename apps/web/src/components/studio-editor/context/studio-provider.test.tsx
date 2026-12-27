// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import {
  ID,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  textWidget,
} from "../inspector/test-studio";
import { StudioEditor } from "../studio-editor";
import { useStudio, type StudioContextValue } from "./studio-context";
import { setIncoming, useIncoming } from "./use-pointer-store";

// The one context is memoised on what it holds (spec "One model context"):
// a render of the editor that changes nothing keeps the context as it
// was, so its readers do not render for it; a change of one member
// gives a new context.

// One router, as Next.js gives one.
const router = vi.hoisted(() => ({
  push: () => {},
  replace: () => {},
  refresh: () => {},
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

/** Every context value the stage's place saw, in order. */
const seen = vi.hoisted(() => ({ values: [] as unknown[] }));
vi.mock("../stage/stage", () => ({
  StageRegion: function Probe() {
    seen.values.push(useStudio());
    return null;
  },
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  seen.values.length = 0;
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const dashboard = testDashboard([{ id: ID(2), widgets: [textWidget(11)] }]);
const load = testLoad();

/** The members of two context values that are not the same object. */
function changed(a: unknown, b: unknown): string[] {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return Object.keys(y).filter((key) => !Object.is(x[key], y[key]));
}

/** The editor under a parent that can render it again, as it is. */
async function mountEditor() {
  let again: () => void = () => {};
  function Parent() {
    const [count, setCount] = useState(0);
    again = () => setCount(count + 1);
    return <StudioEditor dashboard={dashboard} load={load} />;
  }
  ({ unmount } = await mountI18n(<Parent />));
  await settle(50);
  return () =>
    act(async () => {
      again();
    });
}

const last = () => seen.values.at(-1) as StudioContextValue;

describe("the pointer store with the Studio", () => {
  it("a drag cut off with the Studio leaves no outline for the next one", async () => {
    await mountEditor();
    await act(async () => {
      setIncoming({
        placement: { x: 0, y: 0, w: 4, h: 2 },
        blocked: false,
        label: "Column 1",
      });
    });
    await unmount?.();
    unmount = null;
    // The next reader of the store finds no outline.
    let found: unknown = "unread";
    function Reader() {
      found = useIncoming((incoming) => incoming);
      return null;
    }
    ({ unmount } = await mountI18n(<Reader />));
    expect(found).toBeNull();
  });
});

describe("StudioProvider", () => {
  it("an unchanged re-render of the editor keeps the same context object", async () => {
    const rerender = await mountEditor();
    const before = last();
    const renders = seen.values.length;
    await rerender();
    await settle(50);
    // The reader rendered again only with its parent, never for a new
    // context: the value it sees is the same object.
    expect(changed(before, last())).toEqual([]);
    expect(last()).toBe(before);
    expect(seen.values.length).toBeGreaterThanOrEqual(renders);
  });

  it("a change of one member gives a new context", async () => {
    await mountEditor();
    const before = last();
    await act(async () => {
      before.setRailCollapsed(true);
    });
    await settle();
    expect(last()).not.toBe(before);
    expect(changed(before, last())).toEqual(["railCollapsed"]);
  });
});
