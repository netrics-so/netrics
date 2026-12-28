// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { Notice } from "@/lib/notify/notice-queue";
import {
  NotifyProvider,
  useNoticeView,
  useNotify,
  type NoticeHandle,
  type NoticeView,
} from "@/lib/notify/notify-provider";

import { SignedOutVisit } from "./session-notices";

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

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("SignedOutVisit", () => {
  /** A notice of the session, then an entry or site frame for `session` mounts. */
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
