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

function copyButton() {
  return document.querySelector<HTMLButtonElement>(
    '[data-slot="code-block"] button',
  )!;
}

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

  it("does not claim copied when the clipboard refuses or is missing", async () => {
    setClipboard(() => Promise.reject(new Error("denied")));
    const onCopy = vi.fn();
    await mount(
      <CodeBlock
        code={CODE}
        label="Event"
        copyLabel="Copy"
        copiedLabel="Copied"
        onCopy={onCopy}
      />,
    );
    await click(copyButton());
    await settle();
    expect(copyButton().textContent).toBe("Copy");
    expect(onCopy).not.toHaveBeenCalled();

    setClipboard(null);
    await click(copyButton());
    await settle();
    expect(copyButton().textContent).toBe("Copy");
    expect(liveText()).toBe("");
  });

  it("the pre is a focusable region named by label, a 2,000-character line keeps overflow-x on the pre", async () => {
    const line = `{"data":"${"x".repeat(2000)}"}`;
    await mount(
      <CodeBlock
        code={line}
        label="Public key"
        copyLabel="Copy"
        copiedLabel="Copied"
      />,
    );
    const pre = document.querySelector("pre")!;
    expect(pre.getAttribute("role")).toBe("region");
    expect(pre.getAttribute("aria-label")).toBe("Public key");
    expect(pre.tabIndex).toBe(0);
    expect(pre.querySelector("code")?.textContent).toBe(line);
    expect(pre.className).toMatch(/\boverflow-auto\b/);
    expect(pre.className).toMatch(/\bwhitespace-pre\b/);
    // The block itself never grows past its container.
    const root = document.querySelector('[data-slot="code-block"]')!;
    expect(root.className).toMatch(/\bmin-w-0\b/);
    expect(root.className).toMatch(/\bmax-w-full\b/);
  });

  it("limits its height as asked", async () => {
    await mount(
      <>
        <CodeBlock
          code="a"
          label="A"
          copyLabel="Copy"
          copiedLabel="Copied"
          maxHeight="small"
        />
        <CodeBlock
          code="b"
          label="B"
          copyLabel="Copy"
          copiedLabel="Copied"
          maxHeight="none"
        />
      </>,
    );
    const [small, none] = [...document.querySelectorAll("pre")];
    expect(small!.className).toMatch(/\bmax-h-48\b/);
    expect(none!.className).not.toMatch(/\bmax-h-/);
  });
});
