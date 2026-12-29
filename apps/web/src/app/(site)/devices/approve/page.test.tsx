import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EntryUnavailable } from "@/components/entry/entry-unavailable";

/*
 * The approval page's session check (#1500): only an API that says there
 * is no session sends the person to sign in (with the page as `next`);
 * an API that cannot be asked says "netrics cannot be reached" on the
 * page's own address, with "Try again" there, so a signed-in person keeps
 * the code they scanned and their cookie.
 */

const readSession = vi.fn();
vi.mock("@/lib/session", () => ({
  readSession: (headers: Headers) => readSession(headers) as unknown,
  getSessionUser: async (headers: Headers) =>
    ((await readSession(headers)) as { user: unknown }).user,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const listWorkspaces = vi.fn();
vi.mock("@/lib/api", () => ({
  listWorkspaces: () => listWorkspaces() as unknown,
  listDashboards: async () => ({ dashboards: [] }),
  listProjects: async () => ({ projects: [] }),
}));

const { default: ApproveDevicePage } = await import("./page");

const open = () =>
  ApproveDevicePage({ searchParams: Promise.resolve({ code: "ABCD-2345" }) });

beforeEach(() => {
  readSession.mockReset();
  listWorkspaces.mockReset();
});

describe("ApproveDevicePage", () => {
  it("an API that cannot be asked: netrics cannot be reached, Try again on this address with its code; nobody is sent to sign in", async () => {
    readSession.mockResolvedValue({ state: "unknown", user: null });
    const page = (await open()) as ReactElement<{ retryHref: string }>;
    expect(page.type).toBe(EntryUnavailable);
    expect(page.props.retryHref).toBe("/devices/approve?code=ABCD-2345");
    expect(listWorkspaces).not.toHaveBeenCalled();
  });

  it("no session: sign in, back to this page with its code", async () => {
    readSession.mockResolvedValue({ state: "signed-out", user: null });
    await expect(open()).rejects.toThrow(
      /^REDIRECT:\/login\?next=%2Fdevices%2Fapprove/,
    );
  });
});
