// @vitest-environment jsdom
import { act, Suspense, use, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n, settled } from "@/lib/i18n/test-render";

import { OverviewFailure, OverviewNotLoaded } from "./overview-failure";

/*
 * Try again stays busy until the route's refresh has arrived: the
 * refresh runs in useRouteRefresh's own transition, inside the button's.
 * The router's refresh here makes the page wait for a read (a Suspense
 * boundary already shown, so the transition holds the old view).
 */

let slowWith: ((promise: Promise<void>) => void) | null = null;
function Page() {
  const [promise, setPromise] = useState<Promise<void> | null>(null);
  slowWith = setPromise;
  if (promise) use(promise);
  return null;
}
let finish: () => void = () => {};
const refresh = vi.fn(() => {
  slowWith!(new Promise<void>((resolve) => (finish = resolve)));
});
vi.mock("next/navigation", () => {
  const router = { push() {}, replace() {}, refresh: () => refresh() };
  return {
    useRouter: () => router,
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  };
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  refresh.mockClear();
  document.body.innerHTML = "";
});

const retry = () =>
  [...document.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Try again"),
  )!;

describe.each([
  [
    "OverviewFailure",
    <OverviewFailure key="f" title="Screens could not load" />,
  ],
  [
    "OverviewNotLoaded",
    <OverviewNotLoaded key="n" text="Could not load" retry />,
  ],
] as const)("%s's Try again", (_, view) => {
  it("stays busy until the refresh has arrived, then is ready again", async () => {
    ({ unmount } = await mountI18n(
      <>
        {view}
        <Suspense fallback={null}>
          <Page />
        </Suspense>
      </>,
    ));
    expect(retry().getAttribute("aria-busy")).toBeNull();
    await act(async () => retry().click());
    expect(await settled()).toBe(true);
    expect(refresh).toHaveBeenCalledOnce();
    expect(retry().getAttribute("aria-busy")).toBe("true");
    await act(async () => finish());
    expect(await settled()).toBe(true);
    expect(retry().getAttribute("aria-busy")).toBeNull();
  });
});
