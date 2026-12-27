// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  NotifyProvider,
  useNoticeView,
  type NoticeView,
} from "@/lib/notify/notify-provider";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { GetStarted } from "./get-started";

/*
 * "Explore with demo data" when the demo cannot be added: the notice
 * says whether trying again can help, by the kind of answer the server
 * gave (a temporary failure, no answer at all, or a refusal and what to
 * do instead).
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/workspaces/w1",
}));

const addDemoContent = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  addDemoContent: (...args: unknown[]) => addDemoContent(...args),
}));

const { ApiError } = await import("@/lib/api");

let notices: NoticeView;
function NoticeProbe() {
  notices = useNoticeView();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  addDemoContent.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const STEPS = [
  {
    id: "source",
    done: false,
    next: true,
    href: "/workspaces/w1/sources/new",
    disabledReason: null,
    chip: null,
  },
] as const;

/** Presses "Explore with demo data" and returns the notice it leaves. */
async function explore(locale: "en" | "de" = "en") {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <GetStarted
        workspaceId="w1"
        steps={[...STEPS]}
        projectName={null}
        exploreDemo
        hideable={false}
        focusAfterHide="first"
      />
      <NoticeProbe />
    </NotifyProvider>,
    locale,
  ));
  const button = document.querySelector<HTMLElement>(
    '[data-testid="get-started-explore"]',
  )!;
  await act(async () => button.click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return notices.current?.notice;
}

const en = workspaceEn.workspace.home.getStarted.demoFailed;
const de = workspaceDe.workspace.home.getStarted.demoFailed;

describe("GetStarted's demo failure", () => {
  it.each([
    {
      name: "the server could not add it (no dashboard)",
      answer: () => Promise.resolve({ demoDashboardId: null }),
      kind: "temporary",
    },
    {
      name: "a server error",
      answer: () => Promise.reject(new ApiError(503, "request_failed")),
      kind: "temporary",
    },
    {
      name: "too many requests",
      answer: () => Promise.reject(new ApiError(429, "rate_limited")),
      kind: "temporary",
    },
    {
      name: "no answer (the request failed)",
      answer: () => Promise.reject(new TypeError("Failed to fetch")),
      kind: "unreachable",
    },
    {
      name: "a role that may not add it",
      answer: () => Promise.reject(new ApiError(403, "forbidden")),
      kind: "forbidden",
    },
    {
      name: "a workspace that is gone",
      answer: () => Promise.reject(new ApiError(404, "workspace_not_found")),
      kind: "gone",
    },
    {
      name: "a session that ended",
      answer: () => Promise.reject(new ApiError(401, "unauthorized")),
      kind: "signedOut",
    },
    {
      name: "another refusal",
      answer: () => Promise.reject(new ApiError(409, "conflict")),
      kind: "refused",
    },
  ] as const)("$name: the $kind sentence", async ({ answer, kind }) => {
    addDemoContent.mockImplementation(answer);
    const notice = await explore();
    expect(notice).toEqual({ kind: "error", title: en[kind] });
    expect(push).not.toHaveBeenCalled();
  });

  it("only a temporary failure or no answer asks to try again", () => {
    for (const kind of ["temporary", "unreachable"] as const) {
      expect(en[kind]).toMatch(/try again/i);
      expect(de[kind]).toMatch(/noch einmal/);
    }
    for (const kind of ["forbidden", "gone", "signedOut", "refused"] as const) {
      expect(en[kind]).not.toMatch(/try again/i);
      expect(de[kind]).not.toMatch(/noch einmal/);
    }
  });

  it("in German, the German sentence", async () => {
    addDemoContent.mockImplementation(() =>
      Promise.reject(new ApiError(403, "forbidden")),
    );
    expect(await explore("de")).toEqual({ kind: "error", title: de.forbidden });
  });
});
