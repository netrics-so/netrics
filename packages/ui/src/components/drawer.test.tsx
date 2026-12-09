// @vitest-environment jsdom
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Drawer } from "./drawer";
import { Modal } from "./modal";

afterEach(cleanup);

const popup = () => document.querySelector<HTMLElement>('[data-slot="drawer"]');
const trigger = () =>
  document.querySelector<HTMLButtonElement>('[data-testid="open"]')!;

function Harness({
  onKey,
  focusOnClose,
}: {
  onKey?: () => void;
  /** Moves the focus here as the drawer closes, as an app may. */
  focusOnClose?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const elsewhere = useRef<HTMLInputElement>(null);
  return (
    <div onKeyDown={onKey}>
      <button
        type="button"
        data-testid="open"
        ref={opener}
        onClick={() => setOpen(true)}
      >
        Menu
      </button>
      <Drawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next && focusOnClose) elsewhere.current?.focus();
        }}
        label="Build menu"
        returnFocusTo={opener}
      >
        <a href="#one">One</a>
        <a href="#two">Two</a>
      </Drawer>
      <input data-testid="elsewhere" ref={elsewhere} aria-label="Elsewhere" />
    </div>
  );
}

describe("Drawer", () => {
  it("opens from the caller's button as a dialog named by its label", async () => {
    await mount(<Harness />);
    expect(popup()).toBeNull();
    await click(trigger());
    const dialog = popup()!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-label")).toBe("Build menu");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("closes on Escape and gives the focus back to the element that had it", async () => {
    await mount(<Harness />);
    trigger().focus();
    await click(trigger());
    expect(popup()).not.toBeNull();
    await press("Escape");
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("gives the focus back to a button the click did not focus (Safari, Firefox on macOS)", async () => {
    await mount(<Harness />);
    // A click that leaves the focus on the body, as those browsers do.
    expect(document.activeElement).toBe(document.body);
    await click(trigger());
    expect(popup()).not.toBeNull();
    await press("Escape");
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("takes the focus itself on open, with its first control next in the tab order", async () => {
    await mount(<Harness />);
    await click(trigger());
    await settle(50);
    const panel = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Build menu"]',
    )!;
    expect(document.activeElement).toBe(panel);
    // jsdom does not move the focus on Tab: the first control is the one
    // the browser's Tab goes to next (a link in the panel, not tabindex -1).
    const first = panel.querySelector<HTMLElement>("a")!;
    expect(first.tabIndex).toBeGreaterThanOrEqual(0);
  });

  it("leaves the focus where the app put it as it closes", async () => {
    await mount(<Harness focusOnClose />);
    await click(trigger());
    await press("Escape");
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(
      document.querySelector('[data-testid="elsewhere"]'),
    );
    expect(document.activeElement).not.toBe(trigger());
  });

  it("keeps its keys from the page behind it", async () => {
    const onKey = vi.fn();
    await mount(<Harness onKey={onKey} />);
    await click(trigger());
    await press("b", { ctrlKey: true });
    expect(onKey).not.toHaveBeenCalled();
  });

  it("lets a modal over it close first on Escape", async () => {
    function Stacked() {
      const [modal, setModal] = useState(true);
      return (
        <>
          <Drawer
            open
            onOpenChange={() => {}}
            label="Menu"
            returnFocusTo={{ current: null }}
          >
            <a href="#one">One</a>
          </Drawer>
          <Modal
            open={modal}
            onOpenChange={setModal}
            title="Sure?"
            footer={<button type="button">OK</button>}
          />
        </>
      );
    }
    await mount(<Stacked />);
    await press("Escape");
    expect(document.querySelector('[data-slot="modal"]')).toBeNull();
    expect(popup()).not.toBeNull();
  });
});
