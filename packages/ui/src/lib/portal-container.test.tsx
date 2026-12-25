// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { IconButton } from "#components/icon-button";
import { Tooltip } from "#components/tooltip";
import { PortalContainer } from "#lib/portal-container";

/*
 * Where tooltips draw (stage 5, Task 19): on the body, unless a
 * PortalContainer names an element. A full-screen layer (the Studio's
 * Play) renders only its own subtree, so its tooltips and a disabled
 * control's reason must be drawn inside it.
 */

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(ui: (host: HTMLElement | null) => ReactNode) {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  host.id = "host";
  const page = document.createElement("div");
  document.body.append(page, host);
  const root = createRoot(page);
  await act(async () => root.render(ui(host)));
  unmount = () => act(() => root.unmount());
  return host;
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

describe("PortalContainer", () => {
  it("an open tooltip under it is drawn inside the given element", async () => {
    const host = await mount((element) => (
      <PortalContainer value={element}>
        <Tooltip content="Next slide" open>
          <button type="button">n</button>
        </Tooltip>
      </PortalContainer>
    ));
    await settle();
    const tip = document.querySelector('[data-slot="tooltip-content"]');
    expect(tip?.textContent).toBe("Next slide");
    expect(host.contains(tip)).toBe(true);
  });

  it("without it, a tooltip is drawn outside (on the body)", async () => {
    const host = await mount(() => (
      <Tooltip content="Next slide" open>
        <button type="button">n</button>
      </Tooltip>
    ));
    await settle();
    const tip = document.querySelector('[data-slot="tooltip-content"]');
    expect(tip).not.toBeNull();
    expect(host.contains(tip)).toBe(false);
  });

  it("a disabled control's reason (tooltip and live region) is drawn inside it", async () => {
    const host = await mount((element) => (
      <PortalContainer value={element}>
        <IconButton
          icon="chevron-right"
          label="Next slide"
          disabled
          disabledReason="Only one slide is shown."
        />
      </PortalContainer>
    ));
    const button = document.querySelector("button")!;
    // A tap (or Enter) opens the reason and announces it.
    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    await settle();
    const tip = document.querySelector('[data-slot="tooltip-content"]');
    expect(tip?.textContent).toContain("Only one slide is shown.");
    expect(host.contains(tip)).toBe(true);
    const live = document.querySelector('[data-slot="disabled-reason-live"]');
    expect(live).not.toBeNull();
    expect(host.contains(live)).toBe(true);
  });
});
