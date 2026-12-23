// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { NameWorkspace } from "./name-workspace";

/*
 * "Name your workspace" posts, as every entry form does: a submit before
 * hydration sends the name in the body, not in the URL, the history and
 * the access logs.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/notify/notify-provider", () => ({ useNotify: () => vi.fn() }));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("NameWorkspace", () => {
  it("its form posts", async () => {
    ({ unmount } = await mountI18n(
      <NameWorkspace again={false} back={null} oauthFailed={false} />,
    ));
    const form = document.querySelector<HTMLFormElement>(
      '[data-testid="name-workspace-form"]',
    )!;
    expect(form.getAttribute("method")).toBe("post");
  });
});
