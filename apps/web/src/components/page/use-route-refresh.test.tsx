// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { act, Suspense, use, useState, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { subscribePageState } from "@/lib/leave-guard";

import { useFlyoutParam, type FlyoutParam } from "./use-flyout-param";
import {
  holdRouteRefresh,
  routeRefreshHeld,
  useRouteRefresh,
  type RouteRefresh,
} from "./use-route-refresh";

/*
 * The one way to refresh a route (#1378): at once while no URL-state
 * layer is open; owed while one is, and run once after it has closed;
 * a periodic refresh skipped meanwhile. And the guard: no raw
 * `router.refresh()` in the app but in the files named below.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ROUTER,
  usePathname: () =>
    useSyncExternalStore(
      subscribePageState,
      () => window.location.pathname,
      () => "/",
    ),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      ),
    ),
}));
const ROUTER = { push: () => {}, replace: () => {}, refresh: () => refresh() };

vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

/** Makes the next render of Slow wait for `promise` (a slow refresh). */
let slowWith: ((promise: Promise<void>) => void) | null = null;
function Slow() {
  const [promise, setPromise] = useState<Promise<void> | null>(null);
  slowWith = setPromise;
  if (promise) use(promise);
  return null;
}

let routeRefresh: RouteRefresh | null = null;
let flyout: FlyoutParam | null = null;
function Probe() {
  routeRefresh = useRouteRefresh();
  flyout = useFlyoutParam("member");
  return null;
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 100));
  refresh.mockClear();
  ({ unmount } = await mountI18n(
    <>
      <Probe />
      <Suspense fallback={null}>
        <Slow />
      </Suspense>
    </>,
  ));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  routeRefresh = null;
  flyout = null;
  expect(routeRefreshHeld()).toBe(false);
});

describe("useRouteRefresh", () => {
  it("refreshes at once while no URL-state layer is open", () => {
    routeRefresh!();
    routeRefresh!({ periodic: true });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("owes a refresh while a layer is open and runs it once after it closed; a periodic one is skipped", () => {
    const release = holdRouteRefresh();
    routeRefresh!();
    routeRefresh!();
    routeRefresh!({ periodic: true });
    expect(refresh).not.toHaveBeenCalled();
    release();
    expect(refresh).toHaveBeenCalledOnce();
    // Released twice: nothing more.
    release();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("with two layers, runs only after both closed, in either order", () => {
    const first = holdRouteRefresh();
    const second = holdRouteRefresh();
    routeRefresh!();
    second();
    expect(refresh).not.toHaveBeenCalled();
    first();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("a refresh still on its way when a flyout opens: one more runs after the flyout closed, on the list's entry (#1404)", async () => {
    window.history.replaceState(null, "", "/team");
    await settle();
    let finish: () => void = () => {};
    const slow = new Promise<void>((resolve) => (finish = resolve));
    // The router's refresh reads the server: its transition waits.
    refresh.mockImplementationOnce(() => slowWith!(slow));
    await act(async () => routeRefresh!());
    expect(refresh).toHaveBeenCalledOnce();

    await act(async () => flyout!.open("m1"));
    await settle();
    expect(routeRefreshHeld()).toBe(true);
    await act(async () => finish());
    await settle();
    expect(refresh).toHaveBeenCalledOnce();

    await act(async () => flyout!.close());
    for (let i = 0; i < 20 && window.location.search !== ""; i++)
      await settle();
    await settle();
    expect(window.location.search).toBe("");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("a refresh done before a flyout opens owes nothing", async () => {
    window.history.replaceState(null, "", "/team");
    await settle();
    await act(async () => routeRefresh!());
    await settle();
    await act(async () => flyout!.open("m1"));
    await settle();
    await act(async () => flyout!.close());
    for (let i = 0; i < 20 && window.location.search !== ""; i++)
      await settle();
    await settle();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("a flyout open by URL state holds it; closing by Back runs the owed refresh on the list's entry", async () => {
    window.history.replaceState(null, "", "/team");
    await settle();
    await act(async () => flyout!.open("m1"));
    await settle();
    expect(window.location.search).toBe("?member=m1");
    expect(routeRefreshHeld()).toBe(true);
    routeRefresh!();
    expect(refresh).not.toHaveBeenCalled();

    await act(async () => flyout!.close());
    for (let i = 0; i < 20 && window.location.search !== ""; i++)
      await settle();
    await settle();
    expect(window.location.search).toBe("");
    expect(routeRefreshHeld()).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
  });
});

/*
 * The guard: the files that may call `router.refresh()` themselves. None
 * of them can have a URL-state layer open (#1378): the entry pages, the
 * status page and sign-out, plus the hook itself. Every other caller goes
 * through useRouteRefresh.
 */
const ALLOWED = new Set([
  "components/page/use-route-refresh.ts",
  "app/(entry)/signup/signup-form.tsx",
  "app/(entry)/setup/setup-block.tsx",
  "app/(entry)/invite/[token]/invitation-actions.tsx",
  "app/(entry)/login/login-form.tsx",
  "app/(entry)/reset-password/reset-password-form.tsx",
  "app/(site)/status/check-again.tsx",
  "components/entry/account-block.tsx",
  "components/entry/use-address-confirmation.ts",
  "components/entry/confirm-landing.tsx",
  "lib/use-sign-out.ts",
]);

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

/** A `.refresh()` call outside comments. */
function callsRefresh(source: string): boolean {
  return source
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .some((line) => /\.refresh\(\s*\)/.test(line));
}

describe("raw router.refresh()", () => {
  it("is called only by the allowed files", () => {
    const callers = sources(SRC)
      .filter((file) => callsRefresh(readFileSync(file, "utf8")))
      .map((file) => relative(SRC, file))
      .sort();
    expect(callers).toEqual([...ALLOWED].sort());
  });
});
