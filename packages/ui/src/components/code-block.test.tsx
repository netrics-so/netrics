// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "react";

import { cleanup, click, mount, settle } from "../test/dom";

import { CodeBlock } from "./code-block";

const CODE = '{\n  "id": "evt_1",\n  "amount": 1200\n}';

function setClipboard(writeText: ((text: string) => Promise<void>) | null) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

afterEach(async () => {
  await cleanup();
  vi.useRealTimers();
  setClipboard(null);
});

/** The only button by role (the copy button; its name changes). */
function copyButton() {
  const buttons = [
    ...document.querySelectorAll<HTMLElement>('button, [role="button"]'),
  ];
  expect(buttons).toHaveLength(1);
  return buttons[0]!;
}

/** The region named `name`. */
function region(name: string) {
  const found = document.querySelector<HTMLElement>(
    `[role="region"][aria-label="${name}"]`,
  );
  expect(found, name).not.toBeNull();
  return found!;
}

/** What the polite live region announces. */
function liveText() {
  return document.querySelector('[aria-live="polite"]')?.textContent ?? "";
}

describe("CodeBlock", () => {
  it("the copy button writes the code to the clipboard and shows copiedLabel", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    const onCopy = vi.fn();
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
        onCopy={onCopy}
      />,
    );
    expect(copyButton().textContent).toBe("Copy");
    expect(liveText()).toBe("");
    await click(copyButton());
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(copyButton().textContent).toBe("Copied");
    expect(liveText()).toBe("Copied");
  });

  it("goes back to copyLabel after a short time", async () => {
    // Advancing with real time too, so the DOM helpers' own waits end.
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    setClipboard(() => Promise.resolve());
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
      />,
    );
    await click(copyButton());
    expect(copyButton().textContent).toBe("Copied");
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(copyButton().textContent).toBe("Copied");
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(copyButton().textContent).toBe("Copy");
    expect(liveText()).toBe("");
  });

  it("describes the copy button by the block's label", async () => {
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
      />,
    );
    const describedBy = copyButton().getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toBe("Event");
  });

  it("does not claim copied when the clipboard refuses or is missing, and says so", async () => {
    setClipboard(() => Promise.reject(new Error("denied")));
    const onCopy = vi.fn();
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
        onCopy={onCopy}
      />,
    );
    await click(copyButton());
    await settle();
    expect(copyButton().textContent).toBe("Copy");
    expect(onCopy).not.toHaveBeenCalled();
    expect(liveText()).toBe("Could not copy");

    setClipboard(null);
    await click(copyButton());
    await settle();
    expect(copyButton().textContent).toBe("Copy");
    expect(liveText()).toBe("Could not copy");
  });

  it("the pre is a focusable region named by label, a 2,000-character line keeps overflow-x on the pre", async () => {
    const line = `{"data":"${"x".repeat(2000)}"}`;
    await mount(
      <CodeBlock
        code={line}
        label="Public key"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
      />,
    );
    const pre = region("Public key");
    expect(pre.tagName).toBe("PRE");
    expect(pre.tabIndex).toBe(0);
    expect(pre.querySelector("code")?.textContent).toBe(line);
    expect(pre.className).toMatch(/\boverflow-auto\b/);
    expect(pre.className).toMatch(/\bwhitespace-pre\b/);
    // The block itself never grows past its container.
    const root = pre.closest('[data-slot="code-block"]')!;
    expect(root.className).toMatch(/\bmin-w-0\b/);
    expect(root.className).toMatch(/\bmax-w-full\b/);
  });

  it("lets a long label wrap instead of cutting it", async () => {
    await mount(
      <CodeBlock
        code="a"
        label="Ereignis"
        copyLabel="Kopieren"
        copiedLabel="Kopiert"
        copyFailedLabel="Nicht kopiert"
      />,
    );
    const id = copyButton().getAttribute("aria-describedby")!;
    const label = document.getElementById(id)!;
    expect(label.className).toMatch(/\bbreak-words\b/);
    expect(label.className).not.toMatch(/\btruncate\b/);
  });

  it("limits its height as asked", async () => {
    await mount(
      <>
        <CodeBlock
          code="a"
          label="A"
          copyLabel="Copy"
          copiedLabel="Copied"
          copyFailedLabel="Could not copy"
          maxHeight="small"
        />
        <CodeBlock
          code="b"
          label="B"
          copyLabel="Copy"
          copiedLabel="Copied"
          copyFailedLabel="Could not copy"
          maxHeight="none"
        />
      </>,
    );
    const [small, none] = [region("A"), region("B")];
    expect(small!.className).toMatch(/\bmax-h-48\b/);
    expect(none!.className).not.toMatch(/\bmax-h-/);
  });

  it("the copy button is a 44 px touch target on phones, in the head row (#1179)", async () => {
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        copyFailedLabel="Could not copy"
      />,
    );
    const button = copyButton();
    expect(button.className.split(/\s+/)).toContain("max-phone:min-h-11");
    // Beside the label, before the code: never over its first line.
    const pre = document.querySelector('[data-slot="code-block-pre"]')!;
    expect(pre.contains(button)).toBe(false);
    expect(
      button.compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
