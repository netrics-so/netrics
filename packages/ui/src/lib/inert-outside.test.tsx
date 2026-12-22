// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { Flyout } from "../components/flyout";
import { Modal } from "../components/modal";
import { cleanup, mount, settle } from "../test/dom";

import { inertOutside } from "./inert-outside";

/*
 * While a modal layer is open, everything behind it is inert (#1399):
 * the page's controls (the shell's skip link) cannot take the focus,
 * whatever the timing of Base UI's focus guards. The layer's own portal,
 * a layer opened over it, and the live regions stay usable; everything
 * is given back on close, on unmount, and when two layers close in
 * either order.
 */

afterEach(cleanup);

/** The page behind: a skip link, a live region beside it, a button. */
function Page() {
  return (
    <div data-testid="shell">
      <a href="#content">Skip to content</a>
      <div data-testid="announcer" aria-live="polite" />
      <main id="content">
        <button type="button">Behind</button>
      </main>
    </div>
  );
}

const skip = () => document.querySelector<HTMLElement>('a[href="#content"]')!;
const announcer = () =>
  document.querySelector<HTMLElement>('[data-testid="announcer"]')!;
const behind = () =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Behind",
  )!;
const flyout = () =>
  document.querySelector<HTMLElement>('[data-slot="flyout"]');
const modal = () => document.querySelector<HTMLElement>('[data-slot="modal"]');

/** Inert itself or inside an inert element. */
const isInert = (element: Element | null) =>
  element?.closest("[inert]") !== null && element !== null;

function Layers({
  flyoutOpen,
  modalOpen,
}: {
  flyoutOpen: boolean;
  modalOpen: boolean;
}) {
  return (
    <>
      <Page />
      <Flyout
        open={flyoutOpen}
        onOpenChange={() => {}}
        title="Edit member"
        closeLabel="Close"
        footer={<button type="button">Save</button>}
      >
        <input aria-label="Name" />
      </Flyout>
      <Modal
        open={modalOpen}
        onOpenChange={() => {}}
        title="Discard the changes?"
        footer={<button type="button">Discard</button>}
      />
    </>
  );
}

describe("a modal layer makes the page behind it inert", () => {
  it("while a flyout is open: the page's controls, not the flyout or the live region", async () => {
    const { rerender } = await mount(
      <Layers flyoutOpen={false} modalOpen={false} />,
    );
    expect(document.querySelector("[inert]")).toBeNull();

    await rerender(<Layers flyoutOpen modalOpen={false} />);
    await settle(50);
    expect(isInert(skip())).toBe(true);
    expect(isInert(behind())).toBe(true);
    expect(isInert(flyout())).toBe(false);
    expect(isInert(announcer())).toBe(false);
    // The skip link cannot take the focus in a browser (inert); here the
    // mark that makes it so.
    expect(skip().closest("[inert]")).not.toBeNull();

    await rerender(<Layers flyoutOpen={false} modalOpen={false} />);
    await settle(50);
    expect(document.querySelector("[inert]")).toBeNull();
  });

  it("a question over the flyout makes the flyout inert too; closing them in either order gives everything back", async () => {
    for (const order of ["modal first", "flyout first"] as const) {
      const { rerender, unmount } = await mount(
        <Layers flyoutOpen modalOpen={false} />,
      );
      await settle(50);
      await rerender(<Layers flyoutOpen modalOpen />);
      await settle(50);
      expect(isInert(flyout()), order).toBe(true);
      expect(isInert(modal()), order).toBe(false);
      expect(isInert(skip()), order).toBe(true);
      expect(isInert(announcer()), order).toBe(false);

      if (order === "modal first") {
        await rerender(<Layers flyoutOpen modalOpen={false} />);
        await settle(50);
        expect(isInert(flyout()), order).toBe(false);
        expect(isInert(skip()), order).toBe(true);
      } else {
        await rerender(<Layers flyoutOpen={false} modalOpen />);
        await settle(50);
        expect(isInert(modal()), order).toBe(false);
        expect(isInert(skip()), order).toBe(true);
      }
      await rerender(<Layers flyoutOpen={false} modalOpen={false} />);
      await settle(50);
      expect(document.querySelector("[inert]"), order).toBeNull();
      await unmount();
    }
  });

  it("an unmount while open gives everything back", async () => {
    const { unmount } = await mount(<Layers flyoutOpen modalOpen={false} />);
    await settle(50);
    expect(isInert(skip())).toBe(true);
    await unmount();
    expect(document.querySelector("[inert]")).toBeNull();
  });
});

describe("inertOutside", () => {
  it("keeps an element that was inert before, and a portal opened later is untouched", () => {
    document.body.innerHTML = `
      <div id="app"><a href="#x">Skip</a></div>
      <div id="own-inert" inert></div>
      <div data-base-ui-portal><div id="layer"></div></div>`;
    const release = inertOutside(document.getElementById("layer")!);
    const later = document.createElement("div");
    document.body.append(later);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(later.hasAttribute("inert")).toBe(false);
    release();
    release();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.getElementById("own-inert")!.hasAttribute("inert")).toBe(
      true,
    );
  });
});
