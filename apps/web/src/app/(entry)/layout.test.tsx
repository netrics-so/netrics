import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentSession } from "@/lib/current-user";

import { SignedOutVisit } from "@/components/shell/session-notices";

/*
 * The entry pages' layout decides a signed-out visit by the request's
 * session, never by the page's path: every entry page renders
 * SignedOutVisit with the session's state (its effect on the notices is
 * session-notices.test.tsx's).
 */

const session = vi.fn<() => Promise<CurrentSession>>();
vi.mock("@/lib/current-user", () => ({
  getCurrentSession: () => session(),
  getCurrentMe: async () => (await session()).me,
}));

const { default: EntryLayout } = await import("./layout");

const ME = {
  user: {
    id: "00000000-0000-4000-8000-0000000000a1",
    email: "robin@example.org",
    displayName: "Robin",
    locale: null,
    emailConfirmed: true,
  },
  memberships: [],
} as unknown as NonNullable<CurrentSession["me"]>;

/** The session state the layout hands SignedOutVisit, or undefined without one. */
async function visit(current: CurrentSession) {
  session.mockResolvedValue(current);
  const ui = (await EntryLayout({ children: <p>page</p> })) as ReactElement<{
    children: ReactNode;
    account: { email: string } | null;
  }>;
  const children = ([] as ReactNode[]).concat(ui.props.children);
  const visit = children.find(
    (child): child is ReactElement<{ session: string }> =>
      isValidElement(child) && child.type === SignedOutVisit,
  );
  return { session: visit?.props.session, account: ui.props.account };
}

beforeEach(() => session.mockReset());

describe("EntryLayout", () => {
  it("a request known to be signed out is a signed-out visit, on any entry page", async () => {
    expect(await visit({ state: "signed-out", me: null })).toEqual({
      session: "signed-out",
      account: null,
    });
  });

  it("a signed-in person's visit keeps their notices, the footer names them", async () => {
    expect(await visit({ state: "signed-in", me: ME })).toEqual({
      session: "signed-in",
      account: { email: "robin@example.org" },
    });
  });

  it("a request that could not tell (the API unreachable) is not a signed-out visit", async () => {
    expect(await visit({ state: "unknown", me: null })).toEqual({
      session: "unknown",
      account: null,
    });
  });
});
