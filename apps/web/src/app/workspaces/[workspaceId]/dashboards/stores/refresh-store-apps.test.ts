import { describe, expect, it, vi } from "vitest";

const listConnectionResources = vi.fn();
vi.mock("@/lib/api", () => ({
  listConnectionResources: (...args: unknown[]) =>
    listConnectionResources(...args) as unknown,
}));

import { refreshStoreApps, withReadApps } from "./refresh-store-apps";

describe("withReadApps", () => {
  it("keeps the known order, adds new apps, takes a renamed app's new name", () => {
    expect(
      withReadApps(
        [
          { id: "a", name: "Alpha" },
          { id: "b", name: "Beta" },
        ],
        [
          { id: "b", name: "Beta 2" },
          { id: "c", name: "Gamma" },
        ],
      ),
    ).toEqual([
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta 2" },
      { id: "c", name: "Gamma" },
    ]);
  });
});

describe("refreshStoreApps", () => {
  it("reads four sources at a time, hands each answer on, and says when one failed", async () => {
    let running = 0;
    let most = 0;
    listConnectionResources.mockImplementation(
      async (_workspace: string, id: string) => {
        running += 1;
        most = Math.max(most, running);
        await Promise.resolve();
        running -= 1;
        if (id === "s3") throw new Error("store down");
        return { resources: [{ id: `${id}-app`, name: id }] };
      },
    );
    const received: string[] = [];
    const answered = await refreshStoreApps(
      "w1",
      ["s1", "s2", "s3", "s4", "s5"].map((id) => ({ id })),
      (id) => received.push(id),
    );
    expect(answered).toBe(false);
    expect(most).toBe(4);
    expect(received).toEqual(["s1", "s2", "s4", "s5"]);
  });
});
