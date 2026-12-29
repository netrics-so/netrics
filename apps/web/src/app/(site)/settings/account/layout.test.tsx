import { describe, expect, it, vi } from "vitest";

import type { CurrentSession } from "@/lib/current-user";

/*
 * The Account page's segment (#1500): a visitor known to be signed out
 * signs in and comes back to the page (`next`); a request that could not
 * tell (the API unreachable) is never sent to sign in.
 */

const session = vi.fn<() => Promise<CurrentSession>>();
vi.mock("@/lib/current-user", () => ({
  getCurrentSession: () => session(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-netrics-path": "/settings/account" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { default: AccountLayout } = await import("./layout");

describe("AccountLayout", () => {
  it("signed out: sign in, then back to the Account page", async () => {
    session.mockResolvedValue({ state: "signed-out", me: null });
    await expect(AccountLayout({ children: <p>page</p> })).rejects.toThrow(
      "REDIRECT:/login?next=%2Fsettings%2Faccount",
    );
  });

  it("the API unreachable: the page, which says so, and no sign-in", async () => {
    session.mockResolvedValue({ state: "unknown", me: null });
    const children = <p>page</p>;
    expect(await AccountLayout({ children })).toBe(children);
  });
});
