// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { studioEn } from "@/messages/studio/en";

import StudioStatesPage from "./page";

/*
 * `/gallery/studio-states` renders the Studio's real error state outside
 * any workspace: the route has no workspace or dashboard in its address,
 * so the state's way back must not be built from the route's params
 * (which would give `/workspaces/undefined/dashboards/undefined`).
 */

vi.mock("next/navigation", () => ({
  // The gallery's route has no params.
  useParams: () => ({}),
  usePathname: () => "/gallery/studio-states",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("/gallery/studio-states", () => {
  it("the error state's links have no undefined", async () => {
    const page = await StudioStatesPage({
      searchParams: Promise.resolve({ state: "error" }),
    });
    ({ unmount } = await mountI18n(page));
    const links = [...document.querySelectorAll("a")];
    expect(links.map((link) => link.textContent)).toEqual([
      studioEn.studio.states.backToDashboard,
    ]);
    for (const link of links) {
      const href = link.getAttribute("href") ?? "";
      expect(href).not.toContain("undefined");
      // A real address: `/`, the person's workspace (or sign in).
      expect(href).toBe("/");
    }
  });
});
