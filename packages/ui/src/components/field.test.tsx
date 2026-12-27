// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Field, FieldLabel } from "./field";
import { Input } from "./input";
import { Select } from "./select";
import { Verbatim } from "./verbatim";

const render = (node: React.ReactNode) => renderToStaticMarkup(node);

/** The value of one attribute on the first element matching `tag`. */
function attr(html: string, tag: string, name: string): string | undefined {
  const element = html.match(new RegExp(`<${tag}\\b[^>]*>`))?.[0] ?? "";
  return element.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** The text of the element carrying `id="…"` (tags inside it dropped). */
function byId(html: string, id: string): string {
  const match = html.match(
    new RegExp(`<(\\w+)[^>]*\\sid="${id}"[^>]*>(.*?)</\\1>`, "s"),
  );
  return (match?.[2] ?? "").replace(/<[^>]*>/g, "");
}

describe("Field", () => {
  it("labels its control: label for = control id", () => {
    const html = render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    const id = attr(html, "input", "id");
    expect(id).toBeTruthy();
    expect(attr(html, "label", "for")).toBe(id);
    expect(html).toMatch(/<label[^>]*>Name/);
  });

  it("takes a label with a Verbatim, which still names the control", () => {
    const html = render(
      <Field
        label={
          <>
            Type <Verbatim>Acme-Labs</Verbatim> to confirm
          </>
        }
      >
        <Input />
      </Field>,
    );
    const label = html.match(/<label[^>]*>(.*?)<\/label>/s)?.[1] ?? "";
    expect(label.replace(/<[^>]*>/g, "")).toBe("Type Acme-Labs to confirm");
    expect(label).toContain("hyphens-none");
    expect(attr(html, "label", "for")).toBe(attr(html, "input", "id"));
  });

  it("with an error, marks the control invalid and links the message", () => {
    const html = render(
      <Field
        label="API key"
        description="Find it under Developers."
        error="This key was revoked."
      >
        <Input defaultValue="sk_live_4eC3" />
      </Field>,
    );
    expect(attr(html, "input", "aria-invalid")).toBe("true");
    const described = attr(html, "input", "aria-describedby") ?? "";
    expect(described.split(" ")).toHaveLength(1);
    expect(byId(html, described)).toContain("This key was revoked.");
    // The error takes the description's place (mockup): it is not shown.
    expect(html).not.toContain("Find it under Developers.");
  });

  it("a warning is described by the control and sets no aria-invalid", () => {
    const html = render(
      <Field
        label="Accent"
        description="Charts and highlighted figures."
        warning="3.4:1 on the background: hard to read on a TV."
      >
        <Input defaultValue="#d9a400" />
      </Field>,
    );
    expect(attr(html, "input", "aria-invalid")).toBeUndefined();
    expect(html).not.toContain("data-invalid");
    const described = (attr(html, "input", "aria-describedby") ?? "").split(
      " ",
    );
    expect(described).toHaveLength(1);
    expect(byId(html, described[0]!)).toBe(
      "3.4:1 on the background: hard to read on a TV.",
    );
    // In the warning tone, with its icon, in the live line (announced
    // when it appears), and in the description's place.
    expect(html).toMatch(
      /aria-live="polite"[^>]*><span[^>]*data-tone="warn"[^>]*><svg/,
    );
    expect(html).not.toContain("Charts and highlighted figures.");
  });

  it("an error wins over a warning", () => {
    const html = render(
      <Field
        label="Accent"
        warning="3.4:1: hard to read."
        error="1.8:1: too low. Pick a darker colour."
      >
        <Input />
      </Field>,
    );
    expect(attr(html, "input", "aria-invalid")).toBe("true");
    const described = attr(html, "input", "aria-describedby") ?? "";
    expect(described.split(" ")).toHaveLength(1);
    expect(byId(html, described)).toBe("1.8:1: too low. Pick a darker colour.");
    expect(html).not.toContain("hard to read");
    expect(html).toContain('data-tone="bad"');
  });

  it("keepDescription keeps the description beside a warning too", () => {
    const html = render(
      <Field label="Name" description="12/40" warning="Long." keepDescription>
        <Input />
      </Field>,
    );
    const described = (attr(html, "input", "aria-describedby") ?? "").split(
      " ",
    );
    expect(described.map((id) => byId(html, id))).toEqual(["12/40", "Long."]);
  });

  it("keepDescription: the description stays, the error follows it, both describe the control", () => {
    const html = render(
      <Field
        label="Text"
        description="523/500 characters"
        error="At most 500 characters."
        keepDescription
      >
        <Input defaultValue="long" />
      </Field>,
    );
    expect(attr(html, "input", "aria-invalid")).toBe("true");
    const described = (attr(html, "input", "aria-describedby") ?? "").split(
      " ",
    );
    expect(described).toHaveLength(2);
    expect(byId(html, described[0]!)).toContain("523/500 characters");
    expect(byId(html, described[1]!)).toContain("At most 500 characters.");
    expect(html.indexOf("523/500 characters")).toBeLessThan(
      html.indexOf("At most 500 characters."),
    );
  });

  it("marks an error in another language with lang, and only then", () => {
    const marked = render(
      <Field label="Anbieternummer" error="vendor not found" errorLang="en">
        <Input />
      </Field>,
    );
    expect(marked).toMatch(/<span[^>]*lang="en"[^>]*>vendor not found<\/span>/);
    const plain = render(
      <Field label="Anbieternummer" error="Fehlt.">
        <Input />
      </Field>,
    );
    expect(plain).not.toContain("lang=");
  });

  it("does not rely on colour alone for the error", () => {
    const html = render(
      <Field label="Name" error="Give the source a name.">
        <Input />
      </Field>,
    );
    // An icon before the text, hidden from assistive technology.
    expect(html).toMatch(
      /<svg[^>]*aria-hidden="true"[^>]*>.*Give the source a name\./s,
    );
  });

  it("announces an error that appears: the message sits in a live region", () => {
    const empty = render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    // The region is there before any error, so adding text is announced.
    expect(empty).toContain('aria-live="polite"');
    expect(attr(empty, "input", "aria-invalid")).toBeUndefined();
  });

  it("with a description and no error, links the description", () => {
    const html = render(
      <Field
        label="Project"
        description="Limits which dashboards can use this source."
      >
        <Input />
      </Field>,
    );
    const described = attr(html, "input", "aria-describedby") ?? "";
    expect(byId(html, described)).toContain(
      "Limits which dashboards can use this source.",
    );
    expect(attr(html, "input", "aria-invalid")).toBeUndefined();
  });

  it("renders the optional marker next to the label", () => {
    const html = render(
      <Field label="Project" optionalLabel="optional">
        <Input />
      </Field>,
    );
    expect(html).toMatch(
      /<label[^>]*>Project\s*<span[^>]*>optional<\/span><\/label>/,
    );
  });

  it("keeps the child's own id and merges its aria-describedby", () => {
    const html = render(
      <Field label="Name" description="Shown on screens.">
        <Input id="source-name" aria-describedby="name-counter" />
      </Field>,
    );
    expect(attr(html, "input", "id")).toBe("source-name");
    expect(attr(html, "label", "for")).toBe("source-name");
    const ids = (attr(html, "input", "aria-describedby") ?? "").split(" ");
    expect(ids[0]).toBe("name-counter");
    expect(ids).toHaveLength(2);
    expect(byId(html, ids[1]!)).toContain("Shown on screens.");
  });

  it("gives each field its own ids", () => {
    const html = render(
      <>
        <Field label="A" description="a">
          <Input />
        </Field>
        <Field label="B" description="b">
          <Input />
        </Field>
      </>,
    );
    const ids = [...html.matchAll(/<input[^>]*\sid="([^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("names a Select through its label", () => {
    const html = render(
      <Field label="Provider" error="Choose a provider.">
        <Select
          options={[{ value: "stripe", label: "Stripe" }]}
          value={null}
          onValueChange={() => {}}
          placeholder="Choose…"
        />
      </Field>,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    const id = trigger.match(/\sid="([^"]*)"/)?.[1];
    expect(id).toBeTruthy();
    expect(attr(html, "label", "for")).toBe(id);
    expect(trigger).toContain('aria-invalid="true"');
    expect(trigger).toMatch(/aria-describedby="[^"]+"/);
  });

  it("keeps the empty live region in the accessibility tree", () => {
    const html = render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    const region = html.match(/<p[^>]*aria-live="polite"[^>]*>/)?.[0] ?? "";
    expect(region).toBeTruthy();
    // Not display:none while empty: only taken out of the layout.
    expect(region).not.toMatch(/\b(empty:)?hidden\b/);
    expect(region).toContain("empty:absolute");
  });

  it("dims the label when its control is disabled", () => {
    const html = render(
      <Field label="Name">
        <Input disabled />
      </Field>,
    );
    expect(html).toMatch(/<label[^>]*class="[^"]*\bopacity-45\b/);
    const enabled = render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    expect(enabled).not.toMatch(/<label[^>]*class="[^"]*\bopacity-45\b/);
  });

  it("labelHidden: the label still names the control but is visually hidden", () => {
    const html = render(
      <Field label="Type" labelHidden description="Suggested by the test.">
        <Select
          options={[{ value: "text", label: "Text" }]}
          value="text"
          onValueChange={() => {}}
        />
      </Field>,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    const id = trigger.match(/\sid="([^"]*)"/)?.[1];
    expect(attr(html, "label", "for")).toBe(id);
    expect(html).toMatch(/<label[^>]*class="[^"]*\bsr-only\b[^"]*"[^>]*>Type/);
    // The description line stays, tied to the control.
    const described = trigger.match(/aria-describedby="([^"]*)"/)?.[1] ?? "";
    expect(byId(html, described)).toBe("Suggested by the test.");
    const shown = render(
      <Field label="Type">
        <Input />
      </Field>,
    );
    expect(shown).not.toContain("sr-only");
  });

  it("actions: controls at the end of the label row, outside the label", () => {
    const html = render(
      <Field
        label="Formula"
        actions={<button type="button">Visual</button>}
        description="Use the column names."
      >
        <Input />
      </Field>,
    );
    const row = html.match(
      /<div[^>]*data-slot="field-label-row"[^>]*>(.*?)<\/div>/s,
    );
    expect(row).not.toBeNull();
    // Label first, then the actions; the button is not part of the name.
    expect(row![1]).toMatch(/^<label[^>]*>Formula<\/label><button[^>]*>Visual/);
    expect(attr(html, "label", "for")).toBe(attr(html, "input", "id"));
    // Without actions there is no row around the label.
    const plain = render(
      <Field label="Formula">
        <Input />
      </Field>,
    );
    expect(plain).not.toContain("field-label-row");
  });

  it("labelHidden with actions: the actions keep the row's end, as with a shown label", () => {
    const html = render(
      <Field
        label="Formula"
        labelHidden
        actions={<button type="button">Visual</button>}
      >
        <Input />
      </Field>,
    );
    const row =
      html.match(/<div[^>]*data-slot="field-label-row"[^>]*>/)?.[0] ?? "";
    // The hidden label takes no room: the row ends at its end, not where
    // the label would have stood.
    expect(row).toMatch(/class="[^"]*\bjustify-end\b/);
    expect(row).not.toMatch(/\bjustify-between\b/);
    expect(html).toMatch(
      /<label[^>]*class="[^"]*\bsr-only\b[^"]*"[^>]*>Formula/,
    );
    const shown = render(
      <Field label="Formula" actions={<button type="button">Visual</button>}>
        <Input />
      </Field>,
    );
    expect(shown).toMatch(
      /data-slot="field-label-row" class="[^"]*\bjustify-between\b/,
    );
  });

  it("FieldLabel alone names a group by its id, in Field's look, with its actions", () => {
    const html = render(
      <FieldLabel
        label="Condition"
        id="condition-label"
        actions={<button type="button">Formula</button>}
      />,
    );
    // No control to point at: a plain text with an id (aria-labelledby).
    expect(html).toMatch(
      /<span id="condition-label" data-slot="field-label" class="[^"]*\bfont-\[560\][^"]*">Condition<\/span>/,
    );
    expect(html).toContain('data-slot="field-label-row"');
    expect(html).not.toContain("<label");
  });

  it("with actionsAfterControl the action is after the control in the DOM and still in the label row's grid area", () => {
    const doc = new DOMParser().parseFromString(
      render(
        <Field
          label="Password"
          actionsAfterControl
          actions={<a href="/forgot-password">Forgot password?</a>}
          description="At least 8 characters."
        >
          <Input type="password" />
        </Field>,
      ),
      "text/html",
    );
    const field = doc.querySelector<HTMLElement>('[data-slot="field"]')!;
    const input = field.querySelector("input")!;
    const link = field.querySelector("a")!;
    const label = field.querySelector("label")!;
    // DOM (and so tab) order: label, control, then the action.
    expect(
      input.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // To the eye: the field is a grid, label and action share its first
    // row (the action at its end), the control spans the second.
    expect(field.className).toContain("grid");
    expect(field.className).toContain("grid-cols-[minmax(0,1fr)_auto]");
    // A label that wraps keeps the action on its first line.
    expect(field.className).toMatch(/\bitems-start\b/);
    expect(field.className).not.toMatch(/\bitems-center\b/);
    const actions = field.querySelector<HTMLElement>(
      '[data-slot="field-actions"]',
    )!;
    expect(actions.contains(link)).toBe(true);
    expect(actions.className).toMatch(/\brow-start-1\b/);
    expect(actions.className).toMatch(/\bcol-start-2\b/);
    expect(label.parentElement!.className).toMatch(/\brow-start-1\b/);
    expect(label.parentElement!.className).toMatch(/\bcol-start-1\b/);
    const control = field.querySelector<HTMLElement>(
      '[data-slot="field-control"]',
    )!;
    expect(control.contains(input)).toBe(true);
    expect(control.className).toMatch(/\brow-start-2\b/);
    expect(control.className).toMatch(/\bcol-span-2\b/);
    // The label still names the control; the link is no part of the name.
    expect(label.htmlFor).toBe(input.id);
    expect(label.textContent).toBe("Password");
    // The description spans the row under the control.
    expect(field.className).toContain(
      "*:data-[slot=field-description]:col-span-2",
    );
    expect(
      field.querySelector('[data-slot="field-description"]')!.parentElement,
    ).toBe(field);
  });

  it("without actionsAfterControl the action stays in the label row before the control", () => {
    const html = render(
      <Field
        label="Password"
        actions={<a href="/forgot-password">Forgot password?</a>}
      >
        <Input type="password" />
      </Field>,
    );
    expect(html.indexOf("Forgot password?")).toBeLessThan(
      html.indexOf("<input"),
    );
    expect(html).toContain('data-slot="field-label-row"');
  });
});
