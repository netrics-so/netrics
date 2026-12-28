// @vitest-environment jsdom
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Drawer } from "../components/drawer";
import { Flyout } from "../components/flyout";
import { Modal } from "../components/modal";
import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import { afterFocusReturn } from "./final-focus";

afterEach(cleanup);

const byTestId = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const modal = () => document.querySelector('[role="dialog"]');

/** A button that opens a modal and gets the focus back when it closes. */
function Harness() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        data-testid="opener"
        ref={opener}
        onClick={() => setOpen(true)}
      >
        Open
      </button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Delete Stripe production?"
        returnFocusTo={opener}
        footer={
          <button
            type="button"
            data-testid="close"
            onClick={() => setOpen(false)}
          >
            Delete
          </button>
        }
      />
    </>
  );
}

describe("afterFocusReturn", () => {
  it("calls back at once when no layer is open", () => {
    const then = vi.fn();
    afterFocusReturn(then);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("calls back once the open modal has closed and given the focus back", async () => {
    await mount(<Harness />);
    await click(byTestId("opener"));
    await waitFor(() => modal() !== null);
    // Where the focus is when it calls back.
    const seen: (Element | null)[] = [];
    afterFocusReturn(() => seen.push(document.activeElement));
    await settle(20);
    expect(seen).toEqual([]);
    await press("Escape");
    await waitFor(() => seen.length > 0);
    expect(modal()).toBeNull();
    expect(seen).toEqual([byTestId("opener")]);
    await settle(20);
    expect(seen).toHaveLength(1);
  });

  it("does not wait for a layer that opens later", async () => {
    await mount(<Harness />);
    const then = vi.fn();
    afterFocusReturn(then);
    expect(then).toHaveBeenCalledTimes(1);
    await click(byTestId("opener"));
    await waitFor(() => modal() !== null);
    await settle(20);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("waits for every layer open at the call: a flyout and the modal over it", async () => {
    function Two() {
      const [flyout, setFlyout] = useState(true);
      const [question, setQuestion] = useState(true);
      return (
        <>
          <button type="button" data-testid="row">
            Row
          </button>
          <Flyout
            open={flyout}
            onOpenChange={setFlyout}
            title="Visitors"
            closeLabel="Close"
            footer={
              <button
                type="button"
                data-testid="close-flyout"
                onClick={() => setFlyout(false)}
              >
                Done
              </button>
            }
          >
            <p>Body</p>
          </Flyout>
          <Modal
            open={question}
            onOpenChange={setQuestion}
            title="Delete?"
            footer={
              <button
                type="button"
                data-testid="close-question"
                onClick={() => setQuestion(false)}
              >
                Delete
              </button>
            }
          />
        </>
      );
    }
    await mount(<Two />);
    await waitFor(
      () => document.querySelectorAll('[role="dialog"]').length === 2,
    );
    const then = vi.fn();
    afterFocusReturn(then);
    await click(byTestId("close-question"));
    await waitFor(
      () => document.querySelectorAll('[role="dialog"]').length === 1,
    );
    await settle(20);
    expect(then).not.toHaveBeenCalled();
    await click(byTestId("close-flyout"));
    await waitFor(() => then.mock.calls.length > 0);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it("calls back after a Drawer closes: no layer keeps its popup in the document once closed, so no owed wait is left hanging (#1404)", async () => {
    function WithDrawer() {
      const [open, setOpen] = useState(true);
      const opener = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button type="button" data-testid="menu" ref={opener}>
            Menu
          </button>
          <Drawer
            open={open}
            onOpenChange={setOpen}
            label="Navigation"
            returnFocusTo={opener}
          >
            <button
              type="button"
              data-testid="close-drawer"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </Drawer>
        </>
      );
    }
    await mount(<WithDrawer />);
    await waitFor(() => modal() !== null);
    const then = vi.fn();
    afterFocusReturn(then);
    await settle(20);
    expect(then).not.toHaveBeenCalled();
    await click(byTestId("close-drawer"));
    await waitFor(() => then.mock.calls.length > 0);
    expect(modal()).toBeNull();
  });

  it("calls back when the layer goes with the page while open", async () => {
    const view = await mount(<Harness />);
    await click(byTestId("opener"));
    await waitFor(() => modal() !== null);
    const then = vi.fn();
    afterFocusReturn(then);
    await view.unmount();
    await settle(20);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("never calls back while the layer stays open, and a cancelled wait never does", async () => {
    await mount(<Harness />);
    await click(byTestId("opener"));
    await waitFor(() => modal() !== null);
    const kept = vi.fn();
    const cancelled = vi.fn();
    afterFocusReturn(kept);
    const cancel = afterFocusReturn(cancelled);
    await settle(50);
    expect(kept).not.toHaveBeenCalled();
    cancel();
    await click(byTestId("close"));
    await waitFor(() => kept.mock.calls.length > 0);
    expect(cancelled).not.toHaveBeenCalled();
  });
});
