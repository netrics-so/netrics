import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * A plain function, not vi.fn: a vi.fn that returns a rejected promise
 * tracks it in a promise of its own, which then rejects unhandled.
 */
let answer: () => Promise<unknown> = async () => ({ devices: [] });
const calls: unknown[][] = [];
vi.mock("@/lib/api", () => ({
  listDevices: (...args: unknown[]) => {
    calls.push(args);
    return answer();
  },
}));

const { readScreenCount } = await import("./screen-count");

const device = (
  id: string,
  dashboardId: string | null,
  revokedAt: string | null = null,
) => ({ id, dashboardId, revokedAt });
const headers = new Headers();

beforeEach(() => {
  calls.length = 0;
});

describe("readScreenCount (the dashboard page's screen chip)", () => {
  it("counts the screens not revoked that show the dashboard", async () => {
    answer = async () => ({
      devices: [
        device("a", "d1"),
        device("b", "d1"),
        device("c", "d1", "2026-12-01T00:00:00Z"),
        device("d", "d2"),
        device("e", null),
      ],
    });
    expect(await readScreenCount(headers, "w1", "d1")).toBe(2);
    expect(calls).toEqual([[headers, "w1"]]);
  });

  it("a failed screens read never breaks the page: the count is unknown (null)", async () => {
    answer = async () => {
      throw new Error("500 internal_error");
    };
    expect(await readScreenCount(headers, "w1", "d1")).toBeNull();
  });
});
