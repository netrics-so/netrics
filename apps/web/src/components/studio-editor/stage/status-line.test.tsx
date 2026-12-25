// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";

import { buttonNamed, click, descriptions } from "../rail/test-dom";
import { CanvasLine, ClipboardGroup, StatusLine } from "./status-line";

// The lines around the canvas box (web UI redesign, stage 5, Task 11;
// spec "The picture" and "Status line"; the clipboard bar's case of
// canvas-extras.test.tsx, rewritten on roles).

const notes: DashboardWidget = {
  type: "text",
  id: "00000000-0000-4000-8000-000000000021",
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: "Notes",
  text: "Hello",
  options: { size: "body", align: "start" },
};

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  document.body.innerHTML = "";
});

const group = () => document.querySelector<HTMLElement>('[role="group"]')!;
const reason = (name: string) => {
  const button = buttonNamed(name)!;
  return button.getAttribute("aria-disabled") === "true"
    ? descriptions(button).join(" ")
    : null;
};

describe("the clipboard group", () => {
  it("each clipboard button's reason", async () => {
    view = await mountI18n(
      <ClipboardGroup
        selected={null}
        clipboard={null}
        primary
        onCopy={() => undefined}
        onPaste={() => undefined}
        onDuplicate={() => undefined}
      />,
    );
    expect(group().getAttribute("aria-label")).toBe("Widget");
    expect(reason("Copy widget")).toBe("Select a widget first.");
    expect(reason("Duplicate widget")).toBe("Select a widget first.");
    expect(reason("Paste widget")).toBe("Nothing copied yet.");
    await view.unmount();

    view = await mountI18n(
      <ClipboardGroup
        selected={notes}
        clipboard={notes}
        primary={false}
        onCopy={() => undefined}
        onPaste={() => undefined}
        onDuplicate={() => undefined}
      />,
    );
    for (const name of ["Copy widget", "Paste widget", "Duplicate widget"])
      expect(reason(name)).toBe("Widgets are added in the primary format.");
  });

  it("runs each when it applies, with its shortcut, paste naming the copy", async () => {
    const copy = vi.fn();
    const paste = vi.fn();
    const duplicate = vi.fn();
    view = await mountI18n(
      <ClipboardGroup
        selected={notes}
        clipboard={notes}
        primary
        onCopy={copy}
        onPaste={paste}
        onDuplicate={duplicate}
      />,
    );
    expect(reason("Copy widget")).toBeNull();
    expect(reason("Duplicate widget")).toBeNull();
    const pasteButton = buttonNamed("Paste Notes (text)")!;
    expect(pasteButton.getAttribute("aria-keyshortcuts")).toBe(
      "Control+V Meta+V",
    );
    expect(
      buttonNamed("Duplicate widget")!.getAttribute("aria-keyshortcuts"),
    ).toBe("Control+D Meta+D");
    await click(buttonNamed("Copy widget")!);
    await click(pasteButton);
    await click(buttonNamed("Duplicate widget")!);
    expect([copy, paste, duplicate].map((fn) => fn.mock.calls.length)).toEqual([
      1, 1, 1,
    ]);
  });

  it("a disabled button runs nothing and keeps its element", async () => {
    const copy = vi.fn();
    view = await mountI18n(
      <ClipboardGroup
        selected={null}
        clipboard={null}
        primary
        onCopy={copy}
        onPaste={() => undefined}
        onDuplicate={() => undefined}
      />,
    );
    const button = buttonNamed("Copy widget")!;
    await click(button);
    expect(copy).not.toHaveBeenCalled();
    expect(button.hasAttribute("disabled")).toBe(false);
  });
});

describe("the lines around the canvas", () => {
  it("says the slide, and only what needs a look", async () => {
    view = await mountI18n(
      <CanvasLine number={3} name="Sales" hasProblems={false} cutOff={0} />,
    );
    expect(document.body.textContent).toBe("Slide 3 · Sales");
    await view.unmount();
    view = await mountI18n(
      <CanvasLine number={1} name={null} hasProblems cutOff={2} />,
    );
    const chips = [
      ...document.querySelectorAll('[data-slot="status-chip"]'),
    ].map((chip) => [chip.getAttribute("data-tone"), chip.textContent]);
    expect(chips).toEqual([
      ["warning", "Check"],
      ["warning", "2 cut off"],
    ]);
    expect(document.body.textContent).toContain("Slide 1");
  });

  it("keeps one row: the theme gives way, the clipboard group never wraps", async () => {
    view = await mountI18n(
      <StatusLine
        themeName="A very long custom theme name"
        accent="#3b82f6"
        showHeader
      >
        <button type="button">Copy</button>
      </StatusLine>,
    );
    const line = document.querySelector<HTMLElement>("div")!
      .firstElementChild as HTMLElement;
    const classes = line.className.split(" ");
    expect(classes).toContain("whitespace-nowrap");
    expect(classes).not.toContain("flex-wrap");
    // The clipboard group and the header never shrink; the theme does.
    const [look, header, clipboard] = [...line.children] as HTMLElement[];
    expect(look!.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-0", "flex-1"]),
    );
    expect(header!.className.split(" ")).toContain("shrink-0");
    expect(clipboard!.className.split(" ")).toContain("shrink-0");
  });

  it("says the theme, its accent and the header, in both languages", async () => {
    view = await mountI18n(
      <StatusLine themeName="Midnight" accent="#3b82f6" showHeader />,
    );
    expect(document.body.textContent).toBe("Midnight·accent #3b82f6Header on");
    const swatch = document.querySelector<HTMLElement>(
      '[data-slot="accent-swatch"]',
    )!;
    expect(swatch.style.background).toBe("rgb(59, 130, 246)");
    await view.unmount();
    view = await mountI18n(
      <StatusLine themeName="Paper" accent="#000000" showHeader={false} />,
      "de",
    );
    expect(document.body.textContent).toBe("Paper·Akzent #000000Kopfzeile aus");
  });
});
