// @vitest-environment jsdom
import { createRef, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import { Modal, type ModalProps } from "./modal";
import { Verbatim } from "./verbatim";

afterEach(cleanup);

function props(overrides: Partial<ModalProps> = {}): ModalProps {
  return {
    open: true,
    onOpenChange: () => {},
    title: "Delete Stripe production?",
    footer: (
      <>
        <button type="button">Cancel</button>
        <button type="button">Delete source</button>
      </>
    ),
    ...overrides,
  };
}

const popup = () => document.querySelector<HTMLElement>('[data-slot="modal"]');

describe("Modal", () => {
  it("is a dialog named by its title and described by its description", async () => {
    await mount(
      <Modal
        {...props({
          description: "4 dashboards use this source.",
        })}
      />,
    );
    const dialog = popup()!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    const title = document.getElementById(
      dialog.getAttribute("aria-labelledby")!,
    );
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Delete Stripe production?");
    const description = document.getElementById(
      dialog.getAttribute("aria-describedby")!,
    );
    expect(description?.textContent).toBe("4 dashboards use this source.");
  });

  it("takes a title with a Verbatim: the name is never hyphenated, and still names the dialog", async () => {
    await mount(
      <Modal
        {...props({
          title: (
            <>
              Delete <Verbatim>Marketing-Analytics</Verbatim>?
            </>
          ),
        })}
      />,
    );
    const title = document.getElementById(
      popup()!.getAttribute("aria-labelledby")!,
    )!;
    expect(title.textContent).toBe("Delete Marketing-Analytics?");
    expect(title.querySelector(".hyphens-none")?.textContent).toBe(
      "Marketing-Analytics",
    );
  });

  it("holds a description with block content in a div, still describing the dialog", async () => {
    await mount(
      <Modal
        {...props({
          description: (
            <ul>
              <li>Sales board</li>
              <li>Office TV</li>
            </ul>
          ),
        })}
      />,
    );
    const dialog = popup()!;
    const description = document.getElementById(
      dialog.getAttribute("aria-describedby")!,
    )!;
    expect(description.tagName).toBe("DIV");
    expect(description.querySelectorAll("li")).toHaveLength(2);
    // No list inside a paragraph anywhere in the dialog.
    expect(dialog.querySelector("p ul")).toBeNull();
  });

  it("is an alert dialog when it is about something dangerous", async () => {
    await mount(<Modal {...props({ tone: "danger", icon: "trash" })} />);
    const dialog = popup()!;
    expect(dialog.getAttribute("role")).toBe("alertdialog");
    expect(dialog.dataset.tone).toBe("danger");
    // The icon badge is decoration.
    const badge = dialog.querySelector('[data-slot="modal-icon"]');
    expect(badge?.getAttribute("aria-hidden")).toBe("true");
    expect(badge?.querySelector("svg")).not.toBeNull();
  });

  it("has no description reference without a description", async () => {
    await mount(<Modal {...props()} />);
    expect(popup()!.hasAttribute("aria-describedby")).toBe(false);
  });

  it("renders its body and the footer's buttons", async () => {
    await mount(
      <Modal {...props()}>
        <p>Synced history is removed.</p>
      </Modal>,
    );
    const dialog = popup()!;
    expect(dialog.textContent).toContain("Synced history is removed.");
    const footer = dialog.querySelector('[data-slot="modal-footer"]')!;
    expect(
      [...footer.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["Cancel", "Delete source"]);
  });

  it("starts on the element it is told to start on", async () => {
    const cancel = createRef<HTMLButtonElement>();
    await mount(
      <Modal
        {...props({
          initialFocus: cancel,
          footer: (
            <>
              <button type="button" ref={cancel}>
                Cancel
              </button>
              <button type="button">Delete</button>
            </>
          ),
        })}
      />,
    );
    await settle(20);
    expect(document.activeElement).toBe(cancel.current);
  });

  it("asks to close on Escape", async () => {
    const onOpenChange = vi.fn();
    await mount(<Modal {...props({ onOpenChange })} />);
    await settle(20);
    await press("Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps keys and the clipboard away from the page's shortcuts", async () => {
    const shortcut = vi.fn();
    window.addEventListener("keydown", shortcut);
    window.addEventListener("keyup", shortcut);
    window.addEventListener("paste", shortcut);
    try {
      await mount(
        <Modal {...props()}>
          <input aria-label="Name" />
        </Modal>,
      );
      const input = popup()!.querySelector("input")!;
      input.focus();
      const save = await press("s", { metaKey: true }, input);
      input.dispatchEvent(
        new KeyboardEvent("keyup", { key: "s", bubbles: true }),
      );
      input.dispatchEvent(new Event("paste", { bubbles: true }));
      expect(shortcut).not.toHaveBeenCalled();
      // Stopped, not prevented: typing, pasting and the browser's own
      // shortcuts still work.
      expect(save.defaultPrevented).toBe(false);
    } finally {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("keyup", shortcut);
      window.removeEventListener("paste", shortcut);
    }
  });

  it("closes only the top one of two open modals on Escape", async () => {
    const closed: string[] = [];
    function Two() {
      const [first, setFirst] = useState(true);
      const [second, setSecond] = useState(false);
      return (
        <>
          <Modal
            {...props({ title: "First" })}
            open={first}
            onOpenChange={(open) => {
              if (!open) closed.push("first");
              setFirst(open);
            }}
            footer={
              <button type="button" onClick={() => setSecond(true)}>
                Open second
              </button>
            }
          />
          <Modal
            {...props({ title: "Second" })}
            open={second}
            onOpenChange={(open) => {
              if (!open) closed.push("second");
              setSecond(open);
            }}
          />
        </>
      );
    }
    await mount(<Two />);
    await click(
      [...document.querySelectorAll("button")].find(
        (b) => b.textContent === "Open second",
      )!,
    );
    await settle(20);
    await press("Escape");
    expect(closed).toEqual(["second"]);
    await settle(20);
    await press("Escape");
    expect(closed).toEqual(["second", "first"]);
  });
});

describe("Modal gives the focus back", () => {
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
        <Modal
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
  const layer = () => document.querySelector('[data-slot="modal"]');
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
