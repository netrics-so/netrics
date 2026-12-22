// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Notice } from "@/lib/notify/notice-queue";
import {
  NotifyProvider,
  useNoticeView,
  useNotify,
  type NoticeHandle,
  type NoticeView,
} from "@/lib/notify/notify-provider";

import {
  isSignedOutPath,
  SessionNotices,
  SignedOutVisit,
} from "./session-notices";

const route = vi.hoisted(() => ({ pathname: "/workspaces/w1" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let notify: (notice: Notice) => NoticeHandle;
let view: NoticeView;
function Probe() {
  notify = useNotify();
  view = useNoticeView();
  return null;
}

let root: Root | null = null;
const ui = () => (
  <NotifyProvider>
    <SessionNotices />
    <Probe />
  </NotifyProvider>
);
async function go(pathname: string) {
  route.pathname = pathname;
  await act(async () => root!.render(ui()));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("SessionNotices", () => {
  it("arriving on a signed-out page from the app ends the session's notices", async () => {
    root = createRoot(document.createElement("div"));
    await go("/workspaces/w1");
    let handle!: NoticeHandle;
    await act(async () => {
      handle = notify({ kind: "progress", title: "Syncing Marketing" });
    });
    // A session that expired: the server sends the next page to sign in.
    await go("/login");
    expect(view.current).toBeNull();
    await act(async () => handle.update({ kind: "success", title: "Synced" }));
    expect(view.current).toBeNull();
    // Between signed-out pages, their own notices stay.
    await act(async () => void notify({ kind: "success", title: "Link sent" }));
    await go("/forgot-password");
    expect(view.current?.notice.title).toBe("Link sent");
  });

  it("a page loaded on a signed-out path starts with nothing to end", async () => {
    root = createRoot(document.createElement("div"));
    await go("/login");
    await act(async () => void notify({ kind: "success", title: "Hello" }));
    await go("/login");
    expect(view.current?.notice.title).toBe("Hello");
  });

  it("knows the signed-out entry pages", () => {
    for (const path of [
      "/login",
      "/signup",
      "/setup",
      "/forgot-password",
      "/reset-password",
    ])
      expect(isSignedOutPath(path)).toBe(true);
    // `/confirm-email` is opened signed in as well (the step's own
    // browser): arriving there keeps the session's notices.
    for (const path of [
      "/",
      "/workspaces/w1",
      "/settings/account",
      "/loginx",
      "/confirm-email",
    ])
      expect(isSignedOutPath(path)).toBe(false);
  });
});

describe("SignedOutVisit", () => {
  /** A notice of the session, then a site frame for `session` mounts. */
  async function visit(session: "signed-in" | "signed-out" | "unknown") {
    root = createRoot(document.createElement("div"));
    await act(async () =>
      root!.render(
        <NotifyProvider>
          <Probe />
        </NotifyProvider>,
      ),
    );
    await act(async () => void notify({ kind: "info", title: "Synced" }));
    await act(async () =>
      root!.render(
        <NotifyProvider>
          <Probe />
          <SignedOutVisit session={session} />
        </NotifyProvider>,
      ),
    );
    return view.current?.notice.title ?? null;
  }

  it("a visitor known to be signed out: the session's notices end", async () => {
    expect(await visit("signed-out")).toBeNull();
  });

  it("a signed-in person: their notices stay", async () => {
    expect(await visit("signed-in")).toBe("Synced");
  });

  it("unknown (the API could not be asked): the notices stay", async () => {
    expect(await visit("unknown")).toBe("Synced");
  });
});
