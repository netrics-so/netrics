// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useContentScroll } from "./use-content-scroll";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const router = vi.hoisted(() => ({ pathname: "/", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => router.pathname,
  useSearchParams: () => new URLSearchParams(router.search),
}));

type Navigation = EventTarget & { currentEntry: { key: string } };
const withNavigation = window as { navigation?: Navigation };

/** The Navigation API, as far as the hook uses it. */
function stubNavigation() {
  withNavigation.navigation = Object.assign(new EventTarget(), {
    currentEntry: { key: "" },
  });
}

function Probe() {
  const content = useRef<HTMLElement>(null);
  useContentScroll(content);
  return <main ref={content} data-testid="content" />;
}

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  delete withNavigation.navigation;
});

/** The content container, with a layout jsdom does not have. */
function content(): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    '[data-testid="content"]',
  )!;
  if (!Object.hasOwn(element, "scrollTop")) {
    let top = 0;
    Object.defineProperties(element, {
      scrollTop: { get: () => top, set: (value: number) => (top = value) },
      scrollHeight: { value: 5000 },
      clientHeight: { value: 500 },
    });
  }
  return element;
}

function scroll(top: number) {
  const element = content();
  element.scrollTop = top;
  element.dispatchEvent(new Event("scroll"));
}

/**
 * Shows `url` as the browser and the router do: the Navigation API's
 * navigate event while the old page is shown, the address (a new entry,
 * or the one gone back or forward to, with its popstate), then the
 * render.
 */
async function show(
  url: string,
  how: "first" | "push" | "traverse",
  key: string,
) {
  const [pathname, search = ""] = url.split("?");
  if (how !== "first")
    withNavigation.navigation?.dispatchEvent(new Event("navigate"));
  if (how === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
  if (withNavigation.navigation)
    withNavigation.navigation.currentEntry = { key };
  if (how === "traverse") window.dispatchEvent(new PopStateEvent("popstate"));
  router.pathname = pathname!;
  router.search = search;
  if (!root) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root!.render(<Probe key="probe" />));
}

describe("useContentScroll", () => {
  it.each([
    ["with the Navigation API", true],
    ["without it, per URL", false],
  ])(
    "gives a navigation that changes only the query its own entry (%s)",
    async (_, navigation) => {
      if (navigation) stubNavigation();
      await show("/w/sources?tab=all", "first", "a");
      scroll(200);

      await show("/w/sources?tab=failing", "push", "b");
      expect(content().scrollTop).toBe(0);
      scroll(50);

      await show("/w/sources?tab=all", "traverse", "a");
      expect(content().scrollTop).toBe(200);

      await show("/w/sources?tab=failing", "traverse", "b");
      expect(content().scrollTop).toBe(50);
    },
  );

  // A scroll event comes a frame after the scroll; a navigation can come
  // before it.
  it("keeps a position its scroll event has not reported yet", async () => {
    stubNavigation();
    await show("/w/sources", "first", "a");
    content().scrollTop = 300;
    await show("/w/sources?tab=failing", "push", "b");
    content().scrollTop = 40;

    await show("/w/sources", "traverse", "a");
    expect(content().scrollTop).toBe(300);
    await show("/w/sources?tab=failing", "traverse", "b");
    expect(content().scrollTop).toBe(40);
  });

  it("without the Navigation API, keeps it on Back and Forward", async () => {
    await show("/w/sources", "first", "a");
    scroll(300);
    await show("/w/sources?tab=failing", "push", "b");
    content().scrollTop = 40;

    await show("/w/sources", "traverse", "a");
    expect(content().scrollTop).toBe(300);
    await show("/w/sources?tab=failing", "traverse", "b");
    expect(content().scrollTop).toBe(40);
  });

  it("starts a new page at the top and brings it back on Back", async () => {
    stubNavigation();
    await show("/w/sources", "first", "a");
    scroll(300);

    await show("/w/data", "push", "b");
    expect(content().scrollTop).toBe(0);

    await show("/w/sources", "traverse", "a");
    expect(content().scrollTop).toBe(300);
  });
});
