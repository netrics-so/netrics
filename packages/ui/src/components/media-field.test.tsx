// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Button } from "./button";
import { InlineMessage } from "./inline-message";
import { MediaField } from "./media-field";
import { Truncate } from "./truncate";

afterEach(cleanup);

const field = (props: { error?: string; description?: string } = {}) => (
  <MediaField
    label="Background"
    {...props}
    preview={<img src="/logo.png" alt="" />}
    summary={
      <>
        <Truncate>Storefront logo.png</Truncate>
        <span>512 × 512 px</span>
      </>
    }
    actions={
      <>
        <Button variant="secondary" size="small">
          Change
        </Button>
        <Button variant="ghost" size="small">
          Remove
        </Button>
      </>
    }
    data-testid="background"
  />
);

const text = (ids: string | null) =>
  (ids ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join(" | ");

describe("MediaField", () => {
  it("the summary row names the image, its size and its actions, and the error is the field's", async () => {
    await mount(
      field({ description: "Shown behind every slide.", error: "Too large." }),
    );
    const group = document.querySelector<HTMLElement>(
      '[data-testid="background"]',
    )!;
    // A group named by the label: entering it, a screen reader says
    // "Background", so "Change" and "Remove" need no name of their own.
    expect(group.getAttribute("role")).toBe("group");
    expect(text(group.getAttribute("aria-labelledby"))).toBe("Background");
    const summary = group.querySelector('[data-slot="media-field-summary"]')!;
    expect(summary.querySelector("img")).not.toBeNull();
    expect(summary.textContent).toBe("Storefront logo.png512 × 512 px");
    const actions = [
      ...group.querySelectorAll('[data-slot="media-field-actions"] button'),
    ].map((button) => button.textContent);
    expect(actions).toEqual(["Change", "Remove"]);
    // The error is the field's: it describes the group, marks it invalid
    // and takes the description's place, in the field error's look.
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(text(group.getAttribute("aria-describedby"))).toBe("Too large.");
    expect(group.textContent).not.toContain("Shown behind every slide.");
    expect(
      group
        .querySelector(
          '[data-slot="field-error"] [data-slot="inline-message"]',
        )!
        .getAttribute("data-tone"),
    ).toBe("bad");
  });

  it("without an error: the description describes the group, nothing is invalid", async () => {
    await mount(field({ description: "Shown behind every slide." }));
    const group = document.querySelector<HTMLElement>('[role="group"]')!;
    expect(group.hasAttribute("aria-invalid")).toBe(false);
    expect(text(group.getAttribute("aria-describedby"))).toBe(
      "Shown behind every slide.",
    );
  });

  it("frames the preview in a fixed square, the summary's first line as the name", () => {
    const html = renderToStaticMarkup(field());
    expect(html).toMatch(
      /data-slot="media-field-preview"[^>]*class="[^"]*\bsize-12\b[^"]*\bshrink-0\b/,
    );
    expect(html).toMatch(
      /data-slot="media-field-text"[^>]*class="[^"]*\bmin-w-0\b[^"]*\bflex-1\b/,
    );
  });

  it("an empty state as a muted InlineMessage does not take the file name's look", () => {
    const html = renderToStaticMarkup(
      <MediaField
        label="Logo"
        preview={null}
        summary={<InlineMessage tone="muted">No logo chosen</InlineMessage>}
        actions={null}
      />,
    );
    const text = html.match(
      /data-slot="media-field-text"[^>]*class="([^"]*)"/,
    )![1]!;
    // The name's look goes to a first child that is not an InlineMessage.
    const nameRules = text
      .split(" ")
      .filter((name) => name.includes("first-child"));
    expect(nameRules.length).toBeGreaterThan(0);
    for (const rule of nameRules)
      expect(rule).toContain(":not([data-slot=inline-message])");
    expect(html).toMatch(/data-tone="muted"[^>]*>.*No logo chosen/);
  });

  it("passes native attributes to its root", () => {
    const html = renderToStaticMarkup(
      <MediaField
        label="Logo"
        preview={null}
        summary="None"
        actions={null}
        id="logo"
        aria-label="Slide logo"
        data-testid="logo"
      />,
    );
    const root = html.match(/^<div[^>]*>/)![0];
    expect(root).toContain('id="logo"');
    expect(root).toContain('aria-label="Slide logo"');
    expect(root).toContain('data-testid="logo"');
    expect(root).toContain('data-slot="media-field"');
  });
});
