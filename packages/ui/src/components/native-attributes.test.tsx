// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { act } from "react";

import { cleanup, mount, settle } from "../test/dom";

import {
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandLoading,
  CommandMore,
  CommandNote,
} from "./command";
import { DeviceFrame } from "./device-frame";
import { Drawer } from "./drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Field } from "./field";
import { FileDrop } from "./file-drop";
import { Flyout } from "./flyout";
import { Input } from "./input";
import { KeyValueList } from "./key-value-list";
import { Modal } from "./modal";
import { Page } from "./page";
import { Card, CardLink, CardOption, CardOptionGroup } from "./card";
import { Checkbox } from "./checkbox";
import { CodeBlock } from "./code-block";
import { Breadcrumb, PageHeader } from "./page-header";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { PopoverGroup, PopoverItem, PopoverSeparator } from "./popover-list";
import { RadioGroup } from "./radio-group";
import { Heading } from "./heading";
import { IssueList } from "./issue-list";
import { Section } from "./section";
import { SegmentedControl } from "./segmented-control";
import { Select } from "./select";
import { Combobox } from "./combobox";
import { SpinnerMark } from "./spinner";
import { Switch } from "./switch";
import { Tooltip } from "./tooltip";
import { Stepper } from "./stepper";
import { WizardFrame } from "./wizard-frame";
import { PageState } from "./page-state";
import { StatTile, StatTileGroup } from "./stat-tile";
import { LinkTab, LinkTabs } from "./tabs";
import { InspectorPanel } from "./inspector-panel";
import { InspectorSection } from "./inspector-section";
import { NumberField } from "./number-field";
import { Slider } from "./slider";
import { AddTile } from "./add-tile";
import { BarTitle } from "./bar-title";
import { IconButton } from "./icon-button";
import { ListRow } from "./list-row";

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

  it("Combobox: to its trigger", async () => {
    await mount(
      <Combobox
        options={OPTIONS}
        value="a"
        onValueChange={noop}
        searchLabel="Search"
        emptyLabel="None"
        aria-label="Interval"
        data-testid="interval-search"
        data-row="4"
      />,
    );
    const trigger = byTestId("interval-search", "combobox-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("Interval");
    expect(trigger.getAttribute("data-row")).toBe("4");
  });

  it("RadioGroup and SegmentedControl: to the radiogroup, keeping their own description", async () => {
    await mount(
      <>
        <p id="note">Applies to new syncs.</p>
        <RadioGroup
          label="Interval"
          options={OPTIONS}
          defaultValue="a"
          description="How often."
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

  it("Checkbox and Switch: to the control, keeping a description the caller names", async () => {
    await mount(
      <>
        <p id="note">Applies to new syncs.</p>
        <Checkbox
          label="Alerts"
          description="By email."
          data-testid="described-box"
          aria-describedby="note"
        />
        <Checkbox label="Digest" data-testid="box" aria-describedby="note" />
        <Switch
          label="Alerts"
          description="By email."
          data-testid="described-switch"
          aria-describedby="note"
        />
        <Switch label="Digest" data-testid="switch" aria-describedby="note" />
      </>,
    );
    for (const [id, slot] of [
      ["described-box", "checkbox"],
      ["described-switch", "switch"],
    ] as const) {
      const described = byTestId(id, slot)
        .getAttribute("aria-describedby")!
        .split(" ");
      expect(described[0], id).toBe("note");
      expect(described, id).toHaveLength(2);
    }
    expect(byTestId("box", "checkbox").getAttribute("aria-describedby")).toBe(
      "note",
    );
    expect(byTestId("switch", "switch").getAttribute("aria-describedby")).toBe(
      "note",
    );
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
  it("Heading and IssueList: to their root", async () => {
    await mount(
      <>
        <Heading data-testid="heading" id="step" aria-describedby="x">
          Basics
        </Heading>
        <IssueList
          title="Before you continue"
          items={[{ id: "a", label: "Enter a name." }]}
          data-testid="issues"
          aria-live="polite"
        />
      </>,
    );
    const heading = byTestId("heading", "heading");
    expect(heading.id).toBe("step");
    expect(heading.getAttribute("aria-describedby")).toBe("x");
    expect(byTestId("issues", "issue-list").getAttribute("aria-live")).toBe(
      "polite",
    );
  });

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

  it("PageHeader: to its header; Breadcrumb: to its navigation", async () => {
    await mount(
      <PageHeader
        title="Sources"
        data-testid="head"
        aria-describedby="intro"
        breadcrumb={
          <Breadcrumb
            label="Breadcrumb"
            items={["Data", "Sources"]}
            data-testid="crumbs"
            data-depth="2"
          />
        }
      />,
    );
    expect(
      byTestId("head", "page-header").getAttribute("aria-describedby"),
    ).toBe("intro");
    const crumbs = byTestId("crumbs", "breadcrumb");
    expect(crumbs.getAttribute("aria-label")).toBe("Breadcrumb");
    expect(crumbs.getAttribute("data-depth")).toBe("2");
  });

  it("a page action (data): to its button", async () => {
    await mount(
      <PageHeader
        title="Sources"
        actions={[
          {
            label: "Export",
            "data-testid": "export",
            "aria-describedby": "why",
          },
        ]}
        moreLabel="More actions"
      />,
    );
    const button = document.querySelector(
      '[data-slot="page-header"] [data-testid="export"]',
    )!;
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
          returnFocusTo={{ current: null }}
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

  it("the palette's other parts: to their root", async () => {
    await mount(
      <CommandDialog
        open
        onOpenChange={noop}
        title="Search"
        label="Search"
        value="one"
        onValueChange={noop}
      >
        <CommandList>
          <CommandGroup title="Pages" data-testid="pages" data-kind="page">
            <CommandItem value="one" onSelect={noop}>
              One
            </CommandItem>
            <CommandMore data-testid="more" aria-live="polite">
              12 more
            </CommandMore>
          </CommandGroup>
        </CommandList>
        <CommandEmpty data-testid="empty" aria-live="polite">
          Nothing found
        </CommandEmpty>
        <CommandLoading data-testid="loading" aria-label="Loading">
          Loading
        </CommandLoading>
        <CommandNote data-testid="note" aria-atomic="true">
          Some could not load
        </CommandNote>
        <CommandFooter hints={[["esc", "close"]]} data-testid="keys" />
      </CommandDialog>,
    );
    expect(byTestId("pages", "command-group").getAttribute("data-kind")).toBe(
      "page",
    );
    expect(byTestId("more", "command-more").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(byTestId("empty", "command-empty").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(
      byTestId("loading", "command-loading").getAttribute("aria-label"),
    ).toBe("Loading");
    expect(byTestId("note", "command-note").getAttribute("aria-atomic")).toBe(
      "true",
    );
    expect(byTestId("keys", "command-footer").getAttribute("aria-hidden")).toBe(
      "true",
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
            <DropdownMenuSeparator data-testid="row-menu-line" />
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover open>
          <PopoverTrigger>Info</PopoverTrigger>
          <PopoverContent data-testid="info" aria-label="About">
            <PopoverGroup title="Sources" data-testid="info-group">
              <PopoverItem data-testid="info-row" aria-describedby="hint">
                Sync
              </PopoverItem>
            </PopoverGroup>
            <PopoverSeparator data-testid="info-line" />
            <p id="info-heading">Projects</p>
            <PopoverGroup
              data-testid="named-group"
              aria-labelledby="info-heading"
            >
              <PopoverItem>Web</PopoverItem>
            </PopoverGroup>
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
    expect(
      byTestId("info-group", "popover-group").getAttribute("aria-labelledby"),
    ).toBeTruthy();
    byTestId("row-menu-line", "dropdown-menu-separator");
    expect(
      byTestId("named-group", "popover-group").getAttribute("aria-labelledby"),
    ).toBe("info-heading");
    byTestId("info-line", "popover-separator");
  });

  it("Tooltip: to its popup, leaving the trigger its own", async () => {
    await mount(
      <Tooltip content="Edit source" data-testid="tip" data-kind="hint">
        <button type="button" aria-label="Edit" data-testid="edit">
          e
        </button>
      </Tooltip>,
    );
    const trigger = document.querySelector<HTMLElement>(
      '[data-testid="edit"]',
    )!;
    await act(async () => trigger.focus());
    await settle();
    expect(byTestId("tip", "tooltip-content").getAttribute("data-kind")).toBe(
      "hint",
    );
    expect(trigger.getAttribute("data-kind")).toBeNull();
  });
});

describe("display parts pass native attributes on", () => {
  it("SpinnerMark: to its ring, which stays hidden", async () => {
    await mount(<SpinnerMark data-testid="ring" data-size="small" />);
    const ring = byTestId("ring", "spinner-mark");
    expect(ring.getAttribute("data-size")).toBe("small");
    expect(ring.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("cards, lists and code pass native attributes on", () => {
  it("Card, CardLink and KeyValueList: to their root; CardOptionGroup: to the radiogroup; CodeBlock: to its root", async () => {
    await mount(
      <>
        <Card title="Account" data-testid="card" aria-describedby="why">
          <p>Body</p>
        </Card>
        <CardLink
          render={<a href="/x" />}
          title="Stripe"
          data-testid="card-link"
          aria-describedby="why"
        />
        <CardLink
          render={<a href="/x" />}
          title="Stripe"
          disabled
          disabledReason="Ask an admin."
          data-testid="card-link-off"
          aria-describedby="why"
        />
        <CardOptionGroup
          label="Plan"
          value="a"
          onValueChange={noop}
          data-testid="options"
          aria-describedby="why"
        >
          <CardOption
            value="a"
            title="A"
            data-testid="option"
            data-kind="plan"
            aria-describedby="why"
          />
        </CardOptionGroup>
        <KeyValueList
          items={[{ id: "a", term: "Account", value: "1" }]}
          data-testid="facts"
          aria-label="Facts"
        />
        <CodeBlock
          code="{}"
          label="JSON"
          copyLabel="Copy"
          copiedLabel="Copied"
          copyFailedLabel="Could not copy"
          data-testid="code"
          aria-describedby="why"
        />
      </>,
    );
    expect(byTestId("card", "card").getAttribute("aria-describedby")).toBe(
      "why",
    );
    const link = byTestId("card-link", "card-link");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("aria-describedby")).toBe("why");
    // Its own reason is added to the caller's description.
    const off = byTestId("card-link-off", "card-link");
    expect(off.getAttribute("aria-describedby")!.split(" ")[0]).toBe("why");
    expect(off.getAttribute("aria-describedby")!.split(" ")).toHaveLength(2);
    const options = byTestId("options", "card-option-group");
    expect(options.getAttribute("role")).toBe("radiogroup");
    expect(options.getAttribute("aria-describedby")).toBe("why");
    const option = byTestId("option", "card-option");
    expect(option.getAttribute("role")).toBe("radio");
    expect(option.getAttribute("data-kind")).toBe("plan");
    expect(option.getAttribute("aria-describedby")).toBe("why");
    expect(byTestId("facts", "key-value-list").getAttribute("aria-label")).toBe(
      "Facts",
    );
    expect(
      byTestId("code", "code-block").getAttribute("aria-describedby"),
    ).toBe("why");
  });
});

describe("the wizard passes native attributes on", () => {
  it("Stepper and WizardFrame: to their root", async () => {
    await mount(
      <WizardFrame
        title="Add source"
        back={<a href="/sources">Cancel</a>}
        stepper={
          <Stepper
            label="Steps"
            steps={[{ id: "a", label: "Choose", state: "current" }]}
            compactText="Step 1 of 1"
            data-testid="steps"
            aria-describedby="why"
          />
        }
        footer={<button type="button">Continue</button>}
        data-testid="wizard"
        aria-busy="true"
        id="wizard"
      >
        <p>Step</p>
      </WizardFrame>,
    );
    const steps = byTestId("steps", "stepper");
    expect(steps.tagName).toBe("NAV");
    expect(steps.getAttribute("aria-label")).toBe("Steps");
    expect(steps.getAttribute("aria-describedby")).toBe("why");
    const wizard = byTestId("wizard", "wizard-frame");
    expect(wizard.getAttribute("aria-busy")).toBe("true");
    expect(wizard.id).toBe("wizard");
  });
});

describe("the page states pass native attributes on", () => {
  it("PageState: to its root", async () => {
    await mount(
      <PageState
        kind="not-found"
        title="Not found"
        data-testid="state"
        aria-describedby="why"
        id="state"
      />,
    );
    const state = byTestId("state", "page-state");
    expect(state.getAttribute("aria-describedby")).toBe("why");
    expect(state.getAttribute("data-kind")).toBe("not-found");
    expect(state.id).toBe("state");
  });
});

describe("filter tiles and link tabs pass native attributes on", () => {
  it("StatTile: to its dl or button; StatTileGroup and LinkTabs: to their root; LinkTab: to its link", async () => {
    await mount(
      <>
        <StatTileGroup
          label="Filters"
          data-testid="tiles"
          aria-describedby="why"
        >
          <StatTile
            label="All"
            value="3"
            data-testid="tile"
            aria-describedby="why"
          />
          <StatTile
            label="Failing"
            value="1"
            onPressedChange={noop}
            data-testid="toggle"
            aria-describedby="why"
            id="failing"
          />
        </StatTileGroup>
        <LinkTabs label="Source" data-testid="link-tabs" aria-describedby="why">
          <LinkTab
            render={<a href="?" />}
            current
            data-testid="link-tab"
            aria-describedby="why"
          >
            Overview
          </LinkTab>
        </LinkTabs>
      </>,
    );
    expect(
      byTestId("tiles", "stat-tile-group").getAttribute("aria-describedby"),
    ).toBe("why");
    expect(byTestId("tile", "stat-tile").tagName).toBe("DL");
    expect(byTestId("tile", "stat-tile").getAttribute("aria-describedby")).toBe(
      "why",
    );
    const toggle = byTestId("toggle", "stat-tile");
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.getAttribute("aria-describedby")).toBe("why");
    expect(toggle.id).toBe("failing");
    const nav = byTestId("link-tabs", "link-tabs");
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-describedby")).toBe("why");
    const tab = byTestId("link-tab", "link-tab");
    expect(tab.tagName).toBe("A");
    expect(tab.getAttribute("aria-describedby")).toBe("why");
    expect(tab.getAttribute("aria-current")).toBe("page");
  });
});

describe("the Studio's parts pass native attributes on", () => {
  it("FileDrop: to its button; DeviceFrame: to its root", async () => {
    await mount(
      <>
        <span id="why">Why</span>
        <FileDrop
          label="Drop an image here"
          buttonLabel="Choose file"
          description="PNG, up to 1 MiB"
          accept={["image/png"]}
          maxBytes={1024}
          onFiles={noop}
          labels={{ wrongType: "Wrong type", tooLarge: "Too large" }}
          data-testid="drop"
          aria-describedby="why"
          id="logo-drop"
        />
        <DeviceFrame
          kind="tv"
          orientation="landscape"
          data-testid="device"
          aria-describedby="why"
          id="tv"
        >
          <div />
        </DeviceFrame>
      </>,
    );
    const zone = byTestId("drop", "file-drop-button");
    expect(zone.tagName).toBe("BUTTON");
    expect(zone.id).toBe("logo-drop");
    // The caller's own description stays first, then the zone's.
    const described = zone.getAttribute("aria-describedby")!.split(" ");
    expect(described[0]).toBe("why");
    expect(described).toHaveLength(2);
    const device = byTestId("device", "device-frame");
    expect(device.tagName).toBe("FIGURE");
    expect(device.getAttribute("aria-describedby")).toBe("why");
    expect(device.id).toBe("tv");
  });
});

describe("the inspector parts pass native attributes on", () => {
  it("InspectorPanel and InspectorSection: to their root; NumberField and Slider: to their input", async () => {
    await mount(
      <InspectorPanel
        title="Bar chart"
        data-testid="panel"
        aria-describedby="why"
        id="inspector"
      >
        <InspectorSection
          title="Rotation"
          data-testid="section"
          aria-describedby="why"
        >
          <NumberField
            aria-label="Duration"
            labels={{ increment: "Increase", decrement: "Decrease" }}
            value={15}
            onValueChange={noop}
            data-testid="duration"
            aria-describedby="why"
            id="duration"
          />
          <Slider
            label="Dim"
            value={40}
            onValueChange={noop}
            min={0}
            max={80}
            data-testid="dim"
            data-row="2"
            aria-describedby="why"
          />
        </InspectorSection>
      </InspectorPanel>,
    );
    const panel = byTestId("panel", "inspector-panel");
    expect(panel.getAttribute("aria-describedby")).toBe("why");
    expect(panel.id).toBe("inspector");
    expect(
      byTestId("section", "inspector-section").getAttribute("aria-describedby"),
    ).toBe("why");
    const duration = byTestId("duration", "number-field-input");
    expect(duration.tagName).toBe("INPUT");
    expect(duration.id).toBe("duration");
    expect(duration.getAttribute("aria-describedby")).toBe("why");
    const dim = document.querySelector<HTMLElement>('[data-testid="dim"]')!;
    expect(dim.tagName).toBe("INPUT");
    expect(dim.getAttribute("type")).toBe("range");
    expect(dim.getAttribute("data-row")).toBe("2");
    expect(dim.getAttribute("aria-describedby")).toBe("why");
  });
});

describe("the Studio's chrome passes native attributes on", () => {
  it("BarTitle: to its heading; AddTile and ListRow: to their button; IconButton asChild: to the link", async () => {
    await mount(
      <>
        <BarTitle
          description="3 slides"
          data-testid="title"
          id="t"
          aria-describedby="why"
        >
          Slides
        </BarTitle>
        <AddTile
          icon="widget-text"
          label="Text"
          onSelect={noop}
          data-testid="tile"
          data-row="1"
          aria-describedby="why"
        />
        <ListRow
          onSelect={noop}
          data-testid="row"
          id="r"
          aria-describedby="why"
        >
          Welcome
        </ListRow>
        <IconButton
          asChild
          icon="chevron-left"
          label="Back"
          data-testid="back"
          data-row="2"
        >
          <a href="#top" />
        </IconButton>
      </>,
    );
    const title = byTestId("title", "bar-title");
    expect(title.tagName).toBe("H1");
    expect(title.id).toBe("t");
    expect(title.getAttribute("aria-describedby")).toBe("why");
    const tile = byTestId("tile", "add-tile");
    expect(tile.getAttribute("data-row")).toBe("1");
    expect(tile.getAttribute("aria-describedby")).toBe("why");
    const row = byTestId("row", "list-row-main");
    expect(row.tagName).toBe("BUTTON");
    expect(row.id).toBe("r");
    expect(row.getAttribute("aria-describedby")).toBe("why");
    const back = byTestId("back", "icon-button");
    expect(back.tagName).toBe("A");
    expect(back.getAttribute("data-row")).toBe("2");
  });
});
