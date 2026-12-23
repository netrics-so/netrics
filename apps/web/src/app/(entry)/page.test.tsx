import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * `/` on each of the three session states (entry review I2): signed out
 * goes to sign in; an API that cannot be asked fails the page into the
 * entry frame's error state on the same URL (never a move to `/login`,
 * which would drop `?new`/`?oauth` and end the person's notices); signed
 * in reads the person's workspaces with the request's headers.
 */

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "better-auth.session_token=abc" }),
}));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});

const state = vi.hoisted(() => ({
  session: "signed-in" as "signed-in" | "signed-out" | "unknown",
  workspaces: [] as { id: string; name: string }[],
  listedWith: null as Headers | null,
}));

vi.mock("@/lib/current-user", () => ({
  getCurrentSession: async () =>
    state.session === "signed-in"
      ? {
          state: "signed-in",
          me: {
            user: {
              id: "u",
              name: "Ann",
              email: "ann@example.com",
              emailConfirmed: true,
            },
          },
        }
      : { state: state.session, me: null },
}));
// The two-state reader as it behaves: any answer but a session, an
// unreachable API included, is a redirect to sign in. `/` must not use it.
vi.mock("@/lib/session", () => ({
  requireSession: async () => {
    if (state.session !== "signed-in") throw new Error("NEXT_REDIRECT /login");
    return { forwarded: new Headers(), user: { id: "u" } };
  },
}));
vi.mock("@/lib/api", () => ({
  getSetupStatus: async () => ({ emailConfirmation: "off" }),
  listWorkspaces: async (forwarded: Headers) => {
    state.listedWith = forwarded;
    return { workspaces: state.workspaces };
  },
}));

const { default: Home } = await import("./page");

const W = "11111111-1111-4111-8111-111111111111";

function open(query: Record<string, string> = {}) {
  return Home({ searchParams: Promise.resolve(query) });
}

beforeEach(() => {
  state.session = "signed-in";
  state.workspaces = [];
  state.listedWith = null;
});

describe("/", () => {
  it("signed out: on to sign in", async () => {
    state.session = "signed-out";
    await expect(open({ new: "1" })).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("unknown: the page fails in place, never on to sign in, and reads nothing else", async () => {
    state.session = "unknown";
    const failure = await open({ oauth: "failed" }).then(
      () => null,
      (error: Error) => error,
    );
    expect(failure).toBeInstanceOf(Error);
    expect(failure!.message).not.toContain("NEXT_REDIRECT");
    expect(state.listedWith).toBeNull();
  });

  it("signed in without a workspace: the form, with the OAuth outcome kept", async () => {
    const page = await open({ oauth: "failed" });
    expect(page.props).toMatchObject({ again: false, oauthFailed: true });
    expect(state.listedWith?.get("cookie")).toContain(
      "better-auth.session_token=abc",
    );
  });

  it("signed in with a workspace: on to it, carrying ?oauth", async () => {
    state.workspaces = [{ id: W, name: "Northwind" }];
    await expect(open({ oauth: "connected" })).rejects.toThrow(
      `NEXT_REDIRECT /workspaces/${W}?oauth=connected`,
    );
  });

  it("signed in with ?new and a workspace: the form for one more", async () => {
    state.workspaces = [{ id: W, name: "Northwind" }];
    const page = await open({ new: "1" });
    expect(page.props).toMatchObject({ again: true });
  });
});
