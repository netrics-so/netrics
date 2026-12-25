// @vitest-environment jsdom
import { StrictMode, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  click,
  expectDisabledWithReason,
  mount,
  press,
  settle,
  waitFor,
} from "../test/dom";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Flyout } from "./flyout";
import { Modal } from "./modal";

afterEach(cleanup);

function RowMenu({ onDelete = () => {} }: { onDelete?: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="trigger">Actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem icon="pencil">Edit</DropdownMenuItem>
        <DropdownMenuItem icon="refresh">Sync now</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem icon="trash" tone="danger" onClick={onDelete}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const trigger = () =>
  document.querySelector<HTMLElement>('[data-testid="trigger"]')!;
const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const item = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (el) => el.textContent === name,
  )!;

describe("DropdownMenu", () => {
  it("renders only its trigger on the server, as a menu button", () => {
    const html = renderToStaticMarkup(<RowMenu />);
    expect(html).toMatch(/^<button[^>]*aria-haspopup="menu"/);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Sync now");
  });

  it("opens a menu of items with icons, a separator and a danger item", async () => {
    await mount(<RowMenu />);
    await click(trigger());
    expect(menu()).not.toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(
      [...menu()!.querySelectorAll('[role="menuitem"]')].map(
        (el) => el.textContent,
      ),
    ).toEqual(["Edit", "Sync now", "Delete"]);
    expect(menu()!.querySelector('[role="separator"]')).not.toBeNull();
    const danger = item("Delete");
    expect(danger.dataset.tone).toBe("danger");
    expect(danger.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(item("Edit").dataset.tone).toBe("default");
  });

  it("runs an item's action and closes", async () => {
    const onDelete = vi.fn();
    await mount(<RowMenu onDelete={onDelete} />);
    await click(trigger());
    await click(item("Delete"));
    await settle(20);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("inside a flyout, Escape closes the menu and leaves the flyout open", async () => {
    const onOpenChange = vi.fn();
    function InFlyout() {
      const [open] = useState(true);
      return (
        <Flyout
          open={open}
          onOpenChange={onOpenChange}
          title="Edit source"
          closeLabel="Close"
          footer={null}
        >
          <RowMenu />
        </Flyout>
      );
    }
    await mount(<InFlyout />);
    await click(trigger());
    await settle(20);
    expect(menu()).not.toBeNull();
    await press("Escape", {}, menu());
    await settle(20);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(onOpenChange).not.toHaveBeenCalled();
    await press("Escape", {}, trigger());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("renders a link item as an <a> with the menu item role", async () => {
    await mount(
      <DropdownMenu>
        <DropdownMenuTrigger data-testid="trigger">Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem icon="external-link" render={<a href="/docs" />}>
            Open the guide
          </DropdownMenuItem>
          <DropdownMenuItem icon="refresh">Sync now</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await click(trigger());
    const link = item("Open the guide");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/docs");
    expect(link.getAttribute("role")).toBe("menuitem");
    expect(link.dataset.slot).toBe("dropdown-menu-item");
  });

  it("an item disabled with a reason is focusable, described, shows the reason and does nothing", async () => {
    const onDelete = vi.fn();
    await mount(
      <DropdownMenu>
        <DropdownMenuTrigger data-testid="trigger">Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem icon="pencil">Edit</DropdownMenuItem>
          <DropdownMenuItem
            icon="trash"
            tone="danger"
            disabled
            disabledReason="Only owners can delete"
            onClick={onDelete}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await click(trigger());
    const remove = item("Delete");
    await expectDisabledWithReason(remove, "Only owners can delete");
    await click(remove);
    await press("Enter", {}, remove);
    expect(onDelete).not.toHaveBeenCalled();
    expect(menu()).not.toBeNull();
  });

  it("an item that opens a modal gives the focus back to the menu's trigger when it closes", async () => {
    function RowWithConfirm() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <RowMenu onDelete={() => setOpen(true)} />
          <Modal
            open={open}
            onOpenChange={setOpen}
            title="Delete Stripe?"
            footer={
              <button type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
            }
          />
        </>
      );
    }
    await mount(<RowWithConfirm />);
    // A click that does not focus the trigger (Safari, Firefox on macOS).
    expect(document.activeElement).toBe(document.body);
    await click(trigger());
    await click(item("Delete"));
    const modal = () => document.querySelector('[data-slot="modal"]');
    await waitFor(() => modal() !== null);
    await press("Escape", {}, modal());
    await waitFor(() => modal() === null);
    await waitFor(() => document.activeElement === trigger());
  });

  it("an item that opens a flyout gives the focus back to the menu's trigger when it closes", async () => {
    function RowWithEditor() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger data-testid="trigger">
              Actions
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem icon="pencil" onClick={() => setOpen(true)}>
                Edit
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Flyout
            open={open}
            onOpenChange={setOpen}
            title="Edit Stripe"
            closeLabel="Close"
            footer={null}
          >
            <input aria-label="Name" />
          </Flyout>
        </>
      );
    }
    await mount(<RowWithEditor />);
    expect(document.activeElement).toBe(document.body);
    await click(trigger());
    await click(item("Edit"));
    const flyout = () => document.querySelector('[data-slot="flyout"]');
    await waitFor(() => flyout() !== null);
    await press("Escape", {}, flyout());
    await waitFor(() => flyout() === null);
    await waitFor(() => document.activeElement === trigger());
  });

  it("in strict mode, a modal mounted open by an item still returns to the trigger", async () => {
    function MountsOpen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <RowMenu onDelete={() => setOpen(true)} />
          {open ? (
            <Modal
              open
              onOpenChange={setOpen}
              title="Delete Stripe?"
              footer={<button type="button">Cancel</button>}
            />
          ) : null}
        </>
      );
    }
    await mount(
      <StrictMode>
        <MountsOpen />
      </StrictMode>,
    );
    await click(trigger());
    await click(item("Delete"));
    const modal = () => document.querySelector('[data-slot="modal"]');
    await waitFor(() => modal() !== null);
    (document.activeElement as HTMLElement | null)?.blur();
    await press("Escape", {}, modal());
    await waitFor(() => modal() === null);
    await waitFor(() => document.activeElement === trigger());
  });

  it("a returnFocusTo no longer in the document falls back to the menu's trigger", async () => {
    function GoneTarget() {
      const [open, setOpen] = useState(false);
      // A ref still holding a row that was removed from the page.
      const gone = useRef<HTMLButtonElement>(document.createElement("button"));
      return (
        <>
          <RowMenu onDelete={() => setOpen(true)} />
          <Modal
            open={open}
            onOpenChange={setOpen}
            title="Delete Stripe?"
            returnFocusTo={gone}
            footer={<button type="button">Cancel</button>}
          />
        </>
      );
    }
    await mount(<GoneTarget />);
    await click(trigger());
    await click(item("Delete"));
    const modal = () => document.querySelector('[data-slot="modal"]');
    await waitFor(() => modal() !== null);
    (document.activeElement as HTMLElement | null)?.blur();
    await press("Escape", {}, modal());
    await waitFor(() => modal() === null);
    await waitFor(() => document.activeElement === trigger());
  });

  it("opened by another control with its trigger hidden, it opens at its anchor, takes the focus and gives it back to that control", async () => {
    function Anchored() {
      const [open, setOpen] = useState(false);
      const row = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button
            ref={row}
            type="button"
            data-testid="row"
            onKeyDown={(event) => {
              if (event.key === "F10" && event.shiftKey) setOpen(true);
            }}
          >
            Row
          </button>
          <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger hidden data-testid="trigger">
              Actions
            </DropdownMenuTrigger>
            <DropdownMenuContent anchor={row}>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      );
    }
    await mount(<Anchored />);
    const row = document.querySelector<HTMLElement>('[data-testid="row"]')!;
    // jsdom lays nothing out: the row stands at 300, 400 (40 px high).
    row.getBoundingClientRect = () =>
      ({
        x: 300,
        y: 400,
        left: 300,
        top: 400,
        right: 400,
        bottom: 440,
        width: 100,
        height: 40,
        toJSON() {},
      }) as DOMRect;
    row.focus();
    await press("F10", { shiftKey: true }, row);
    await waitFor(() => Boolean(item("Duplicate")));
    // Placed by the row (its anchor), not by the hidden trigger.
    const positioner = menu()!.parentElement!;
    await waitFor(() =>
      positioner.getAttribute("style")!.includes("--anchor-width: 100px"),
    );
    expect(positioner.style.transform).toContain("300px");
    // The focus moves into the menu, as when its trigger opened it.
    await waitFor(() => menu()?.contains(document.activeElement) === true);
    await press("Escape", {}, document.activeElement);
    await waitFor(() => !item("Duplicate"));
    await waitFor(() => document.activeElement === row);
  });
});
