// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "#components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#components/dropdown-menu";
import { IconButton } from "#components/icon-button";

import { cleanup, click, mount, press, waitFor } from "../test/dom";

import { describedBy, withoutHandlers } from "./disabled-reason";

afterEach(cleanup);

const tip = () => document.querySelector('[data-slot="tooltip-content"]');
const live = () => document.querySelector('[data-slot="disabled-reason-live"]');

/** A tap: pointer down and up with a touch pointer, then the click. */
async function tap(target: Element) {
  await act(async () => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"])
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true }),
      );
    (target as HTMLElement).click();
  });
}

describe("describedBy and withoutHandlers", () => {
  it("joins the caller's description and the reason's", () => {
    expect(describedBy("own", "r1")).toBe("own r1");
    expect(describedBy(undefined, "r1")).toBe("r1");
    expect(describedBy(undefined, undefined)).toBeUndefined();
  });

  it("drops event handlers only", () => {
    const props = withoutHandlers({ onClick: () => {}, id: "x", title: "t" });
    expect(props).toEqual({ id: "x", title: "t" });
  });
});

describe("a control disabled with a reason, on touch", () => {
  it("shows the reason when tapped, announces it, and runs nothing", async () => {
    const onClick = vi.fn();
    await mount(
      <Button
        disabled
        disabledReason="Only owners can delete sources"
        onClick={onClick}
        data-testid="delete"
      >
        Delete
      </Button>,
    );
    const button = document.querySelector('[data-testid="delete"]')!;
    expect(tip()).toBeNull();
    await tap(button);
    await waitFor(
      () => tip()?.textContent === "Only owners can delete sources",
    );
    expect(live()?.textContent).toBe("Only owners can delete sources");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("closes on Escape and on a tap elsewhere", async () => {
    await mount(
      <>
        <Button disabled disabledReason="Ask an admin" data-testid="b">
          Save
        </Button>
        <p data-testid="elsewhere">Elsewhere</p>
      </>,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="b"]')!;
    await tap(button);
    await waitFor(() => tip() !== null);
    await press("Escape", {}, button);
    await waitFor(() => tip() === null);
    expect(live()?.textContent).toBe("");

    await tap(button);
    await waitFor(() => tip() !== null);
    await tap(document.querySelector('[data-testid="elsewhere"]')!);
    await waitFor(() => tip() === null);
  });

  it("opens on Enter and Space as well", async () => {
    await mount(
      <IconButton
        icon="trash"
        label="Delete"
        disabled
        disabledReason="Only owners can delete"
        data-testid="i"
      />,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="i"]')!;
    await press(" ", {}, button);
    await waitFor(() => tip()?.textContent?.includes("Only owners") === true);
    await press("Escape", {}, button);
    await waitFor(() => tip() === null);
    await press("Enter", {}, button);
    await waitFor(() => tip() !== null);
  });

  it("an icon button with a reason that triggers a menu does not open it", async () => {
    await mount(
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton
              icon="more"
              label="Actions"
              disabled
              disabledReason="Read-only workspace"
              data-testid="more"
            />
          }
        />
        <DropdownMenuContent>
          <DropdownMenuItem>Edit</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const more = document.querySelector<HTMLElement>('[data-testid="more"]')!;
    await tap(more);
    await press("Enter", {}, more);
    await press("ArrowDown", {}, more);
    await waitFor(() => tip()?.textContent?.includes("Read-only") === true);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("a menu item: the tap shows the reason, the menu stays open", async () => {
    const onArchive = vi.fn();
    await mount(
      <DropdownMenu>
        <DropdownMenuTrigger data-testid="trigger">Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            disabled
            disabledReason="Only owners can archive"
            onClick={onArchive}
          >
            Archive
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await click(document.querySelector('[data-testid="trigger"]')!);
    const item = document.querySelector<HTMLElement>('[role="menuitem"]')!;
    await tap(item);
    await waitFor(() => tip()?.textContent === "Only owners can archive");
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(onArchive).not.toHaveBeenCalled();
    // Inside the menu the focused item's description says it: no live
    // region among the menu's items.
    expect(live()).toBeNull();
  });
});
