// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount } from "../test/dom";

import {
  DEVICE_BEZELS,
  DeviceFrame,
  type DeviceKind,
  type DeviceOrientation,
} from "./device-frame";

afterEach(() => {
  vi.restoreAllMocks();
  return cleanup();
});

const KINDS: DeviceKind[] = ["tv", "monitor", "tablet", "phone"];
const ORIENTATIONS: DeviceOrientation[] = ["landscape", "portrait"];

/** The app's screen element as Task 12 passes it: classes and inline size. */
function Screen() {
  return (
    <div
      className="device-screen"
      data-testid="screen"
      style={{ width: 320, height: 180, borderRadius: 0 }}
    >
      <div className="device-viewport" />
    </div>
  );
}

function bezelOf(container: Element): HTMLElement {
  return container.querySelector<HTMLElement>('[data-slot="device-bezel"]')!;
}

describe("DeviceFrame", () => {
  it.each(KINDS.flatMap((kind) => ORIENTATIONS.map((o) => [kind, o] as const)))(
    "each kind and orientation renders its bezel: %s %s",
    async (kind, orientation) => {
      const { container } = await mount(
        <DeviceFrame kind={kind} orientation={orientation} label="Preview">
          <Screen />
        </DeviceFrame>,
      );
      const frame = container.querySelector<HTMLElement>(
        '[data-slot="device-frame"]',
      )!;
      expect(frame.tagName).toBe("FIGURE");
      expect(frame.dataset.kind).toBe(kind);
      expect(frame.dataset.orientation).toBe(orientation);
      // The bezel: shares of the screen's short side, per side.
      const [top, right, bottom, left] = DEVICE_BEZELS[kind][orientation];
      const bezel = bezelOf(container);
      const share = (value: number) =>
        `calc(var(--device-short, 0px) * ${value})`;
      expect(bezel.style.paddingTop).toBe(share(top));
      expect(bezel.style.paddingRight).toBe(share(right));
      expect(bezel.style.paddingBottom).toBe(share(bottom));
      expect(bezel.style.paddingLeft).toBe(share(left));
      // A stand under a TV and a monitor, none under a tablet or a phone.
      const stand = container.querySelector('[data-slot="device-stand"]');
      expect(Boolean(stand)).toBe(kind === "tv" || kind === "monitor");
      expect(stand?.getAttribute("aria-hidden") ?? "true").toBe("true");
      // Named by its visible label.
      expect(frame.querySelector("figcaption")?.textContent).toBe("Preview");
    },
  );

  it("draws a phone's long sides along its length in either orientation", () => {
    // The thicker bezel is above and below the screen upright, beside it
    // turned: the same device turned.
    const [top, right] = DEVICE_BEZELS.phone.portrait;
    expect(DEVICE_BEZELS.phone.landscape).toEqual([right, top, right, top]);
    expect(top).toBeGreaterThan(right);
  });

  it("frame none renders the child alone", async () => {
    const { container } = await mount(
      <DeviceFrame
        kind="phone"
        orientation="portrait"
        frame="none"
        label="Phone"
      >
        <Screen />
      </DeviceFrame>,
    );
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild?.getAttribute("data-testid")).toBe(
      "screen",
    );
    expect(container.textContent).toBe("");
  });

  it("the child element is the same node with no attribute added", async () => {
    const view = await mount(
      <DeviceFrame kind="tv" orientation="landscape" label="TV">
        <Screen />
      </DeviceFrame>,
    );
    const screen = view.container.querySelector<HTMLElement>(
      '[data-testid="screen"]',
    )!;
    const attributes = () =>
      [...screen.attributes].map((attribute) => [
        attribute.name,
        attribute.value,
      ]);
    const before = attributes();
    expect(before).toEqual([
      ["class", "device-screen"],
      ["data-testid", "screen"],
      ["style", "width: 320px; height: 180px; border-radius: 0px;"],
    ]);
    // Directly in the bezel: no wrapper between them.
    expect(screen.parentElement).toBe(bezelOf(view.container));
    await view.rerender(
      <DeviceFrame kind="tv" orientation="landscape" label="TV, page 2">
        <Screen />
      </DeviceFrame>,
    );
    expect(view.container.querySelector('[data-testid="screen"]')).toBe(screen);
    expect(attributes()).toEqual(before);
  });

  it("sizes the bezel by the screen's short side, and follows it", async () => {
    // jsdom has no layout: the screen's size and its observer by hand.
    let size = { width: 320, height: 180 };
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      () => size.width,
    );
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
      () => size.height,
    );
    const observed: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          observed.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = await mount(
      <DeviceFrame kind="tv" orientation="landscape">
        <Screen />
      </DeviceFrame>,
    );
    const frame = container.querySelector<HTMLElement>(
      '[data-slot="device-frame"]',
    )!;
    expect(frame.style.getPropertyValue("--device-short")).toBe("180px");
    size = { width: 135, height: 240 };
    for (const callback of observed) callback([], {} as ResizeObserver);
    expect(frame.style.getPropertyValue("--device-short")).toBe("135px");
    vi.unstubAllGlobals();
  });

  it("passes native attributes to its root", () => {
    const html = renderToStaticMarkup(
      <DeviceFrame
        kind="tablet"
        orientation="portrait"
        data-testid="device"
        aria-describedby="note"
        id="tablet"
      >
        <Screen />
      </DeviceFrame>,
    );
    const root = /^<figure([^>]*)>/.exec(html)![1]!;
    expect(root).toContain('data-testid="device"');
    expect(root).toContain('aria-describedby="note"');
    expect(root).toContain('id="tablet"');
    // No label, no caption.
    expect(html).not.toContain("<figcaption");
  });
});
