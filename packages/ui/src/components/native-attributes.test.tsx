// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { CommandDialog, CommandItem, CommandList } from "./command";
import { Drawer } from "./drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Field } from "./field";
import { Flyout } from "./flyout";
import { Input } from "./input";
import { Modal } from "./modal";
import { Page } from "./page";
import { PageAction } from "./page-header";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { PopoverItem } from "./popover-list";
import { RadioGroup } from "./radio-group";
import { Section } from "./section";
import { SegmentedControl } from "./segmented-control";
import { Select } from "./select";

/*
 * README "Rules": every component passes `data-*`, `aria-*` and `id` to
 * its interactive element, or its root when it has none. One test per
 * family: the attributes given reach the element that should carry them.
 */

beforeAll(() => {
  // cmdk measures its list; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(cleanup);

const OPTIONS = [
  { value: "a", label: "Hourly" },
  { value: "b", label: "Daily" },
];
const noop = () => {};

/** The element with test id `id`, which must also carry `slot`. */
function byTestId(id: string, slot: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  expect(element, id).not.toBeNull();
  expect(element!.getAttribute("data-slot")).toBe(slot);
  return element!;
}

describe("form controls pass native attributes on", () => {
  it("Select: to its trigger", async () => {
    await mount(
      <Select
        options={OPTIONS}
        value="a"
        onValueChange={noop}
        aria-label="Interval"
        data-testid="interval"
        data-row="3"
      />,
    );
    const trigger = byTestId("interval", "select-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("Interval");
    expect(trigger.getAttribute("data-row")).toBe("3");
  });

  it("RadioGroup and SegmentedControl: to the radiogroup, keeping their own description", async () => {
    await mount(
      <>
        <p id="note">Applies to new syncs.</p>
        <RadioGroup
          label="Interval"
          options={OPTIONS}
          defaultValue="a"
          help="How often."
          data-testid="radios"
          aria-describedby="note"
          aria-required="true"
        />
        <SegmentedControl
          label="View"
          options={OPTIONS}
          defaultValue="a"
          data-testid="segments"
          aria-describedby="note"
        />
      </>,
    );
    const radios = byTestId("radios", "radio-group");
    expect(radios.getAttribute("role")).toBe("radiogroup");
    expect(radios.getAttribute("aria-required")).toBe("true");
    const described = radios.getAttribute("aria-describedby")!.split(" ");
    expect(described[0]).toBe("note");
    expect(described).toHaveLength(2);
    const segments = byTestId("segments", "segmented-control");
    expect(segments.getAttribute("aria-describedby")).toBe("note");
  });

  it("Field: to its root (the control keeps its own)", async () => {
    await mount(
      <Field label="Name" data-testid="name-field" data-kind="text">
        <Input data-testid="name-input" />
      </Field>,
    );
    const field = byTestId("name-field", "field");
    expect(field.getAttribute("data-kind")).toBe("text");
    expect(byTestId("name-input", "input").id).toBeTruthy();
  });
});

describe("the page frame passes native attributes on", () => {
  it("Page and Section: to their root", async () => {
    await mount(
      <Page data-testid="page" aria-busy="true">
        <Section title="Sync" data-testid="titled" id="sync">
          <p>Rows</p>
        </Section>
        <Section data-testid="plain" aria-label="Plain">
          <p>Rows</p>
        </Section>
      </Page>,
    );
    expect(byTestId("page", "page").getAttribute("aria-busy")).toBe("true");
    const titled = byTestId("titled", "section");
    expect(titled.id).toBe("sync");
    expect(titled.getAttribute("aria-labelledby")).toBeTruthy();
    expect(byTestId("plain", "section").getAttribute("aria-label")).toBe(
      "Plain",
    );
  });

  it("PageAction: to its button", async () => {
    await mount(
      <PageAction data-testid="export" aria-describedby="why">
        Export
      </PageAction>,
    );
    const button = document.querySelector('[data-testid="export"]')!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("aria-describedby")).toBe("why");
  });
});

describe("layers pass native attributes on to their popup", () => {
  it("Modal, Flyout and Drawer", async () => {
    await mount(
      <>
        <Modal
          open
          onOpenChange={noop}
          title="Delete?"
          footer={<button type="button">Cancel</button>}
          data-testid="question"
          aria-describedby="extra"
        />
        <Flyout
          open
          onOpenChange={noop}
          title="Edit"
          closeLabel="Close"
          footer={<button type="button">Save</button>}
          data-testid="editor"
        >
          <p>Body</p>
        </Flyout>
        <Drawer
          open
          onOpenChange={noop}
          label="Menu"
          trigger={<button type="button">Open</button>}
          data-testid="menu-drawer"
        >
          <p>Links</p>
        </Drawer>
      </>,
    );
    expect(byTestId("question", "modal").getAttribute("role")).toBe("dialog");
    expect(byTestId("editor", "flyout").getAttribute("role")).toBe("dialog");
    expect(byTestId("menu-drawer", "drawer").getAttribute("aria-label")).toBe(
      "Menu",
    );
  });

  it("CommandDialog and CommandItem", async () => {
    await mount(
      <CommandDialog
        open
        onOpenChange={noop}
        title="Search"
        label="Search"
        value="one"
        onValueChange={noop}
        data-testid="palette"
      >
        <CommandList>
          <CommandItem
            value="one"
            onSelect={noop}
            data-testid="row"
            data-kind="page"
          >
            One
          </CommandItem>
        </CommandList>
      </CommandDialog>,
    );
    byTestId("palette", "command-dialog");
    expect(byTestId("row", "command-item").getAttribute("data-kind")).toBe(
      "page",
    );
  });
});

describe("popups pass native attributes on", () => {
  it("DropdownMenuContent and PopoverContent: to their popup; PopoverItem: to its row", async () => {
    await mount(
      <>
        <DropdownMenu open>
          <DropdownMenuTrigger>More</DropdownMenuTrigger>
          <DropdownMenuContent data-testid="row-menu" aria-label="Row actions">
            <DropdownMenuItem>Edit</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover open>
          <PopoverTrigger>Info</PopoverTrigger>
          <PopoverContent data-testid="info" aria-label="About">
            <PopoverItem data-testid="info-row" aria-describedby="hint">
              Sync
            </PopoverItem>
          </PopoverContent>
        </Popover>
      </>,
    );
    expect(
      byTestId("row-menu", "dropdown-menu-content").getAttribute("aria-label"),
    ).toBe("Row actions");
    expect(byTestId("info", "popover-content").getAttribute("aria-label")).toBe(
      "About",
    );
    expect(
      byTestId("info-row", "popover-item").getAttribute("aria-describedby"),
    ).toBe("hint");
  });
});
