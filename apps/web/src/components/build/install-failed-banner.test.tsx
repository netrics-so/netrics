// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { InstallFailedBanner } from "./install-failed-banner";

/*
 * A failed install on Review: a reused request id that Done could not
 * show offers the message's two ways on as actions.
 */

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const render = async (reused: boolean, onNewSetup = () => {}) => {
  view = await mountI18n(
    <InstallFailedBanner
      workspaceId="w1"
      title="The dashboard could not be created"
      text="Your choices are kept. This setup was already submitted."
      reused={reused}
      onNewSetup={onNewSetup}
      labels={{
        openDashboards: "Open dashboards",
        newSetup: "Start a new setup",
      }}
    />,
  );
};

describe("InstallFailedBanner", () => {
  it("a reused request id: Open dashboards and Start a new setup", async () => {
    const onNewSetup = vi.fn();
    await render(true, onNewSetup);
    const alert = document.querySelector('[role="alert"]')!;
    const link = [...alert.querySelectorAll("a")].find(
      (element) => element.textContent === "Open dashboards",
    );
    expect(link?.getAttribute("href")).toBe("/workspaces/w1/dashboards");
    const button = [...alert.querySelectorAll("button")].find(
      (element) => element.textContent === "Start a new setup",
    )!;
    await act(async () => button.click());
    expect(onNewSetup).toHaveBeenCalledOnce();
  });

  it("any other failure: the message only", async () => {
    await render(false);
    const alert = document.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("Your choices are kept.");
    expect(alert.querySelectorAll("a, button")).toHaveLength(0);
  });
});
