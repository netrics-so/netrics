// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { studioDe } from "@/messages/studio/de";
import { studioEn } from "@/messages/studio/en";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import StudioError from "./error";
import { loadStudioLists } from "./load";
import { STUDIO_UNREAD_DIGEST } from "./unread";

/*
 * The Studio's error boundary (spec "States", #1396): "The Studio could
 * not be opened" as the page's heading, "Try again" (Next's retry) and
 * the way back to the dashboard, or to Dashboards when the dashboard
 * itself could not be read. Before stage 5 the Studio shared TV mode's
 * `[dashboardId]/error.tsx`: the old red line with Retry and a link to
 * "/" (its Studio case, moved here and rewritten).
 */

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  useParams: () => ({ workspaceId: "w1", dashboardId: "d1" }),
  usePathname: () => "/workspaces/w1/dashboards/d1/studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

// The page's lists, as `load.ts` reads them: every read answers but the
// themes, which fail.
vi.mock("@/lib/api", () => {
  const answer = (value: unknown) => vi.fn(async () => value);
  return {
    listWorkspaceMetrics: answer({ metrics: [] }),
    listConnections: answer({ connections: [] }),
    getWorkspace: answer({ workspace: null }),
    listThemes: vi.fn(async () => {
      throw new Error("themes down");
    }),
    listImages: answer({ images: [] }),
    listProjects: answer({ projects: [] }),
    listDevices: answer({ devices: [] }),
    getCurrencyConversion: answer({ enabled: false, currencies: [] }),
    listGoals: answer({ goals: [] }),
    listTemplateInstalls: answer({ installs: [] }),
    listConnectors: answer({ connectors: [] }),
    listWorkspaces: vi.fn(),
    getDashboard: vi.fn(),
  };
});
vi.mock("@/lib/session", () => ({ requireSession: vi.fn() }));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const title = () =>
  document.querySelector<HTMLElement>('[data-slot="page-state-title"]');
const buttons = () => [...document.querySelectorAll("button")];
const links = () => [...document.querySelectorAll("a")];

function failure(digest?: string): Error & { digest?: string } {
  return Object.assign(new Error("failed"), digest ? { digest } : {});
}

describe("studio/error", () => {
  it("the error state offers Try again and the way back, and focuses the title after a failed retry", async () => {
    const t = studioEn.studio.states;
    const retries = vi.fn();
    // A retry that fails swaps a new error state in (Next remounts the
    // boundary's fallback): the button that had the focus is gone.
    let fail: () => void = () => {};
    function Segment() {
      const [attempt, setAttempt] = useState(0);
      fail = () => setAttempt((n) => n + 1);
      return (
        <StudioError
          key={attempt}
          error={failure("4711")}
          reset={() => {}}
          retry={() => {
            retries();
            fail();
          }}
        />
      );
    }
    ({ unmount } = await mountI18n(<Segment />));
    expect(title()?.tagName).toBe("H1");
    expect(title()?.textContent).toBe(t.errorTitle);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      t.errorTitle,
    );
    expect(buttons().map((button) => button.textContent)).toEqual([
      workspaceEn.workspace.routeStates.retry,
    ]);
    expect(links().map((link) => link.textContent)).toEqual([
      t.backToDashboard,
    ]);
    expect(links()[0]?.getAttribute("href")).toBe(
      "/workspaces/w1/dashboards/d1",
    );
    // The first showing leaves the focus where it was.
    expect(document.activeElement).toBe(document.body);

    const retry = buttons()[0]!;
    retry.focus();
    await act(async () => {
      retry.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(retries).toHaveBeenCalledOnce();
    expect(retry.isConnected).toBe(false);
    expect(document.activeElement).toBe(title());
  });

  it("leads back to Dashboards when the dashboard itself could not be read", async () => {
    ({ unmount } = await mountI18n(
      <StudioError
        error={failure(`${STUDIO_UNREAD_DIGEST}-abc123`)}
        reset={() => {}}
        retry={() => {}}
      />,
      "de",
    ));
    const t = studioDe.studio.states;
    expect(title()?.textContent).toBe(t.errorTitle);
    expect(buttons().map((button) => button.textContent)).toEqual([
      workspaceDe.workspace.routeStates.retry,
    ]);
    expect(links().map((link) => link.textContent)).toEqual([
      t.backToDashboards,
    ]);
    expect(links()[0]?.getAttribute("href")).toBe("/workspaces/w1/dashboards");
  });

  it("a failed list read offers Back to the dashboard", async () => {
    // What the page's read throws when an essential list fails (#1463):
    // its own reference, which is not the mark of an unread dashboard.
    const thrown = (await loadStudioLists(new Headers(), "w1", false).catch(
      (error: unknown) => error,
    )) as Error & { digest?: string };
    ({ unmount } = await mountI18n(
      <StudioError error={thrown} reset={() => {}} retry={() => {}} />,
    ));
    const t = studioEn.studio.states;
    expect(links().map((link) => link.textContent)).toEqual([
      t.backToDashboard,
    ]);
    expect(links()[0]?.getAttribute("href")).toBe(
      "/workspaces/w1/dashboards/d1",
    );
    expect(
      document.querySelector('[data-slot="page-state-detail-value"]')
        ?.textContent,
    ).toMatch(/^studio-list-themes-[0-9a-z]{10}$/);
  });

  it("shows the error's reference, so support can find it", async () => {
    ({ unmount } = await mountI18n(
      <StudioError error={failure("4711")} reset={() => {}} retry={() => {}} />,
    ));
    expect(
      document.querySelector('[data-slot="page-state-detail-value"]')
        ?.textContent,
    ).toBe("4711");
  });
});
