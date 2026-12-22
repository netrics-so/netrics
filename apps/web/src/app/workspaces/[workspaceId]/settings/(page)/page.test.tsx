import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Settings' server page when the currency-conversion read fails: the
 * read-only view of editors and viewers degrades (the stored choice,
 * nothing about rates) instead of failing into the error page; the
 * owners' and admins' form still needs it and fails as before.
 */

const W = "11111111-1111-4111-8111-111111111111";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});

const state = vi.hoisted(() => ({ role: "viewer" as string }));

vi.mock("@/lib/membership", () => ({
  requireMembership: async () => ({
    forwarded: new Headers(),
    user: { id: "u", name: "A", email: "a@example.com" },
    workspaces: [{ id: W }],
    membership: {
      id: W,
      name: "Acme",
      role: state.role,
      activeProjectId: null,
    },
  }),
}));
vi.mock("@/lib/api", () => ({
  getWorkspace: async () => ({
    workspace: {
      id: W,
      name: "Acme",
      timeZone: "Europe/Berlin",
      screenLocale: null,
      displayCurrency: "USD",
    },
  }),
  getCurrencyConversion: async () => {
    throw new Error("rates unavailable");
  },
}));

const { default: SettingsPage } = await import("./page");
const { SettingsView } = await import("./settings-view");

/** The element of `type` in a rendered tree, or null. */
function find(
  node: unknown,
  type: unknown,
): { props: Record<string, unknown> } | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, type);
      if (found) return found;
    }
    return null;
  }
  const element = node as { type?: unknown; props?: { children?: unknown } };
  if (element.type === type)
    return element as { props: Record<string, unknown> };
  return find(element.props?.children, type);
}

beforeEach(() => {
  state.role = "viewer";
});

describe("Settings page, the rates cannot be read", () => {
  it.each(["viewer", "editor"])(
    "a %s gets the read-only view, with the rates unknown",
    async (role) => {
      state.role = role;
      const page = await SettingsPage({
        params: Promise.resolve({ workspaceId: W }),
      });
      const view = find(page, SettingsView);
      expect(view).not.toBeNull();
      expect(view!.props.ratesEnabled).toBeNull();
    },
  );

  it("an owner's form still needs them: the page fails", async () => {
    state.role = "owner";
    await expect(
      SettingsPage({ params: Promise.resolve({ workspaceId: W }) }),
    ).rejects.toThrow("rates unavailable");
  });
});
