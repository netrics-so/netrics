// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { byRole, queryByRole } from "@/test/roles";

import { IssueList } from "@netrics/ui/components/issue-list";
import { act, useState } from "react";

import type { PinStatus as PinState } from "@/lib/use-preparation-versions";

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

  it("stands in for the fields it hides: a held text's link leads to Try again, or while they load to the status", async () => {
    // The link of "Finish or clear “Fee: currency code”." leads to the
    // column's currency box, which is not there while the fields of the
    // pinned version are unknown.
    const issue = (
      <IssueList
        title="Problems"
        items={[{ id: "held", label: "Finish it", target: "fee-box" }]}
      />
    );
    mounted = await mountI18n(
      <>
        {issue}
        <PinStatus
          pin="failed"
          version={2}
          onRetry={() => {}}
          standsFor={["fee-box"]}
        />
      </>,
    );
    await click(byRole("link", "Finish it"));
    expect(document.activeElement).toBe(
      byRole("button", "Try again: versions"),
    );
    await mounted.unmount();
    mounted = await mountI18n(
      <>
        {issue}
        <PinStatus
          pin="loading"
          version={2}
          onRetry={() => {}}
          standsFor={["fee-box"]}
        />
      </>,
    );
    await click(byRole("link", "Finish it"));
    expect(document.activeElement).toBe(byRole("status").parentElement);
  });

  it("Try again keeps the focus: on the status while the versions load, then on the first control in its place", async () => {
    let settleTo: (pin: PinState) => void = () => {};
    function Host() {
      const [pin, setPin] = useState<PinState>("failed");
      settleTo = setPin;
      return (
        <div>
          <button type="button">Source</button>
          {pin === "ready" ? (
            <button type="button">Values</button>
          ) : (
            <PinStatus
              pin={pin}
              version={2}
              onRetry={() => setPin("loading")}
            />
          )}
        </div>
      );
    }
    mounted = await mountI18n(<Host />);
    const retry = byRole("button", "Try again: versions");
    retry.focus();
    await click(retry);
    expect(retry.isConnected).toBe(false);
    expect(document.activeElement).toBe(byRole("status").parentElement);
    await act(async () => {
      settleTo("ready");
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(document.activeElement).toBe(byRole("button", "Values"));
  });
});
