// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { byRole, queryByRole } from "@/test/roles";

import { PinStatus } from "./pin-status";

/*
 * Why nothing that depends on a pinned version's fields is offered (#947):
 * one status for the table-bound measure and the rows widget.
 */

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("PinStatus", () => {
  it("says the pinned version's fields are loading", async () => {
    mounted = await mountI18n(
      <PinStatus pin="loading" version={2} onRetry={() => {}} />,
    );
    expect(byRole("status").textContent).toBe(
      "Loading the fields of version 2…",
    );
    expect(queryByRole("alert")).toBeNull();
    expect(queryByRole("button")).toBeNull();
  });

  it("says they could not be loaded, with Try again: versions, in both languages", async () => {
    const retry = vi.fn();
    mounted = await mountI18n(
      <PinStatus pin="failed" version={2} onRetry={retry} />,
    );
    expect(byRole("alert").textContent).toBe(
      "The fields of version 2 could not be loaded. Try again, or choose another version.",
    );
    await click(byRole("button", "Try again: versions"));
    expect(retry).toHaveBeenCalledTimes(1);
    await mounted.unmount();
    mounted = await mountI18n(
      <PinStatus pin="failed" version={2} onRetry={retry} />,
      "de",
    );
    expect(byRole("alert").textContent).toContain("Version 2");
    expect(queryByRole("button", "Erneut versuchen: Versionen")).not.toBeNull();
  });

  it("shows nothing while the pin is resolved or there is none", async () => {
    mounted = await mountI18n(
      <>
        <PinStatus pin="ready" version={2} onRetry={() => {}} />
        <PinStatus pin="none" version={undefined} onRetry={() => {}} />
      </>,
    );
    expect(queryByRole("status")).toBeNull();
    expect(queryByRole("alert")).toBeNull();
  });
});
