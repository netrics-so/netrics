import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The installed App Portfolio's server page: an install without a
 * baseline (`unavailable`) is held on every tab, and nothing is read for
 * it (the server refuses every tab's read and save); a held install's
 * tab says so instead of showing an error with a Try again.
 */

const W = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";

vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});
vi.mock("@/lib/membership", () => ({
  requireMembership: async () => ({
    forwarded: new Headers(),
    membership: { id: W, name: "Acme", role: "owner", activeProjectId: null },
  }),
}));
const reads = vi.hoisted(() => ({
  install: {} as Record<string, unknown>,
  scope: vi.fn(),
  options: vi.fn(),
  products: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listStoreTemplateInstalls: async () => ({ installs: [reads.install] }),
  readStoreTemplateScope: reads.scope,
  readStoreTemplateOptions: reads.options,
  readStoreTemplateProducts: reads.products,
}));

const { default: StoreTemplatesPage } = await import("./page");

const INSTALL = {
  requestId: R,
  name: "Store apps",
  template: "stores",
  dashboardIds: ["33333333-3333-4333-8333-333333333333"],
  updateAvailable: false,
  newerVersion: false,
  openUpdate: null,
  error: null,
};

type Installed = ReactElement<{
  note: string | null;
  data: { tab: string; read: Record<string, unknown> };
}>;

async function open(tab: string): Promise<Installed> {
  return (await StoreTemplatesPage({
    params: Promise.resolve({ workspaceId: W }),
    searchParams: Promise.resolve({ install: R, tab }),
  })) as Installed;
}

beforeEach(() => {
  reads.scope
    .mockReset()
    .mockResolvedValue({ connections: [], appScope: null });
  reads.options.mockReset().mockResolvedValue({ connections: [] });
  reads.products.mockReset().mockResolvedValue({ products: [] });
});

describe("the installed App Portfolio page: unavailable is held", () => {
  it.each(["apps", "products", "identity"])(
    "without a baseline, the %s tab is held and nothing is read",
    async (tab) => {
      reads.install = {
        ...INSTALL,
        error: "store_template_baseline_unavailable",
      };
      const page = await open(tab);
      expect(page.props.note).toBe("unavailable");
      expect(page.props.data).toEqual({ tab, read: { held: true } });
      expect(reads.scope).not.toHaveBeenCalled();
      expect(reads.options).not.toHaveBeenCalled();
      expect(reads.products).not.toHaveBeenCalled();
    },
  );

  it("with a baseline, the tab is read as usual", async () => {
    reads.install = INSTALL;
    const page = await open("apps");
    expect(page.props.note).toBeNull();
    expect(page.props.data.read).toHaveProperty("scope");
    expect(reads.scope).toHaveBeenCalledOnce();
  });
});
