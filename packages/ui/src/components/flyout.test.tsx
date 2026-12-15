// @vitest-environment jsdom
import { act, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import { Flyout, type FlyoutProps } from "./flyout";
import { RadioGroup } from "./radio-group";
import { Select } from "./select";
import { Tooltip } from "./tooltip";

afterEach(cleanup);

function props(overrides: Partial<FlyoutProps> = {}): FlyoutProps {
  return {
    open: true,
    onOpenChange: () => {},
    title: "Add source",
    description: "Connect a provider to this workspace",
    closeLabel: "Close",
    footer: (
      <>
        <button type="button">Cancel</button>
        <button type="button">Connect source</button>
      </>
    ),
    children: <input aria-label="Name" />,
    ...overrides,
  } as FlyoutProps;
}

const popup = () =>
  document.querySelector<HTMLElement>('[data-slot="flyout"]')!;
const closeButton = () =>
  popup().querySelector<HTMLButtonElement>('[data-slot="flyout-close"]')!;

describe("Flyout", () => {
  it("is a dialog named by its title and described by its context", async () => {
    await mount(<Flyout {...props()} />);
    const dialog = popup();
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(
      document.getElementById(dialog.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("Add source");
    expect(
      document.getElementById(dialog.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Connect a provider to this workspace");
  });

  it("has a header, a scrolling body and a footer with the start slot first", async () => {
    await mount(
      <Flyout
        {...props({
          icon: <span>ST</span>,
          footerStart: <button type="button">Delete</button>,
        })}
      />,
    );
    const dialog = popup();
    expect(dialog.querySelector('[data-slot="flyout-icon"]')?.textContent).toBe(
      "ST",
    );
    expect(
      dialog.querySelector('[data-slot="flyout-body"] input'),
    ).not.toBeNull();
    const footer = dialog.querySelector('[data-slot="flyout-footer"]')!;
    expect(
      [...footer.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["Delete", "Cancel", "Connect source"]);
    expect(closeButton().getAttribute("aria-label")).toBe("Close");
  });

  it("starts in its body, not on the close button", async () => {
    await mount(<Flyout {...props()} />);
    await settle(20);
    expect(document.activeElement).toBe(popup().querySelector("input"));
  });

  it("closes from its close button and on Escape", async () => {
    const onOpenChange = vi.fn();
    await mount(<Flyout {...props({ onOpenChange })} />);
    await click(closeButton());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    onOpenChange.mockClear();
    await settle(20);
    await press("Escape");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("with unsaved changes asks instead of closing", async () => {
    const onOpenChange = vi.fn();
    const onDiscardRequest = vi.fn();
    await mount(
      <Flyout {...props({ onOpenChange, dirty: true, onDiscardRequest })} />,
    );
    await settle(20);
    await press("Escape");
    await click(closeButton());
    expect(onDiscardRequest).toHaveBeenCalledTimes(2);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(popup()).not.toBeNull();
  });

  it("keeps keys away from the page's shortcuts without preventing them", async () => {
    const shortcut = vi.fn();
    window.addEventListener("keydown", shortcut);
    try {
      await mount(<Flyout {...props()} />);
      const input = popup().querySelector("input")!;
      const event = await press("z", { ctrlKey: true }, input);
      expect(shortcut).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    } finally {
      window.removeEventListener("keydown", shortcut);
    }
  });

  it("closes an open Select first on Escape, then itself", async () => {
    const onOpenChange = vi.fn();
    await mount(
      <Flyout {...props({ onOpenChange })}>
        <Select
          aria-label="Provider"
          options={[
            { value: "stripe", label: "Stripe" },
            { value: "play", label: "Google Play" },
          ]}
          defaultValue="stripe"
        />
      </Flyout>,
    );
    await settle(20);
    const trigger = popup().querySelector<HTMLElement>(
      '[data-slot="select-trigger"]',
    )!;
    trigger.focus();
    await press("ArrowDown", {}, trigger);
    await settle(20);
    const list = () =>
      document.querySelector('[data-slot="select-content"][data-open]');
    expect(list()).not.toBeNull();
    await press("Escape");
    await settle(50);
    expect(list()).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    await press("Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes an open tooltip first on Escape, then itself", async () => {
    const onOpenChange = vi.fn();
    await mount(
      <Flyout {...props({ onOpenChange })}>
        <Tooltip content="Copies the key">
          <button type="button" data-testid="copy">
            Copy
          </button>
        </Tooltip>
      </Flyout>,
    );
    await settle(20);
    const copy = popup().querySelector<HTMLElement>('[data-testid="copy"]')!;
    await act(async () => {
      copy.focus();
      copy.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    await settle(20);
    const tip = () => document.querySelector('[data-slot="tooltip-content"]');
    expect(tip()).not.toBeNull();
    await press("Escape");
    await settle(50);
    expect(tip()).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("needs onDiscardRequest whenever it can be dirty", () => {
    const base = {
      open: true,
      onOpenChange: () => {},
      title: "Edit",
      closeLabel: "Close",
      footer: null,
      children: null,
    };
    // @ts-expect-error: dirty without the handler could never close.
    const unclosable: FlyoutProps = { ...base, dirty: true };
    const clean: FlyoutProps = { ...base };
    const guarded: FlyoutProps = {
      ...base,
      dirty: false,
      onDiscardRequest: () => {},
    };
    expect([unclosable, clean, guarded]).toHaveLength(3);
  });

  it('with initialFocus "popup" starts on the popup itself: nothing in the body is focused or scrolled to', async () => {
    const body = Array.from({ length: 40 }, (_, index) => (
      <p key={index}>Fact {index}</p>
    ));
    await mount(
      <Flyout
        {...props({
          initialFocus: "popup",
          children: (
            <>
              {body}
              <input aria-label="Name" />
            </>
          ),
        })}
      />,
    );
    await settle(20);
    expect(document.activeElement).toBe(popup());
    const input = popup().querySelector("input")!;
    expect(input).not.toBe(document.activeElement);
    // A key typed now edits nothing.
    await press("a", {}, document.activeElement);
    expect(input.value).toBe("");
    // The body was not scrolled to a field.
    const scroller = [...popup().querySelectorAll<HTMLElement>("*")].find(
      (element) => element.scrollTop > 0,
    );
    expect(scroller).toBeUndefined();
    // Tab goes on into the flyout (close button first).
    expect(popup().contains(closeButton())).toBe(true);
  });

  it('defaults to "field": the first control of the body', async () => {
    await mount(<Flyout {...props({ initialFocus: "field" })} />);
    await settle(20);
    expect(document.activeElement).toBe(popup().querySelector("input"));
  });

  it("starts on the first control a user can reach, not on a hidden radio input", async () => {
    await mount(
      <Flyout
        {...props({
          children: (
            <RadioGroup
              label="Interval"
              options={[
                { value: "a", label: "Hourly" },
                { value: "b", label: "Daily" },
              ]}
              defaultValue="b"
              name="interval"
            />
          ),
        })}
      />,
    );
    await settle(20);
    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute("aria-hidden")).not.toBe("true");
    expect(active.getAttribute("data-slot")).toBe("radio");
  });

  it("raises every footer control to 44 px on phones, as Modal does", async () => {
    await mount(<Flyout {...props()} />);
    const footer = popup().querySelector('[data-slot="flyout-footer"]')!;
    expect(footer.className).toContain("max-phone:[&_:is(button,a)]:min-h-11");
  });
});

describe("Flyout gives the focus back", () => {
  function Harness({
    explicit = true,
    focusOnClose = false,
  }: {
    explicit?: boolean;
    focusOnClose?: boolean;
  }) {
    const [open, setOpen] = useState(false);
    const target = useRef<HTMLButtonElement>(null);
    const elsewhere = useRef<HTMLInputElement>(null);
    return (
      <>
        <button type="button" data-testid="target" ref={target}>
          Row actions
        </button>
        <button
          type="button"
          data-testid="opener"
          onClick={() => setOpen(true)}
        >
          Open
        </button>
        <input aria-label="Elsewhere" data-testid="elsewhere" ref={elsewhere} />
        <Flyout
          {...props({
            open,
            onOpenChange: (next: boolean) => {
              setOpen(next);
              if (!next && focusOnClose) elsewhere.current?.focus();
            },
            returnFocusTo: explicit ? target : undefined,
          })}
        />
      </>
    );
  }
  const layer = () => document.querySelector('[data-slot="flyout"]');
  const byTestId = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;

  it("to returnFocusTo, opened by a click that did not focus anything (Safari, Firefox on macOS)", async () => {
    await mount(<Harness />);
    expect(document.activeElement).toBe(document.body);
    await click(byTestId("opener"));
    await waitFor(() => layer() !== null);
    // The focus moved in, so the layer has something to give back.
    await waitFor(() => !!layer()?.contains(document.activeElement));
    await press("Escape");
    await waitFor(() => layer() === null);
    expect(document.activeElement).toBe(byTestId("target"));
  });

  it("without returnFocusTo, to the element that had the focus", async () => {
    await mount(<Harness explicit={false} />);
    byTestId("opener").focus();
    await click(byTestId("opener"));
    await waitFor(() => layer() !== null);
    await press("Escape");
    await waitFor(() => layer() === null);
    expect(document.activeElement).toBe(byTestId("opener"));
  });

  it("not when the app put the focus somewhere else as it closed", async () => {
    await mount(<Harness focusOnClose />);
    await click(byTestId("opener"));
    await waitFor(() => layer() !== null);
    await press("Escape");
    await waitFor(() => layer() === null);
    expect(document.activeElement).toBe(byTestId("elsewhere"));
  });
});
