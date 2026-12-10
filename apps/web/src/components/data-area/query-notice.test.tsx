// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { QueryNotice, type QueryNoticeEntry } from "./query-notice";

const replace = vi.fn();
const push = vi.fn();
const notify = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh: () => {} }),
  usePathname: () => "/workspaces/w1/sources",
  useSearchParams: () => new URLSearchParams(search),
}));

/** The URL's in-place writes (no navigation). */
let writes: ReturnType<typeof vi.spyOn>;
const url = () => window.location.pathname + window.location.search;
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => notify,
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  replace.mockClear();
  push.mockClear();
  notify.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  search = "";
});

const SUCCESS: QueryNoticeEntry = {
  param: "oauth",
  value: "reauthorized",
  kind: "success",
  title: "Railway reconnected",
};

async function mount(notices: QueryNoticeEntry[], query: string) {
  search = query;
  window.history.replaceState(null, "", `/workspaces/w1/sources?${query}`);
  writes?.mockRestore();
  writes = vi.spyOn(window.history, "replaceState");
  ({ unmount } = await mountI18n(
    <StrictMode>
      <QueryNotice notices={notices} />
    </StrictMode>,
  ));
}

describe("QueryNotice", () => {
  it("notifies once for a present parameter and strips only it", async () => {
    await mount([SUCCESS], "filter=setup&oauth=reauthorized&q=rail");
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      kind: "success",
      title: "Railway reconnected",
    });
    // In place: no navigation, so the page does not load again.
    expect(writes).toHaveBeenCalledOnce();
    expect(url()).toBe("/workspaces/w1/sources?filter=setup&q=rail");
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("passes the detail and the kind", async () => {
    await mount(
      [
        {
          param: "disconnected",
          kind: "error",
          title: "Disconnected",
          detail: "Remove access at the provider.",
        },
      ],
      "disconnected=failed",
    );
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      kind: "error",
      title: "Disconnected",
      detail: "Remove access at the provider.",
    });
    expect(url()).toBe("/workspaces/w1/sources");
  });

  it("removes the parameters that belong to it, never the others", async () => {
    await mount(
      [
        {
          param: "disconnected",
          companions: ["provider"],
          kind: "success",
          title: "Disconnected",
        },
      ],
      "disconnected=revoked&provider=google&filter=attention",
    );
    expect(writes).toHaveBeenCalledOnce();
    expect(url()).toBe("/workspaces/w1/sources?filter=attention");
  });

  it("does nothing without its parameter, or with another value", async () => {
    await mount([SUCCESS], "filter=setup");
    await unmount?.();
    await mount([SUCCESS], "oauth=denied");
    expect(notify).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
  });

  it("strips several in one navigation", async () => {
    await mount(
      [
        SUCCESS,
        { param: "keyRemoved", kind: "success", title: "Connection deleted" },
      ],
      "oauth=reauthorized&keyRemoved=apple-ads",
    );
    expect(notify).toHaveBeenCalledTimes(2);
    expect(writes).toHaveBeenCalledOnce();
    expect(url()).toBe("/workspaces/w1/sources");
  });
});
