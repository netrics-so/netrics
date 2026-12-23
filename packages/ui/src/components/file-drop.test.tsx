// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { FileDrop, type FileDropProps } from "./file-drop";

afterEach(() => {
  vi.restoreAllMocks();
  return cleanup();
});

const MIB = 1024 * 1024;
const LABELS = {
  wrongType: "Choose a PNG, JPEG or WebP image.",
  tooLarge: "Choose an image of 1 MiB or less.",
};

function file(name: string, type: string, bytes: number): File {
  const made = new File([], name, { type });
  // A File's size is its content's; 1 MiB of bytes is not needed to test
  // the limit.
  Object.defineProperty(made, "size", { value: bytes });
  return made;
}

async function renderDrop(props: Partial<FileDropProps> = {}) {
  const onFiles = vi.fn();
  await mount(
    <FileDrop
      label="Drop an image here or choose a file"
      description="PNG, JPEG or WebP, up to 1 MiB"
      buttonLabel="Choose file"
      accept={["image/png", "image/jpeg", "image/webp"]}
      maxBytes={MIB}
      onFiles={onFiles}
      labels={LABELS}
      data-testid="drop"
      {...props}
    />,
  );
  const zone = document.querySelector<HTMLButtonElement>(
    '[data-testid="drop"]',
  )!;
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const box = zone.closest<HTMLElement>('[data-slot="file-drop-zone"]')!;
  return { onFiles, zone, box, input };
}

/**
 * A drag event as a browser sends it: jsdom has no DragEvent or
 * DataTransfer, so the event carries a stand-in with the files.
 */
async function drag(target: Element, type: string, files: File[]) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { types: ["Files"], files, dropEffect: "none" },
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event;
}

/** The zone's error line, or "" while there is none. */
function errorText(zone: HTMLElement): string {
  const ids = (zone.getAttribute("aria-describedby") ?? "").split(" ");
  return ids
    .map((id) => document.getElementById(id))
    .filter((line) => line?.getAttribute("data-slot") === "file-drop-error")
    .map((line) => line!.textContent)
    .join("");
}

describe("FileDrop", () => {
  it("has one button named by its label and its words, described by its description", async () => {
    const { zone, box, input } = await renderDrop();
    expect(zone.tagName).toBe("BUTTON");
    expect(zone.getAttribute("type")).toBe("button");
    expect(box.querySelectorAll("button, [tabindex]")).toHaveLength(1);
    const name = zone
      .getAttribute("aria-labelledby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    // The name holds the words it shows (WCAG 2.5.3, axe's
    // label-content-name-mismatch).
    expect(name).toBe("Drop an image here or choose a file Choose file");
    expect(name).toContain(zone.textContent);
    const described = (zone.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain("PNG, JPEG or WebP, up to 1 MiB");
    // The chooser offers what the zone accepts, and takes no focus.
    expect(input.accept).toBe("image/png,image/jpeg,image/webp");
    expect(input.tabIndex).toBe(-1);
    expect(input.hidden).toBe(true);
  });

  it("a PNG of 1 MiB is accepted", async () => {
    const { onFiles, zone, box } = await renderDrop();
    const png = file("logo.png", "image/png", MIB);
    const drop = await drag(zone, "drop", [png]);
    // Taken here: the browser does not open the file instead.
    expect(drop.defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledExactlyOnceWith([png]);
    expect(errorText(zone)).toBe("");
    expect(box.hasAttribute("data-invalid")).toBe(false);
  });

  it("a GIF is refused with wrongType and onFiles is not called", async () => {
    const { onFiles, zone, box } = await renderDrop();
    await drag(zone, "drop", [file("party.gif", "image/gif", 1000)]);
    expect(onFiles).not.toHaveBeenCalled();
    expect(errorText(zone)).toBe(LABELS.wrongType);
    expect(box.hasAttribute("data-invalid")).toBe(true);
    // A file that fits takes the refusal away.
    await drag(zone, "drop", [file("logo.webp", "image/webp", 1000)]);
    expect(onFiles).toHaveBeenCalledOnce();
    expect(errorText(zone)).toBe("");
  });

  it("1 MiB + 1 byte is refused with tooLarge", async () => {
    const { onFiles, zone } = await renderDrop();
    await drag(zone, "drop", [file("photo.jpg", "image/jpeg", MIB + 1)]);
    expect(onFiles).not.toHaveBeenCalled();
    expect(errorText(zone)).toBe(LABELS.tooLarge);
  });

  it("takes one file: of a drop of several, the first", async () => {
    const { onFiles, zone } = await renderDrop();
    const png = file("logo.png", "image/png", 10);
    await drag(zone, "drop", [png, file("party.gif", "image/gif", 10)]);
    expect(onFiles).toHaveBeenCalledExactlyOnceWith([png]);
    expect(errorText(zone)).toBe("");
    // The first decides: a GIF first is refused, whatever follows.
    await drag(zone, "drop", [file("party.gif", "image/gif", 10), png]);
    expect(onFiles).toHaveBeenCalledOnce();
    expect(errorText(zone)).toBe(LABELS.wrongType);
  });

  it("offers one file in the chooser", async () => {
    const { input } = await renderDrop();
    expect(input.multiple).toBe(false);
  });

  it("matches extensions and wildcards in accept, as the chooser does", async () => {
    const { onFiles, zone } = await renderDrop({ accept: [".svg", "text/*"] });
    const svg = file("mark.SVG", "", 10);
    const csv = file("data.csv", "text/csv", 10);
    await drag(zone, "drop", [svg]);
    await drag(zone, "drop", [csv]);
    expect(onFiles.mock.calls).toEqual([[[svg]], [[csv]]]);
  });

  it("a click anywhere on the zone opens the chooser, once", async () => {
    const opened = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});
    const { zone, box } = await renderDrop();
    await click(box.querySelector("svg")!.parentElement!);
    expect(opened).toHaveBeenCalledOnce();
    await click(zone);
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it("checks a chosen file the same way", async () => {
    const { onFiles, zone, input } = await renderDrop();
    const gif = file("party.gif", "image/gif", 10);
    Object.defineProperty(input, "files", { value: [gif], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onFiles).not.toHaveBeenCalled();
    expect(errorText(zone)).toBe(LABELS.wrongType);
    const png = file("logo.png", "image/png", 10);
    Object.defineProperty(input, "files", { value: [png], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onFiles).toHaveBeenCalledExactlyOnceWith([png]);
    // Emptied, so choosing the same file again is a change again.
    expect(input.value).toBe("");
  });

  it("Enter opens the chooser", async () => {
    const opened = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});
    const { zone } = await renderDrop();
    zone.focus();
    expect(document.activeElement).toBe(zone);
    // A native button: the browser clicks it on Enter (and Space) unless
    // the key is taken; jsdom does not, so the test does what it does.
    const enter = await press("Enter", {}, zone);
    expect(enter.defaultPrevented).toBe(false);
    await click(zone);
    expect(opened).toHaveBeenCalledOnce();
  });

  it("shows the dragging state only while files are over it", async () => {
    const { zone, box } = await renderDrop();
    const over = await drag(zone, "dragenter", []);
    expect(over.defaultPrevented).toBe(true);
    expect(box.hasAttribute("data-dragging")).toBe(true);
    // Moving onto its own icon or text keeps it.
    const icon = box.querySelector("svg")!;
    await drag(icon, "dragenter", []);
    await drag(zone, "dragleave", []);
    expect(box.hasAttribute("data-dragging")).toBe(true);
    await drag(icon, "dragleave", []);
    expect(box.hasAttribute("data-dragging")).toBe(false);
  });

  it("a caller's error wins over its own refusal", async () => {
    const { zone, box } = await renderDrop({ error: "The upload failed." });
    expect(errorText(zone)).toBe("The upload failed.");
    expect(box.hasAttribute("data-invalid")).toBe(true);
  });

  it("disabled ignores a drop", async () => {
    const opened = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});
    const { onFiles, zone, box } = await renderDrop({ disabled: true });
    expect(zone.disabled).toBe(true);
    const enter = await drag(zone, "dragenter", []);
    // Still taken, so the browser does not open the file instead.
    expect(enter.defaultPrevented).toBe(true);
    expect(box.hasAttribute("data-dragging")).toBe(false);
    const drop = await drag(zone, "drop", [file("logo.png", "image/png", 10)]);
    expect(drop.defaultPrevented).toBe(true);
    expect(onFiles).not.toHaveBeenCalled();
    await click(zone);
    await click(box);
    expect(opened).not.toHaveBeenCalled();
  });

  it("catches drops beside it while any FileDrop is mounted, and no longer once the last unmounts", async () => {
    const first = await renderDrop();
    const second = await mount(
      <FileDrop
        label="Logo"
        buttonLabel="Choose file"
        accept={["image/png"]}
        maxBytes={MIB}
        onFiles={() => {}}
        labels={LABELS}
      />,
    );
    const beside = document.createElement("div");
    document.body.append(beside);
    const dropBeside = () =>
      drag(beside, "drop", [file("logo.png", "image/png", 1)]);
    expect((await dropBeside()).defaultPrevented).toBe(true);
    // One of two gone: the other still catches.
    await second.unmount();
    expect((await dropBeside()).defaultPrevented).toBe(true);
    // The last gone: the browser's way again.
    const zone = first.zone;
    await cleanup();
    expect(zone.isConnected).toBe(false);
    document.body.append(beside);
    expect((await dropBeside()).defaultPrevented).toBe(false);
  });

  it("leaves a drop on another file input to that input", async () => {
    await renderDrop();
    const other = document.createElement("input");
    other.type = "file";
    document.body.append(other);
    const drop = await drag(other, "drop", [file("logo.png", "image/png", 1)]);
    expect(drop.defaultPrevented).toBe(false);
  });

  it("keeps a file dropped beside it from replacing the page", async () => {
    await renderDrop();
    const beside = document.createElement("div");
    document.body.append(beside);
    const drop = await drag(beside, "drop", [file("logo.png", "image/png", 1)]);
    expect(drop.defaultPrevented).toBe(true);
    // A drag that is not of files (text, a link) keeps the browser's way.
    const text = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(text, "dataTransfer", {
      value: { types: ["text/plain"], files: [] },
    });
    beside.dispatchEvent(text);
    expect(text.defaultPrevented).toBe(false);
  });
});
