// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { releaseHistoryGuard, useLeaveGuard } from "@/lib/leave-guard";

import { PageLink } from "./page-link";

/*
 * Next's router writes the entry as it does in the app: `router.replace`
 * replaces the current entry with its own state (`__NA`), `router.push`
 * pushes one. The leave guard's wrapper of history sees those writes.
 */
const push = vi.fn((href: string) =>
  window.history.pushState({ __NA: true }, "", href),
);
const replace = vi.fn((href: string) =>
  window.history.replaceState({ __NA: true }, "", href),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

// A plain anchor: the test is about PageLink's own click, not Next's.
vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch: _prefetch,
    scroll: _scroll,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean; scroll?: boolean }) => (
    <a href={href} {...props} />
  ),
}));

const here = () => window.location.pathname + window.location.search;
const mark = () =>
  (window.history.state as Record<string, unknown> | null)?.[
    "netricsLeaveGuard"
  ];
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

const answer = async (text: string) => {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await act(async () => button.click());
};

function Guarded() {
  return <>{useLeaveGuard(true, undefined, { history: true })}</>;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 100));
  push.mockClear();
  replace.mockClear();
  window.history.replaceState(null, "", "/workspaces/w1/sync?range=7d");
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  await releaseHistoryGuard();
});

const link = () => document.querySelector("a")!;
const click = (init: MouseEventInit = {}) =>
  act(async () => {
    link().dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
        ...init,
      }),
    );
  });

describe("PageLink", () => {
  it("a server-paged table's page replaces the entry, the URL's other parameters kept", async () => {
    ({ unmount } = await mountI18n(
      <PageLink href="/workspaces/w1/sync?range=7d&page=2">2</PageLink>,
    ));
    const length = window.history.length;
    await click();
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "/workspaces/w1/sync?range=7d&page=2",
      { scroll: false },
    );
    expect(push).not.toHaveBeenCalled();
    expect(here()).toBe("/workspaces/w1/sync?range=7d&page=2");
    expect(window.history.length).toBe(length);
  });

  it("a list whole on the client shows the page through onFollow, without the router", async () => {
    const onFollow = vi.fn();
    ({ unmount } = await mountI18n(
      <PageLink href="/workspaces/w1/sources?page=2" onFollow={onFollow}>
        2
      </PageLink>,
    ));
    await click();
    expect(onFollow).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves Cmd/Ctrl, Shift, Alt and middle clicks to the browser", async () => {
    const onFollow = vi.fn();
    ({ unmount } = await mountI18n(
      <PageLink href="/workspaces/w1/sync?page=2" onFollow={onFollow}>
        2
      </PageLink>,
    ));
    for (const init of [
      { metaKey: true },
      { ctrlKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ]) {
      let prevented: boolean | null = null;
      link().addEventListener(
        "click",
        (event) => {
          prevented = event.defaultPrevented;
          event.preventDefault(); // jsdom: no navigation either way
        },
        { once: true },
      );
      await click(init);
      expect(prevented).toBe(false);
    }
    expect(onFollow).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("a page link while an editor on the page is dirty asks first; Stay keeps the page and the guard's marks; Leave pages by replace", async () => {
    ({ unmount } = await mountI18n(
      <>
        <Guarded />
        <PageLink href="/workspaces/w1/sync?range=7d&page=2">2</PageLink>
      </>,
    ));
    await settle();
    const armed = mark();
    expect(typeof armed).toBe("string");
    const length = window.history.length;
    await click();
    await settle();
    expect(document.querySelector('[data-slot="modal"]')).not.toBeNull();
    await answer("Stay");
    await settle();
    expect(here()).toBe("/workspaces/w1/sync?range=7d");
    expect(mark()).toBe(armed);
    expect(window.history.length).toBe(length);
    expect(replace).not.toHaveBeenCalled();

    await click();
    await settle();
    await answer("Leave");
    await settle();
    await settle();
    expect(here()).toBe("/workspaces/w1/sync?range=7d&page=2");
    expect(replace).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });
});
