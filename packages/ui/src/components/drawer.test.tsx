// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { Drawer } from "./drawer";
import { Modal } from "./modal";

afterEach(cleanup);

const popup = () => document.querySelector<HTMLElement>('[data-slot="drawer"]');
const trigger = () =>
  document.querySelector<HTMLButtonElement>('[data-testid="open"]')!;

function Harness({ onKey }: { onKey?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div onKeyDown={onKey}>
      <Drawer
        open={open}
        onOpenChange={setOpen}
        label="Build menu"
        trigger={
          <button type="button" data-testid="open">
            Menu
          </button>
        }
      >
        <a href="#one">One</a>
        <a href="#two">Two</a>
      </Drawer>
    </div>
  );
}

describe("Drawer", () => {
  it("opens from its trigger as a dialog named by its label", async () => {
    await mount(<Harness />);
    expect(popup()).toBeNull();
    await click(trigger());
    const dialog = popup()!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-label")).toBe("Build menu");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("closes on Escape and gives the focus back to the trigger", async () => {
    await mount(<Harness />);
    trigger().focus();
    await click(trigger());
    expect(popup()).not.toBeNull();
    await press("Escape");
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(trigger());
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
            trigger={<button type="button">Menu</button>}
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
