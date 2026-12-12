// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { exportDefinition } from "@/lib/custom-api";

import { D, W } from "./test-fixtures";

// Export of a custom API (#808): the file, no logins, no connection values.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("export", () => {
  it("downloads the export under the server's file name", async () => {
    const file = {
      format: "netrics.custom-api-definition",
      schemaVersion: 1,
      exportedAt: "2026-11-21T00:00:00.000Z",
      definition: { name: "Shop API" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(file), {
            headers: {
              "content-type": "application/json",
              "content-disposition":
                'attachment; filename="shop-api.netrics-api.json"',
            },
          }),
      ),
    );
    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:export";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      click(this.download, this.href);
    });
    await exportDefinition(W, D);
    expect(blobs).toHaveLength(1);
    expect(JSON.parse(await blobs[0]!.text())).toMatchObject({
      schemaVersion: 1,
    });
    expect(click).toHaveBeenCalledWith(
      "shop-api.netrics-api.json",
      "blob:export",
    );
    expect(fetch).toHaveBeenCalledWith(
      `/v1/workspaces/${W}/custom-api/definitions/${D}/export`,
    );
  });
});
