// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { ReconnectFailureDetail } from "./reconnect-failure";

let search = "oauth=denied&tab=settings";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/workspaces/w/connections/c",
  useSearchParams: () => new URLSearchParams(search),
}));

const FAILURE = {
  param: "oauth",
  title: "Not connected to Google",
  detail: "You cancelled at Google, so nothing was changed.",
  dismissLabel: "Dismiss",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  search = "oauth=denied&tab=settings";
  window.history.replaceState(null, "", "/");
  document.body.innerHTML = "";
});

describe("ReconnectFailureDetail", () => {
  it("shows why the last attempt failed while the URL carries it, until dismissed", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w/connections/c?oauth=denied&tab=settings",
    );
    ({ unmount } = await mountI18n(
      <>
        <h1>Search performance</h1>
        <ReconnectFailureDetail failure={FAILURE} />
      </>,
    ));
    expect(document.body.textContent).toContain("Not connected to Google");
    expect(document.body.textContent).toContain(
      "You cancelled at Google, so nothing was changed.",
    );
    const dismiss = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]',
    )!;
    await act(async () => dismiss.click());
    expect(document.body.textContent).not.toContain("Not connected to Google");
    // The parameter leaves the URL in place; the others stay.
    expect(window.location.search).toBe("?tab=settings");
    // The focus is not dropped on the page's body.
    expect(document.activeElement?.tagName).toBe("H1");
  });

  it("is nothing once the parameter is gone (a reload after dismissing)", async () => {
    search = "tab=settings";
    ({ unmount } = await mountI18n(
      <ReconnectFailureDetail failure={FAILURE} />,
    ));
    expect(document.body.textContent).toBe("");
  });
});
