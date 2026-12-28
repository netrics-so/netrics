// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { pendingEdits } from "@/lib/studio-pending";

import {
  ConfirmDialog,
  answerSlot,
  typedNameMatches,
  useConfirmation,
  type Question,
} from "./confirm-dialog";

const question: Question = {
  title: "Delete dashboard “Sales”?",
  confirm: "Delete",
  cancel: "Cancel",
};

let mounted: { unmount(): Promise<void> }[] = [];
afterEach(async () => {
  for (const m of mounted) await m.unmount();
  mounted = [];
  document.body.innerHTML = "";
});

async function render(
  value: Question,
  handlers: { onConfirm?: () => void; onCancel?: () => void } = {},
) {
  mounted.push(
    await mountI18n(
      <ConfirmDialog
        question={value}
        onConfirm={handlers.onConfirm ?? (() => {})}
        onCancel={handlers.onCancel ?? (() => {})}
      />,
    ),
  );
  // The dialog renders in a portal: the open one in the document.
  return document.querySelector<HTMLElement>('[data-slot="modal"]')!;
}

const button = (dialog: HTMLElement, name: string) =>
  [...dialog.querySelectorAll("button")].find((b) => b.textContent === name)!;

// The app's own confirmation (#798), in place of window.confirm, on the
// Modal of @netrics/ui (ADR 0033).
describe("ConfirmDialog", () => {
  it("is a dialog named by its title, with both answers", async () => {
    const dialog = await render(question);
    expect(dialog.getAttribute("role")).toBe("dialog");
    const title = document.getElementById(
      dialog.getAttribute("aria-labelledby")!,
    );
    expect(title?.tagName).toBe("H2");
    expect(title?.textContent).toBe("Delete dashboard “Sales”?");
    expect(dialog.hasAttribute("aria-describedby")).toBe(false);
    expect(button(dialog, "Delete").dataset.variant).toBe("primary");
    expect(button(dialog, "Cancel").dataset.variant).toBe("secondary");
    // No form of its own: it may be rendered inside one.
    expect(dialog.querySelector("form")).toBeNull();
  });

  it("describes itself with the text when there is one", async () => {
    const dialog = await render({
      ...question,
      text: "Its slides go with it.",
    });
    expect(
      document.getElementById(dialog.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Its slides go with it.");
  });

  it("marks a destructive answer as dangerous, not as the primary action", async () => {
    const dialog = await render({ ...question, destructive: true });
    expect(dialog.getAttribute("role")).toBe("alertdialog");
    expect(button(dialog, "Delete").dataset.variant).toBe("danger");
    expect(dialog.querySelector('[data-variant="primary"]')).toBeNull();
  });

  it("keeps confirm disabled until the name is typed", async () => {
    const dialog = await render({
      ...question,
      destructive: true,
      typeToConfirm: { expected: "Acme", label: "Type “Acme” to confirm" },
    });
    const label = [...dialog.querySelectorAll("label")].find(
      (l) => l.textContent === "Type “Acme” to confirm",
    )!;
    const input = dialog.querySelector("input")!;
    expect(label.htmlFor).toBe(input.id);
    expect(input.type).toBe("text");
    expect(button(dialog, "Delete").disabled).toBe(true);
    // Cancel stays available.
    expect(button(dialog, "Cancel").disabled).toBe(false);
  });

  it("shows its details and keeps confirm disabled until the statement is ticked", async () => {
    const confirmed = vi.fn();
    const dialog = await render(
      {
        title: "Does this request only read data?",
        text: "Confirm it before it is sent.",
        details: <pre data-testid="details">POST /query</pre>,
        acknowledge: "This request only reads data.",
        confirm: "Send the test",
        cancel: "Cancel",
      },
      { onConfirm: confirmed },
    );
    expect(dialog.querySelector('[data-testid="details"]')?.textContent).toBe(
      "POST /query",
    );
    // It opens on Cancel: Enter right away never sends.
    expect(document.activeElement).toBe(button(dialog, "Cancel"));
    const send = button(dialog, "Send the test");
    expect(send.disabled).toBe(true);
    const box = dialog.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(
      document.getElementById(box.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("This request only reads data.");
    await act(async () => box.click());
    expect(send.disabled).toBe(false);
    await act(async () => send.click());
    expect(confirmed).toHaveBeenCalledTimes(1);
  });

  it("starts in the name field, else on cancel when destructive, else on confirm", async () => {
    let dialog = await render({
      ...question,
      destructive: true,
      typeToConfirm: { expected: "Acme", label: "Name" },
    });
    expect(document.activeElement).toBe(dialog.querySelector("input"));
    await mounted.pop()!.unmount();
    dialog = await render({ ...question, destructive: true });
    expect(document.activeElement).toBe(button(dialog, "Cancel"));
    await mounted.pop()!.unmount();
    dialog = await render(question);
    expect(document.activeElement).toBe(button(dialog, "Delete"));
  });

  it("confirms with Enter in the name field only once the name matches", async () => {
    const onConfirm = vi.fn();
    const dialog = await render(
      {
        ...question,
        destructive: true,
        typeToConfirm: { expected: "Acme", label: "Name" },
      },
      { onConfirm },
    );
    const input = dialog.querySelector("input")!;
    const enter = () =>
      act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
    await enter();
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(input, "Acme");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button(dialog, "Delete").disabled).toBe(false);
    // The Enter that ends an input method's composition confirms nothing.
    for (const init of [{ isComposing: true }, { keyCode: 229 }])
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            ...init,
          }),
        );
      });
    expect(onConfirm).not.toHaveBeenCalled();
    await enter();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("answers cancel on Escape", async () => {
    const onCancel = vi.fn();
    await render({ ...question, destructive: true }, { onCancel });
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("keeps the page's shortcuts from acting behind it", async () => {
    const shortcut = vi.fn();
    window.addEventListener("keydown", shortcut);
    window.addEventListener("paste", shortcut);
    try {
      const dialog = await render({ ...question, destructive: true });
      const cancel = button(dialog, "Cancel");
      const save = new KeyboardEvent("keydown", {
        key: "s",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      cancel.dispatchEvent(save);
      cancel.dispatchEvent(new Event("paste", { bubbles: true }));
      expect(shortcut).not.toHaveBeenCalled();
      // Only stopped: the browser's own handling is untouched.
      expect(save.defaultPrevented).toBe(false);
    } finally {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("paste", shortcut);
    }
  });
});

describe("useConfirmation", () => {
  it("settles with the answer and closes the dialog", async () => {
    let ask: ((q: Question) => Promise<boolean>) | null = null;
    function Asker() {
      const confirmation = useConfirmation();
      ask = confirmation.ask;
      return <>{confirmation.dialog}</>;
    }
    mounted.push(await mountI18n(<Asker />));
    let answer: Promise<boolean> | null = null;
    await act(async () => {
      answer = ask!({ ...question, destructive: true });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    await act(async () => button(dialog, "Delete").click());
    expect(await answer!).toBe(true);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(document.querySelector('[data-slot="modal"]')).toBeNull();
  });
});

describe("useConfirmation: where the focus goes back", () => {
  it("a question asked by a press that left the button unfocused (Safari, Firefox on macOS) gives the focus back to that button", async () => {
    let ask: ((q: Question) => Promise<boolean>) | null = null;
    function Asker() {
      const confirmation = useConfirmation();
      ask = confirmation.ask;
      return (
        <>
          <button type="button" onClick={() => void ask!(question)}>
            Hide this review
          </button>
          {confirmation.dialog}
        </>
      );
    }
    mounted.push(await mountI18n(<Asker />));
    const hide = [...document.querySelectorAll("button")].find(
      (entry) => entry.textContent === "Hide this review",
    )!;
    // As those browsers press a button: the events, but no focus on it.
    expect(document.activeElement).toBe(document.body);
    await act(async () => {
      hide.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
      hide.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(document.activeElement).not.toBe(hide);
    const dialog = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    await act(async () => {
      button(dialog, "Cancel").click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(document.activeElement).toBe(hide);
  });

  it("a keyboard press, which focuses the button, still gives it back there", async () => {
    let ask: ((q: Question) => Promise<boolean>) | null = null;
    function Asker() {
      const confirmation = useConfirmation();
      ask = confirmation.ask;
      return (
        <>
          <button type="button" onClick={() => void ask!(question)}>
            Hide this review
          </button>
          <button type="button">Other</button>
          {confirmation.dialog}
        </>
      );
    }
    mounted.push(await mountI18n(<Asker />));
    const [hide, other] = [...document.querySelectorAll("button")];
    // An earlier press elsewhere is not the asker.
    await act(async () => {
      other!.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
    });
    await act(async () => {
      hide!.focus();
      hide!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    await act(async () => {
      button(dialog, "Cancel").click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(document.activeElement).toBe(hide);
  });
});

describe("typedNameMatches", () => {
  it.each([
    ["Acme", "Acme", true],
    ["  Acme ", "Acme", true],
    ["Acme", " Acme ", true],
    ["acme", "Acme", false],
    ["Acm", "Acme", false],
    ["Acme Inc", "Acme", false],
    ["", "Acme", false],
    // Nothing to type never confirms.
    ["", "", false],
    [" ", " ", false],
  ])("%j for %j is %s", (typed, expected, matches) => {
    expect(typedNameMatches(typed, expected)).toBe(matches);
  });
});

describe("the answer a question owes (#1022)", () => {
  const asked = (slot: ReturnType<typeof answerSlot>) =>
    new Promise<boolean>((resolve) => slot.open(resolve));

  it("answers an open question with no when its owner goes", async () => {
    const slot = answerSlot();
    const pending = pendingEdits();
    // A rows check waiting for the question counts as a pending edit…
    const question = pending.track(asked(slot));
    expect(pending.count).toBe(1);
    // …until the dialog's owner unmounts: then it is a "no", not forever.
    slot.cancel();
    expect(await question).toBe(false);
    expect(pending.count).toBe(0);
  });

  it("answers the first of two questions with no, the second as answered", async () => {
    const slot = answerSlot();
    let token = 0;
    const first = asked(slot);
    const second = new Promise<boolean>(
      (resolve) => (token = slot.open(resolve)),
    );
    expect(await first).toBe(false);
    expect(slot.answer(token, true)).toBe(true);
    expect(await second).toBe(true);
    // Answered once: a later cancel or answer changes nothing.
    slot.cancel();
    expect(slot.answer(token, false)).toBe(false);
  });

  it("lets a stale dialog neither answer nor close the newer question", async () => {
    const slot = answerSlot();
    let a = 0;
    let b = 0;
    let bAnswer: boolean | undefined;
    const first = new Promise<boolean>((resolve) => (a = slot.open(resolve)));
    const second = new Promise<boolean>((resolve) => (b = slot.open(resolve)));
    void second.then((confirmed) => (bAnswer = confirmed));
    // A's confirm, clicked while A is still on screen: no answer for B.
    expect(slot.answer(a, true)).toBe(false);
    expect(await first).toBe(false);
    await Promise.resolve();
    expect(bAnswer).toBeUndefined();
    // B is still open: its own dialog answers it.
    expect(slot.answer(b, true)).toBe(true);
    expect(await second).toBe(true);
  });
});
