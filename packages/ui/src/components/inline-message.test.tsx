// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { InlineMessage, type InlineMessageTone } from "./inline-message";
import { Icon, type IconName } from "./icon";

afterEach(cleanup);

const render = (node: React.ReactNode) => renderToStaticMarkup(node);

/** The glyph's own drawing (inside its svg), to tell one icon from another. */
const glyph = (name: IconName) =>
  render(<Icon name={name} size={14} />).match(/<svg[^>]*>(.*)<\/svg>/s)![1]!;

/** The classes of the first element whose tag and attributes match. */
function classesOf(html: string, pattern: RegExp): string[] {
  const element = html.match(pattern)?.[0] ?? "";
  return (element.match(/\sclass="([^"]*)"/)?.[1] ?? "").split(" ");
}

/*
 * The field error's look before InlineMessage drew it (field-message.tsx,
 * FIELD_ERROR and FieldErrorText): one look for an error under a field
 * and an error anywhere else.
 */
const FIELD_ERROR_LOOK = {
  line: "m-0 flex items-start gap-1.5 text-xs leading-4 font-[540] break-words text-bad",
  icon: "mt-px shrink-0",
  text: "min-w-0",
};

describe("InlineMessage", () => {
  it.each<[InlineMessageTone, IconName | null]>([
    ["muted", null],
    ["warn", "warning"],
    ["bad", "error"],
  ])("%s: its icon by default", (tone, icon) => {
    const html = render(<InlineMessage tone={tone}>Text</InlineMessage>);
    if (icon === null) expect(html).not.toContain("<svg");
    else {
      expect(html).toMatch(/^<span[^>]*><svg[^>]*aria-hidden="true"/);
      expect(html).toContain(glyph(icon));
    }
  });

  it("muted takes its icon on request; warn and bad always keep theirs", () => {
    expect(
      render(
        <InlineMessage tone="muted" icon>
          Text
        </InlineMessage>,
      ),
    ).toContain(glyph("info"));
    expect(
      render(
        <InlineMessage tone="muted" icon={false}>
          Text
        </InlineMessage>,
      ),
    ).not.toContain("<svg");
    // Without its icon a warning reads as body text: the type refuses it.
    const refused = (
      // @ts-expect-error warn and bad keep their icon
      <InlineMessage tone="warn" icon={false}>
        Text
      </InlineMessage>
    );
    expect(render(refused)).toContain(glyph("warning"));
    const bad = (
      // @ts-expect-error warn and bad keep their icon
      <InlineMessage tone="bad" icon={false}>
        Text
      </InlineMessage>
    );
    expect(render(bad)).toContain(glyph("error"));
  });

  it("an empty status line keeps its role and shows nothing; its text arrives inside the same element", async () => {
    const view = (text: string | null) => (
      <InlineMessage tone="muted" live="status" data-testid="upload">
        {text}
      </InlineMessage>
    );
    const { rerender } = await mount(view(null));
    const line = document.querySelector<HTMLElement>('[data-testid="upload"]')!;
    expect(line.getAttribute("role")).toBe("status");
    // No visible content: no icon, no text, and out of the layout.
    expect(line.childNodes).toHaveLength(0);
    expect(line.className.split(" ")).toContain("empty:absolute");
    await rerender(view("Uploading…"));
    expect(document.querySelector('[data-testid="upload"]')).toBe(line);
    expect(line.textContent).toBe("Uploading…");
    await rerender(view(""));
    expect(document.querySelector('[data-testid="upload"]')).toBe(line);
    expect(line.childNodes).toHaveLength(0);
  });

  it('live: role="status", role="alert", or none', () => {
    expect(
      render(
        <InlineMessage tone="muted" live="status">
          Uploading…
        </InlineMessage>,
      ),
    ).toMatch(/^<span[^>]* role="status"/);
    expect(
      render(
        <InlineMessage tone="bad" live="alert">
          Could not load.
        </InlineMessage>,
      ),
    ).toMatch(/^<span[^>]* role="alert"/);
    expect(
      render(<InlineMessage tone="warn">Check this.</InlineMessage>),
    ).not.toContain("role=");
  });

  it("the action is a button named by its label, after the text, and calls onAction", async () => {
    const onAction = vi.fn();
    await mount(
      <InlineMessage
        tone="bad"
        live="alert"
        action={{ label: "Try again", onAction }}
      >
        The values could not be loaded.
      </InlineMessage>,
    );
    const message = document.querySelector<HTMLElement>(
      '[data-slot="inline-message"]',
    )!;
    const button = message.querySelector("button")!;
    expect(button.getAttribute("type")).toBe("button");
    expect(button.textContent).toBe("Try again");
    // After the text, in the reading order.
    expect(message.textContent).toBe(
      "The values could not be loaded. Try again",
    );
    await click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
    button.focus();
    await press("Enter", {}, button);
    // A native button: Enter clicks it in a browser (jsdom: the click above).
    expect(document.activeElement).toBe(button);
  });

  it("bad has the field error's look and the error icon", () => {
    const html = render(<InlineMessage tone="bad">Fehlt.</InlineMessage>);
    const line = classesOf(html, /^<span[^>]*>/);
    for (const name of FIELD_ERROR_LOOK.line.split(" "))
      expect(line).toContain(name);
    expect(classesOf(html, /<svg[^>]*>/)).toEqual(
      expect.arrayContaining(FIELD_ERROR_LOOK.icon.split(" ")),
    );
    expect(html).toContain(glyph("error"));
    expect(html).toMatch(
      new RegExp(`<span class="${FIELD_ERROR_LOOK.text}">Fehlt\\.</span>`),
    );
  });

  it("warn is the warning ink with the warning icon; muted the muted ink, hyphenated", () => {
    const warn = classesOf(
      render(<InlineMessage tone="warn">x</InlineMessage>),
      /^<span[^>]*>/,
    );
    expect(warn).toContain("text-warn-ink");
    expect(warn).toContain("font-[540]");
    expect(warn).not.toContain("hyphens-auto");
    const muted = classesOf(
      render(<InlineMessage tone="muted">x</InlineMessage>),
      /^<span[^>]*>/,
    );
    expect(muted).toContain("text-ink-muted");
    expect(muted).not.toContain("font-[540]");
    expect(muted).toContain("hyphens-auto");
  });

  it("the action may wrap at its spaces, starting at its own start, in a column narrower than its label", () => {
    // A 64 px rail: "Zu Hochformat-TV wechseln" is wider than the column.
    // The action stays one control; its words wrap inside it, so it never
    // runs past the column's edge.
    const html = render(
      <InlineMessage
        tone="muted"
        action={{ label: "Zu Hochformat-TV wechseln", onAction: () => {} }}
      >
        Widgets fügst du im primären Format hinzu.
      </InlineMessage>,
    );
    const button = /<button[^>]*class="([^"]*)"/.exec(html)![1]!.split(" ");
    expect(button).not.toContain("whitespace-nowrap");
    expect(button).toContain("text-start");
  });

  it("an action word wider than the column breaks inside the word, in every tone (not left to hyphenation)", () => {
    // "Fehlerbehebung" alone is wider than a 64 px column; a warning or an
    // error is never hyphenated, and an engine without a language's
    // hyphenation (WebKit's German) does not hyphenate a note either: the
    // word breaks inside itself only then, so it never runs past the
    // column (its min-content is no wider than the column).
    for (const tone of ["muted", "warn", "bad"] as const) {
      const html = render(
        <InlineMessage
          tone={tone}
          action={{ label: "Fehlerbehebung", onAction: () => {} }}
        >
          Nicht verbunden.
        </InlineMessage>,
      );
      const button = /<button[^>]*class="([^"]*)"/.exec(html)![1]!.split(" ");
      expect(button, tone).toContain("[overflow-wrap:anywhere]");
    }
  });

  it("lang marks the text, not the action", () => {
    const html = render(
      <InlineMessage
        tone="bad"
        lang="en"
        action={{ label: "Erneut versuchen", onAction: () => {} }}
      >
        vendor not found
      </InlineMessage>,
    );
    expect(html).toMatch(/<span lang="en">vendor not found<\/span>/);
    expect(html).not.toMatch(/<button[^>]*lang=/);
  });

  it("passes native attributes to its root and marks its tone", () => {
    const html = render(
      <InlineMessage
        tone="warn"
        id="note"
        data-testid="note"
        aria-label="Warning"
      >
        Text
      </InlineMessage>,
    );
    const root = html.match(/^<span[^>]*>/)![0];
    expect(root).toContain('id="note"');
    expect(root).toContain('data-testid="note"');
    expect(root).toContain('aria-label="Warning"');
    expect(root).toContain('data-slot="inline-message"');
    expect(root).toContain('data-tone="warn"');
  });

  it("follows the package's prop naming", () => {
    const source = readFileSync(
      join(import.meta.dirname, "inline-message.tsx"),
      "utf8",
    );
    const props = source
      .slice(
        source.indexOf("export type InlineMessageProps"),
        source.indexOf("export function InlineMessage"),
      )
      .replace(/\/\*[\s\S]*?\*\//g, "");
    // The text is its children, the button's words its `label`; none of
    // the names the package replaced (prop-naming.test.ts).
    expect(props).toMatch(
      /\baction\?: \{\s*label: string;\s*onAction: \(\) => void;?\s*\}/,
    );
    expect(props).toMatch(/\bchildren: ReactNode/);
    expect(props).not.toMatch(/\b(text|message|note|hint|caption|role)\??:/);
  });
});
