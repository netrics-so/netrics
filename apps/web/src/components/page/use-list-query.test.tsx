// @vitest-environment jsdom
import { act, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  releaseHistoryGuard,
  subscribePageState,
  useLeaveGuard,
} from "@/lib/leave-guard";

import {
  SEARCH_WRITE_MS,
  useListQuery,
  type ListQuery,
} from "./use-list-query";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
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

type Query = { search: string; filter: string; page: number };
const parse = (params: URLSearchParams): Query => ({
  search: params.get("q") ?? "",
  filter: params.get("filter") ?? "all",
  page: Number(params.get("page") ?? "1"),
});
const toParams = (query: Query) => ({
  q: query.search || null,
  filter: query.filter === "all" ? null : query.filter,
  page: query.page > 1 ? String(query.page) : null,
});

let list: ListQuery<Query> | null = null;
function Probe() {
  list = useListQuery(parse, toParams);
  return <button type="button">Row</button>;
}

const search = () => window.location.search;
const wait = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 50));
  window.history.replaceState(null, "", "/workspaces/w1/custom-apis");
  ({ unmount } = await mountI18n(<Probe />));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  list = null;
});

describe("useListQuery", () => {
  it("a filter and a page replace the entry: Back leaves the list (#1239)", async () => {
    const length = window.history.length;
    await act(async () => list!.change({ ...list!.query, filter: "archived" }));
    expect(search()).toBe("?filter=archived");
    expect(window.history.length).toBe(length);
    await act(async () => list!.change({ ...list!.query, page: 2 }));
    expect(search()).toBe("?filter=archived&page=2");
    await act(async () => list!.change({ ...list!.query, page: 3 }));
    expect(search()).toBe("?filter=archived&page=3");
    expect(window.history.length).toBe(length);
    expect(list!.query.page).toBe(3);
    // One rule for every list: no page asks for an entry of its own.
    // @ts-expect-error `change` takes no history mode (#1239)
    await act(async () => list!.change({ ...list!.query, page: 4 }, "push"));
    expect(search()).toBe("?filter=archived&page=4");
    expect(window.history.length).toBe(length);
  });

  it("typing is shown at once and written once it pauses", async () => {
    await act(async () => list!.type({ ...list!.query, search: "rev" }));
    expect(list!.query.search).toBe("rev");
    expect(search()).toBe("");
    await wait(SEARCH_WRITE_MS + 50);
    expect(search()).toBe("?q=rev");
  });

  it("a search still waiting is written before a click (a row opened at once)", async () => {
    await act(async () => list!.type({ ...list!.query, search: "rev" }));
    expect(search()).toBe("");
    let seen = "";
    const row = document.querySelector("button")!;
    row.addEventListener("click", () => (seen = search()));
    await act(async () => row.click());
    expect(seen).toBe("?q=rev");
  });

  it("a search still waiting is written when the focus moves or the page goes away", async () => {
    await act(async () => list!.type({ ...list!.query, search: "a" }));
    await act(async () => {
      document.body.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true }),
      );
    });
    expect(search()).toBe("?q=a");
    await act(async () => list!.type({ ...list!.query, search: "ab" }));
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(search()).toBe("?q=ab");
  });

  it("adopts a change it did not write (Back, a link)", async () => {
    await act(async () => {
      window.history.pushState(null, "", "/workspaces/w1/custom-apis?q=other");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await wait(20);
    expect(list!.query.search).toBe("other");
  });

  describe("with a dirty editor on the same page", () => {
    function Guarded() {
      return <>{useLeaveGuard(true, undefined, { history: true })}</>;
    }
    const mark = () =>
      (window.history.state as Record<string, unknown> | null)?.[
        "netricsLeaveGuard"
      ];
    let unmountGuard: (() => Promise<void>) | null = null;
    beforeEach(async () => {
      ({ unmount: unmountGuard } = await mountI18n(<Guarded />));
      await wait(30);
    });
    afterEach(async () => {
      await unmountGuard?.();
      unmountGuard = null;
      await releaseHistoryGuard();
    });

    it("paging keeps the leave guard's marks: Back still asks (#1239)", async () => {
      const armed = mark();
      expect(typeof armed).toBe("string");
      const length = window.history.length;
      await act(async () => list!.change({ ...list!.query, page: 2 }));
      expect(search()).toBe("?page=2");
      expect(mark()).toBe(armed);
      expect(window.history.length).toBe(length);
    });
  });
});
