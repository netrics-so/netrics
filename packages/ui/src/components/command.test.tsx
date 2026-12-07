// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import {
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMore,
  CommandNote,
} from "./command";

beforeAll(() => {
  // cmdk measures its list and scrolls the selected row into view.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(cleanup);

function Palette({
  onSelect = () => {},
  onOpenChange = () => {},
}: {
  onSelect?: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("a");
  const rows = ["a", "b", "c"].filter((row) => row.includes(query));
  return (
    <CommandDialog
      open
      onOpenChange={onOpenChange}
      title="Search"
      label="Search or jump to"
      value={value}
      onValueChange={setValue}
      data-testid="palette"
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search…"
        closeLabel="Close"
        closeKey="esc"
        onClose={() => onOpenChange(false)}
      />
      <CommandList>
        {rows.length > 0 ? (
          <CommandGroup heading="Go to">
            {rows.map((row) => (
              <CommandItem
                key={row}
                value={row}
                icon="dashboard"
                hint={`hint ${row}`}
                onSelect={() => onSelect(row)}
              >
                {`Row ${row}`}
              </CommandItem>
            ))}
            <CommandMore>2 more</CommandMore>
          </CommandGroup>
        ) : (
          <CommandEmpty>Nothing found.</CommandEmpty>
        )}
      </CommandList>
      <CommandNote>Some could not be loaded.</CommandNote>
      <CommandFooter
        hints={[
          ["↑↓", "move"],
          ["↵", "open"],
        ]}
      />
    </CommandDialog>
  );
}

const input = () =>
  document.querySelector<HTMLInputElement>('[data-slot="command-input"]')!;
const options = () => [...document.querySelectorAll('[role="option"]')];
const selected = () =>
  document.querySelector('[role="option"][aria-selected="true"]');

async function type(text: string) {
  const field = input();
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(field, text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
}

describe("CommandDialog", () => {
  it("is a dialog named by its title, with a combobox field focused", async () => {
    await mount(<Palette />);
    await settle(10);
    const dialog = document.querySelector('[data-testid="palette"]')!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    const title = document.getElementById(
      dialog.getAttribute("aria-labelledby")!,
    );
    expect(title?.textContent).toBe("Search");
    expect(input().getAttribute("role")).toBe("combobox");
    expect(document.activeElement).toBe(input());
    // cmdk's hidden label names the field.
    const label = document.querySelector(`label[for="${input().id}"]`);
    expect(label?.textContent).toBe("Search or jump to");
  });

  it("shows rows with their icon, label and hint, the selected one marked", async () => {
    await mount(<Palette />);
    expect(options().map((option) => option.textContent)).toEqual([
      "Row ahint a",
      "Row bhint b",
      "Row chint c",
    ]);
    expect(selected()?.textContent).toBe("Row ahint a");
    expect(
      options()[0]!.querySelector('[data-slot="command-item-label"]')
        ?.className,
    ).toContain("truncate");
    // The group is named by its heading.
    const group = document.querySelector('[role="group"]')!;
    expect(
      document.getElementById(group.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("Go to");
  });

  it("moves with the arrow keys, wrapping, and runs the row on Enter", async () => {
    const onSelect = vi.fn();
    await mount(<Palette onSelect={onSelect} />);
    await press("ArrowDown", {}, input());
    expect(selected()?.textContent).toContain("Row b");
    await press("ArrowUp", {}, input());
    await press("ArrowUp", {}, input());
    expect(selected()?.textContent).toContain("Row c");
    await press("Enter", {}, input());
    expect(onSelect).toHaveBeenCalledWith("c");
  });

  it("keeps Ctrl+K and Ctrl+P for the app (no vim bindings)", async () => {
    await mount(<Palette />);
    await press("j", { ctrlKey: true }, input());
    await press("n", { ctrlKey: true }, input());
    expect(selected()?.textContent).toContain("Row a");
  });

  it("does not filter itself: the caller's rows are shown", async () => {
    await mount(<Palette />);
    await type("b");
    expect(input().value).toBe("b");
    expect(options().map((option) => option.textContent)).toEqual([
      "Row bhint b",
    ]);
    await type("zzz");
    expect(options()).toEqual([]);
    expect(document.body.textContent).toContain("Nothing found.");
  });

  it("closes from its close control and on Escape", async () => {
    const onOpenChange = vi.fn();
    await mount(<Palette onOpenChange={onOpenChange} />);
    const close = document.querySelector<HTMLButtonElement>(
      '[data-slot="command-close"]',
    )!;
    // Named by its content: the hidden label, then the key it shows.
    expect(close.hasAttribute("aria-label")).toBe(false);
    expect(close.textContent).toBe("Closeesc");
    await click(close);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    onOpenChange.mockClear();
    await press("Escape", {}, input());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps its keys from the page behind", async () => {
    const onPage = vi.fn();
    window.addEventListener("keydown", onPage);
    try {
      await mount(<Palette />);
      await press("s", { metaKey: true }, input());
      expect(onPage).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", onPage);
    }
  });

  it("has the note and the footer's key hints", async () => {
    await mount(<Palette />);
    expect(
      document.querySelector('[data-slot="command-note"]')?.textContent,
    ).toBe("Some could not be loaded.");
    const footer = document.querySelector('[data-slot="command-footer"]')!;
    expect(
      [...footer.querySelectorAll("kbd")].map((key) => key.textContent),
    ).toEqual(["↑↓", "↵"]);
    expect(footer.textContent).toBe("↑↓move↵open");
  });
});
