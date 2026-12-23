// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { Checkbox } from "./checkbox";
import { StatusChip } from "./status-chip";

afterEach(cleanup);

const noop = () => {};
const control = (html: string) =>
  html.match(/<[a-z]+[^>]*role="checkbox"[^>]*>/)?.[0] ?? "";

describe("Checkbox", () => {
  it("is a checkbox named by its visible label, inside a <label>", () => {
    const html = renderToStaticMarkup(
      <Checkbox
        checked
        onCheckedChange={noop}
        label="Include archived sources"
      />,
    );
    expect(html).toMatch(/^<label/);
    const box = control(html);
    expect(box).toContain('aria-checked="true"');
    const labelledBy = box.match(/aria-labelledby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${labelledBy}"[^>]*>Include archived sources<`),
    );
  });

  it("unchecked, disabled and described", () => {
    const html = renderToStaticMarkup(
      <Checkbox
        checked={false}
        onCheckedChange={noop}
        label="x"
        description="Shown greyed out in lists"
        disabled
      />,
    );
    const box = control(html);
    expect(box).toContain('aria-checked="false"');
    expect(box).toContain('aria-disabled="true"');
    const describedBy = box.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${describedBy}"[^>]*>Shown greyed out in lists<`),
    );
  });

  it("is read-only: marked, not disabled", () => {
    const html = renderToStaticMarkup(
      <Checkbox checked onCheckedChange={noop} label="x" readOnly />,
    );
    expect(control(html)).toContain('aria-readonly="true"');
    expect(control(html)).not.toContain("aria-disabled");
  });

  it("works uncontrolled in a form: a named hidden checkbox", () => {
    const html = renderToStaticMarkup(
      <Checkbox defaultChecked name="archived" label="Include archived" />,
    );
    expect(control(html)).toContain('aria-checked="true"');
    expect(html).toMatch(/<input[^>]*name="archived"[^>]*checked=""/);
  });

  it("read-only: a muted box that keeps its 3:1 border, ticked in the muted ink", () => {
    const classes = (html: string) =>
      /class="([^"]*)"/.exec(control(html))?.[1]?.split(/\s+/) ?? [];
    const enabled = classes(
      renderToStaticMarkup(
        <Checkbox checked={false} onCheckedChange={noop} label="x" />,
      ),
    );
    const readOnly = classes(
      renderToStaticMarkup(
        <Checkbox checked={false} onCheckedChange={noop} label="x" readOnly />,
      ),
    );
    // The same classes (the state comes from data-readonly): a muted fill
    // only read-only applies, and no read-only border that would replace
    // the --ink-faint one (3:1 on the surfaces, tokens.test.ts).
    expect(readOnly).toEqual(enabled);
    expect(readOnly).toContain("shadow-[inset_0_0_0_1.5px_var(--ink-faint)]");
    expect(readOnly).toContain("data-readonly:not-data-checked:bg-fill");
    expect(readOnly.filter((c) => /^data-readonly:.*shadow/.test(c))).toEqual(
      [],
    );
    expect(readOnly).toContain("data-readonly:data-checked:bg-ink-muted");
  });

  it("read-only: a click on the box or its text changes nothing", async () => {
    const onCheckedChange = vi.fn();
    await mount(
      <Checkbox
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Weekly digest"
        readOnly
      />,
    );
    const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(box.getAttribute("aria-readonly")).toBe("true");
    await click(box);
    await click(document.querySelector("label")!);
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(box.getAttribute("aria-checked")).toBe("false");
  });

  describe("disabled with a reason (a checkbox row that cannot be ticked)", () => {
    it("stays in the tab order, is described by the reason and changes nothing", async () => {
      const onCheckedChange = vi.fn();
      await mount(
        <Checkbox
          checked={false}
          onCheckedChange={onCheckedChange}
          label="Stripe production"
          description="3 apps · Mobile"
          disabled
          disabledReason="Already in another App Portfolio."
          name="source"
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      expect(box.getAttribute("aria-disabled")).toBe("true");
      expect(box.tabIndex).toBe(0);
      const described = box.getAttribute("aria-describedby")!.split(" ");
      expect(described).toHaveLength(2);
      expect(document.getElementById(described[1]!)!.textContent).toBe(
        "Already in another App Portfolio.",
      );
      await click(document.querySelector("label")!);
      expect(onCheckedChange).not.toHaveBeenCalled();
      expect(box.getAttribute("aria-checked")).toBe("false");
      // Nothing is submitted for a row that cannot be used.
      expect(document.querySelector('input[name="source"]')).toBeNull();
    });

    it("dims the box only: the label, description and reason stay legible", () => {
      const html = renderToStaticMarkup(
        <Checkbox
          label="Stripe production"
          disabled
          disabledReason="Already in another App Portfolio."
        />,
      );
      const doc = new DOMParser().parseFromString(html, "text/html");
      const reason = doc.querySelector('[data-slot="checkbox-reason"]')!;
      expect(reason.textContent).toBe("Already in another App Portfolio.");
      for (const text of doc.querySelectorAll(
        '[data-slot="checkbox-field"] span span',
      ))
        expect(text.className).not.toContain("opacity");
      expect(doc.querySelector('[data-slot="checkbox"]')!.className).toContain(
        "opacity-45",
      );
      const row = doc.querySelector('[data-slot="checkbox-field"]')!;
      expect(row.getAttribute("data-disabled")).toBe("");
      expect(row.className).not.toMatch(/(^|\s)has-data-disabled:opacity-45/);
    });

    it("a reason without disabled is ignored", () => {
      const html = renderToStaticMarkup(
        <Checkbox label="Stripe" disabledReason="Not shown." />,
      );
      expect(html).not.toContain("Not shown.");
      expect(html).not.toContain("aria-disabled");
    });
  });

  describe("disabled with a reason, by keyboard and as screen readers hear it", () => {
    it("is not announced as read-only, and Space on the focused box changes nothing", async () => {
      const onCheckedChange = vi.fn();
      await mount(
        <Checkbox
          checked={false}
          onCheckedChange={onCheckedChange}
          label="Lobby"
          disabled
          disabledReason="Revoked screens show nothing."
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      expect(box.hasAttribute("aria-readonly")).toBe(false);
      expect(box.getAttribute("aria-disabled")).toBe("true");
      box.focus();
      expect(document.activeElement).toBe(box);
      await press(" ");
      await act(async () => {
        box.dispatchEvent(
          new KeyboardEvent("keyup", { key: " ", bubbles: true }),
        );
      });
      await click(box);
      expect(onCheckedChange).not.toHaveBeenCalled();
      expect(box.getAttribute("aria-checked")).toBe("false");
    });

    it("an uncontrolled box keeps its first state", async () => {
      await mount(
        <Checkbox
          defaultChecked
          label="Lobby"
          disabled
          disabledReason="Revoked screens show nothing."
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      await click(box);
      expect(box.getAttribute("aria-checked")).toBe("true");
    });
  });

  describe("badges (status chips at the row's end)", () => {
    it("sit at the row's end inside the label, read with the description, never focusable", async () => {
      await mount(
        <Checkbox
          label="Lobby left"
          description="Shows Sales"
          badges={<span data-testid="chip">Online</span>}
          data-testid="row-box"
        />,
      );
      const row = document.querySelector<HTMLElement>(
        '[data-slot="checkbox-field"]',
      )!;
      const badges = row.querySelector<HTMLElement>(
        '[data-slot="checkbox-badges"]',
      )!;
      expect(badges.lastElementChild!.getAttribute("data-testid")).toBe("chip");
      // The last part of the row, after the text.
      expect(row.lastElementChild).toBe(badges);
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      const described = box.getAttribute("aria-describedby")!.split(" ");
      expect(described).toHaveLength(2);
      expect(document.getElementById(described[1]!)).toBe(badges);
      expect(badges.querySelector("[tabindex], button, a, input")).toBeNull();
      expect(row.className).toContain("min-h-11");
      // A long chip ("Last opened 2 hours ago") wraps at a word on a
      // phone instead of being cut (StatusChip's --truncate-wrap).
      expect(badges.className).toContain("[--truncate-wrap:normal]");
    });

    it("a real StatusChip in the badges takes no focus", async () => {
      await mount(
        <Checkbox
          label="Lobby left"
          badges={<StatusChip tone="ok">Online</StatusChip>}
        />,
      );
      const badges = document.querySelector<HTMLElement>(
        '[data-slot="checkbox-badges"]',
      )!;
      expect(badges.textContent).toBe("Online");
      expect(
        badges.querySelector("[tabindex], button, a, input, select, textarea"),
      ).toBeNull();
    });

    it("a click on a badge ticks the row, as on its text", async () => {
      const onCheckedChange = vi.fn();
      await mount(
        <Checkbox
          checked={false}
          onCheckedChange={onCheckedChange}
          label="Lobby left"
          badges={<span data-testid="chip">Online</span>}
        />,
      );
      await click(document.querySelector('[data-testid="chip"]')!);
      expect(onCheckedChange).toHaveBeenCalledWith(true);
    });
  });

  describe("error and required (a box that must be ticked)", () => {
    it("is invalid, required and described by its error, the last line inside the label", () => {
      const html = renderToStaticMarkup(
        <Checkbox
          defaultChecked={false}
          name="terms"
          required
          label="I agree"
          description="Read them first"
          error="Tick the box to go on."
        />,
      );
      const box = control(html);
      expect(box).toContain('aria-invalid="true"');
      expect(box).toContain('aria-required="true"');
      const described = box.match(/aria-describedby="([^"]*)"/)![1]!.split(" ");
      expect(described).toHaveLength(2);
      // The description first, then the error.
      expect(html).toMatch(
        new RegExp(`id="${described[0]}"[^>]*>Read them first<`),
      );
      expect(html).toMatch(
        new RegExp(
          `id="${described[1]}" data-slot="checkbox-error"[^>]*>.*Tick the box to go on.</span></span>`,
        ),
      );
      expect(html).toMatch(/<\/label>$/);
      const input = html.match(/<input[^>]*name="terms"[^>]*>/)![0];
      expect(input).toContain('required=""');
    });

    it("without an error: not invalid, no error line", () => {
      const html = renderToStaticMarkup(
        <Checkbox defaultChecked={false} label="I agree" />,
      );
      expect(control(html)).not.toContain("aria-invalid");
      expect(control(html)).not.toContain("aria-required");
      expect(html).not.toContain("checkbox-error");
    });

    it("a link in the label is followed, not a tick; the text ticks; the name is the whole label", async () => {
      await mount(
        <Checkbox
          defaultChecked={false}
          label={
            <>
              I agree to the <a href="#terms">Terms</a>.
            </>
          }
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      const labelledBy = box.getAttribute("aria-labelledby")!;
      expect(document.getElementById(labelledBy)!.textContent).toBe(
        "I agree to the Terms.",
      );
      await click(document.querySelector("a")!);
      expect(box.getAttribute("aria-checked")).toBe("false");
      await click(document.getElementById(labelledBy)!);
      expect(box.getAttribute("aria-checked")).toBe("true");
    });

    it("a click on the error line does not tick the box; the label text does", async () => {
      const onCheckedChange = vi.fn();
      await mount(
        <Checkbox
          checked={false}
          onCheckedChange={onCheckedChange}
          label="I agree"
          error="Tick the box to go on."
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      const error = document.getElementById(
        box.getAttribute("aria-describedby")!,
      )!;
      expect(error.dataset.slot).toBe("checkbox-error");
      await click(error);
      await click(error.querySelector("span") ?? error);
      expect(onCheckedChange).not.toHaveBeenCalled();
      await click(
        document.getElementById(box.getAttribute("aria-labelledby")!)!,
      );
      expect(onCheckedChange).toHaveBeenCalledWith(true);
    });

    it("a click on the description ticks the box, as the label's text does (list rows)", async () => {
      const onCheckedChange = vi.fn();
      await mount(
        <Checkbox
          checked={false}
          onCheckedChange={onCheckedChange}
          label="Lobby"
          description="Ground floor"
        />,
      );
      const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
      await click(
        document.getElementById(box.getAttribute("aria-describedby")!)!,
      );
      expect(onCheckedChange).toHaveBeenCalledWith(true);
    });
  });
});
