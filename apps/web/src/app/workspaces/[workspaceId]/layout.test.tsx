// @vitest-environment jsdom
import { act, isValidElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { NotifyProvider } from "@/lib/notify/notify-provider";

/*
 * The workspace layout's reads (#1458): the projects list is the
 * switcher's, so a failed read leaves the page standing; the switcher
 * says the list could not be loaded and offers to read it again.
 */

const W = "11111111-1111-4111-8111-111111111111";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => `/workspaces/${W}`,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
}));
/** The address the proxy names for the request (lib/request-path). */
const request = vi.hoisted(() => ({ path: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "x-netrics-path": request.path }),
}));
vi.mock("@/lib/current-user", () => ({ getCurrentMe: async () => null }));
const member = vi.hoisted(() => ({ requireMembership: vi.fn() }));
vi.mock("@/lib/membership", () => ({
  requireMembership: member.requireMembership,
}));
const MEMBER = {
  forwarded: new Headers(),
  user: { id: "u", email: "a@example.com", name: "Ada" },
  workspaces: [{ id: W, name: "Acme", role: "owner", activeProjectId: null }],
  membership: { id: W, name: "Acme", role: "owner", activeProjectId: null },
};

const reads = vi.hoisted(() => ({
  listProjects: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => {
  const api = await original<typeof import("@/lib/api")>();
  return {
    ...api,
    listConnections: async () => ({ connections: [] }),
    listProjects: reads.listProjects,
  };
});

const { ApiError } = await import("@/lib/api");
const { ApiUnreachableError } = await import("@/lib/session");
const { SiteFrame } = await import("@/components/site/site-frame");
const { default: WorkspaceLayout } = await import("./layout");

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  refresh.mockReset();
  reads.listProjects.mockReset();
  member.requireMembership.mockReset();
  member.requireMembership.mockResolvedValue(MEMBER);
  request.path = `/workspaces/${W}`;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const params = () => Promise.resolve({ workspaceId: W });

describe("the workspace layout", () => {
  it("a session that cannot be checked says netrics cannot be reached, in the site frame, with Try again on the same address (#1500)", async () => {
    request.path = `/workspaces/${W}/data?tab=fields`;
    member.requireMembership.mockRejectedValue(new ApiUnreachableError());
    const page = (await WorkspaceLayout({
      params: params(),
      children: <p>Workspace content</p>,
    })) as ReactElement<{ me: unknown; children: ReactElement }>;
    // The site frame, not the last boundary: no workspace data to show.
    expect(page.type).toBe(SiteFrame);
    expect(page.props.me).toBeNull();

    ({ unmount } = await mountI18n(page.props.children));
    expect(document.querySelector("h1")?.textContent).toBe(
      "netrics cannot be reached",
    );
    const retry = document.querySelector("a")!;
    expect(retry.textContent).toBe("Try again");
    // A full load of the same address: the cookie and the page are kept.
    expect(retry.getAttribute("href")).toBe(`/workspaces/${W}/data?tab=fields`);
    expect(document.body.textContent).not.toContain("Workspace content");
    // Nothing of the API's address or of the failure is shown.
    expect(document.body.textContent).not.toMatch(/localhost|http|API/);
  });

  for (const query of ["?q=%5Cx", "?q=%0Ax"]) {
    it(`an address no next may be (${query}) still says netrics cannot be reached, Try again on the workspace`, async () => {
      request.path = `/workspaces/${W}/team${query}`;
      member.requireMembership.mockRejectedValue(new ApiUnreachableError());
      const page = (await WorkspaceLayout({
        params: params(),
        children: null,
      })) as ReactElement<{ children: ReactElement<{ retryHref: string }> }>;
      expect(page.type).toBe(SiteFrame);
      expect(page.props.children.props.retryHref).toBe(`/workspaces/${W}`);
    });
  }

  it("TV mode with such an address keeps the wall-screen rule too", async () => {
    request.path = `/workspaces/${W}/dashboards/d1/tv?q=%5Cx`;
    member.requireMembership.mockRejectedValue(new ApiUnreachableError());
    await expect(
      WorkspaceLayout({ params: params(), children: null }),
    ).rejects.toBeInstanceOf(ApiUnreachableError);
  });

  it("TV mode keeps its wall-screen rule: the failure goes on to its boundary, no frame, no button", async () => {
    request.path = `/workspaces/${W}/dashboards/d1/tv`;
    member.requireMembership.mockRejectedValue(new ApiUnreachableError());
    await expect(
      WorkspaceLayout({ params: params(), children: null }),
    ).rejects.toBeInstanceOf(ApiUnreachableError);
  });

  it("any other failure of the session check is not swallowed", async () => {
    member.requireMembership.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(
      WorkspaceLayout({ params: params(), children: null }),
    ).rejects.toThrow("NEXT_REDIRECT");
  });

  it("a failed projects read renders the shell and the switcher's load error with a retry", async () => {
    reads.listProjects.mockRejectedValue(new ApiError(500, "request_failed"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const page = await WorkspaceLayout({
      params: params(),
      children: <p>The page</p>,
    });
    expect(isValidElement(page)).toBe(true);
    // Unknown, not an empty list; said once in the log, status only.
    expect((page as ReactElement<{ projects: unknown }>).props.projects).toBe(
      null,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("status 500");
    warn.mockRestore();

    ({ unmount } = await mountI18n(<NotifyProvider>{page}</NotifyProvider>));
    expect(document.body.textContent).toContain("The page");
    const trigger = document.querySelector<HTMLElement>(
      '[data-testid="workspace-switcher"]',
    )!;
    await act(async () => trigger.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const popover = document.querySelector<HTMLElement>(
      '[data-testid="workspace-switcher-popover"]',
    )!;
    expect(popover.textContent).toContain("Projects could not be loaded.");
    // No "All projects" to choose from a list nobody knows.
    expect(popover.textContent).not.toContain("All projects");
    const retry = Array.from(
      popover.querySelectorAll<HTMLElement>('[data-slot="popover-item"]'),
    ).find((item) => item.textContent === "Try again");
    expect(retry).toBeDefined();
    await act(async () => retry!.click());
    // The layout's reads run again.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("an answer of the wrong shape is not swallowed: the page fails as before", async () => {
    reads.listProjects.mockRejectedValue(new SyntaxError("bad answer"));
    await expect(
      WorkspaceLayout({ params: params(), children: null }),
    ).rejects.toThrow("bad answer");
  });

  it("a projects read that works passes the projects on", async () => {
    reads.listProjects.mockResolvedValue({
      projects: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Marketing",
          archivedAt: null,
        },
      ],
    });
    const page = (await WorkspaceLayout({
      params: params(),
      children: null,
    })) as ReactElement<{ projects: unknown }>;
    expect(page.props.projects).toEqual([
      { id: "22222222-2222-4222-8222-222222222222", name: "Marketing" },
    ]);
  });
});
