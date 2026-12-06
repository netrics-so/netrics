// @vitest-environment jsdom
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Flyout } from "./flyout";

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
});
