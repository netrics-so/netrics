// @vitest-environment jsdom
import { createRef, type ReactNode, type Ref } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  click,
  expectDisabledWithReason,
  keyboardFocus,
  mount,
  press,
  waitFor,
} from "../test/dom";

import { Button, mergeChildProps } from "./button";

afterEach(cleanup);

const render = (node: React.ReactNode) => renderToStaticMarkup(node);

describe("Button", () => {
  it("renders an enabled button without a tooltip as before: no trigger id or mark", () => {
    const html = render(<Button>Save</Button>);
    expect(html).not.toContain("base-ui-");
    expect(html).not.toContain("data-trigger-disabled");
  });

  it("is a primary, default-size <button type=button> by default", () => {
    const html = render(<Button>Save</Button>);
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain('data-variant="primary"');
    expect(html).toContain('data-size="default"');
    expect(html).toMatch(
      /<span class="[^"]*\btruncate\b[^"]*">Save<\/span><\/button>$/,
    );
  });

  it("marks its variant and size", () => {
    for (const variant of ["primary", "secondary", "ghost", "danger"] as const)
      expect(render(<Button variant={variant}>x</Button>)).toContain(
        `data-variant="${variant}"`,
      );
    expect(render(<Button size="small">x</Button>)).toContain(
      'data-size="small"',
    );
  });

  it('tone="danger" on a ghost button: the danger colour, a danger-tinted hover, marked', () => {
    const html = render(
      <Button variant="ghost" tone="danger" icon="trash">
        Delete widget
      </Button>,
    );
    expect(html).toContain('data-tone="danger"');
    const list = html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    expect(list).toContain("text-bad");
    expect(list).toContain("not-aria-disabled:hover:bg-bad-tint");
    expect(list).not.toContain("text-ink");
    // The default tone is unmarked and keeps the ghost's ink.
    const plain = render(<Button variant="ghost">Done</Button>);
    expect(plain).not.toContain("data-tone");
    expect(plain).toContain("text-ink");
  });

  it("size form: the form's width, 48 px below 720 px and 40 px from it", () => {
    const html = render(
      <Button type="submit" size="form">
        Sign in
      </Button>,
    );
    expect(html).toContain('data-size="form"');
    const list = html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    expect(list).toContain("w-full");
    expect(list).toContain("h-10");
    expect(list).toContain("max-phone:h-12");
    // The other sizes keep their height and do not stretch.
    for (const size of ["default", "small"] as const) {
      const other = render(<Button size={size}>x</Button>)
        .match(/^<button[^>]* class="([^"]*)"/)![1]!
        .split(" ");
      expect(other).not.toContain("w-full");
      expect(other).not.toContain("max-phone:h-12");
    }
  });

  it("a small Button outside Actions has the phone min-height", () => {
    const classes = (html: string) =>
      html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    for (const size of ["default", "small"] as const) {
      const list = classes(render(<Button size={size}>x</Button>));
      expect(list).toContain("max-phone:min-h-11");
      expect(list).toContain("max-phone:min-w-11");
    }
    // A link with the button's look too.
    expect(
      render(
        <Button size="small" asChild>
          <a href="/x">x</a>
        </Button>,
      ),
    ).toContain("max-phone:min-h-11");
  });

  it('phoneTarget="area" keeps the visible height and grows the tap area', () => {
    const html = render(
      <Button size="small" phoneTarget="area">
        x
      </Button>,
    );
    const list = html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");
    expect(html).toContain('data-phone-target="area"');
    expect(list).toContain("h-8");
    expect(list).not.toContain("max-phone:min-h-11");
    expect(list).toContain("max-phone:after:min-h-11");
  });

  it("is busy while loading, with a decorative spinner", () => {
    const html = render(<Button loading>Save</Button>);
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(
      /<span[^>]*aria-hidden="true"[^>]*data-slot="spinner-mark"/,
    );
    expect(html).not.toContain('role="status"');
  });

  it("shows its icon before the text, and the spinner instead of it while loading", () => {
    expect(render(<Button icon="plus">Add</Button>)).toMatch(
      /<svg[^>]*aria-hidden="true".*<\/svg><span[^>]*>Add<\/span><\/button>/,
    );
    expect(
      render(
        <Button icon="plus" loading>
          Add
        </Button>,
      ),
    ).not.toContain("<svg");
  });

  it("renders the child element instead of a <button> with asChild", () => {
    const html = render(
      <Button asChild variant="secondary" icon="plus">
        <a href="/sources/new">Add source</a>
      </Button>,
    );
    expect(html).toMatch(/^<a /);
    expect(html).not.toContain("<button");
    expect(html).not.toContain('type="button"');
    expect(html).toContain('href="/sources/new"');
    expect(html).toContain('data-variant="secondary"');
    expect(html).toContain("rounded-full");
    expect(html).toMatch(/<svg.*<\/svg><span[^>]*>Add source<\/span><\/a>$/);
    expect(html).not.toContain("aria-disabled=");
  });

  it("keeps native attributes and merges classes", () => {
    const html = render(
      <Button type="submit" disabled className="w-full" name="go">
        Go
      </Button>,
    );
    expect(html).toContain('type="submit"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('name="go"');
    expect(html).toMatch(/class="[^"]*\bw-full\b/);
  });

  it("keeps long labels on one line, cut with an ellipsis inside its container", () => {
    const html = render(<Button icon="plus">A very long label</Button>);
    expect(html).toMatch(
      /^<button[^>]*class="[^"]*\bmax-w-full\b[^"]*\bmin-w-0\b/,
    );
    expect(html).toMatch(/\bwhitespace-nowrap\b/);
    expect(html).toMatch(
      /<span class="min-w-0 truncate">A very long label<\/span>/,
    );
    // The icon never shrinks.
    expect(html).toMatch(/<svg[^>]*class="[^"]*\bshrink-0\b/);
  });

  it("renders an inert link-like span for a disabled or loading <a>", () => {
    for (const state of [{ disabled: true }, { loading: true }]) {
      const html = render(
        <Button asChild {...state} variant="secondary" data-force-focus>
          <a href="/sources/new" className="w-full" onClick={() => {}}>
            Add source
          </a>
        </Button>,
      );
      expect(html).toMatch(/^<span /);
      expect(html).not.toContain("<a");
      expect(html).not.toContain("href=");
      expect(html).not.toContain("tabindex");
      expect(html).toContain('role="link"');
      expect(html).toContain('aria-disabled="true"');
      expect(html).toContain('data-variant="secondary"');
      expect(html).toContain("data-force-focus");
      expect(html).toMatch(/class="[^"]*\brounded-full\b[^"]*\bw-full\b/);
      expect(html).toMatch(
        /<span class="min-w-0 truncate">Add source<\/span><\/span>$/,
      );
    }
    expect(
      render(
        <Button asChild loading>
          <a href="/x">x</a>
        </Button>,
      ),
    ).toContain('aria-busy="true"');
  });

  it("gives the inert span no button attributes, and the child's data attributes and ref", async () => {
    const ref = createRef<HTMLElement>();
    for (const state of [{ disabled: true }, { loading: true }]) {
      const html = render(
        <Button
          asChild
          {...state}
          type="submit"
          form="settings"
          name="go"
          value="1"
          tabIndex={0}
          formAction="/x"
        >
          <a
            href="/guide"
            target="_blank"
            rel="noreferrer"
            data-testid="guide"
            data-kind="docs"
          >
            Guide
          </a>
        </Button>,
      );
      const span = html.match(/^<span [^>]*>/)![0];
      for (const name of [
        "type",
        "form",
        "name",
        "value",
        "tabindex",
        "formaction",
        // A span opens nothing: a link's target and rel mean nothing on it.
        "target",
        "rel",
      ])
        expect(span, name).not.toMatch(new RegExp(`\\s${name}=`));
      expect(span).toContain('data-testid="guide"');
      expect(span).toContain('data-kind="docs"');
    }
    // The child's ref reaches the element that stands for it.
    const { container } = await mount(
      <Button asChild disabled>
        <a href="/guide" ref={ref as Ref<HTMLAnchorElement>}>
          Guide
        </a>
      </Button>,
    );
    expect(ref.current).toBe(container.querySelector('[role="link"]'));
  });

  it("never renders a component child that needs an href, when disabled or loading", () => {
    // Stands in for next/link's Link, which throws in development when its
    // href is missing.
    function StrictLink({
      href,
      children,
      className,
    }: {
      href: string;
      children: ReactNode;
      className?: string;
    }) {
      if (href === undefined) throw new Error("Failed prop type: href");
      return (
        <a href={href} className={className}>
          {children}
        </a>
      );
    }
    for (const state of [{ disabled: true }, { loading: true }]) {
      const html = render(
        <Button asChild {...state}>
          <StrictLink href="/sources" className="w-full">
            Sources
          </StrictLink>
        </Button>,
      );
      expect(html).toMatch(/^<span /);
      expect(html).not.toContain("href=");
      expect(html).toContain('role="link"');
      expect(html).toContain('aria-disabled="true"');
      expect(html).toMatch(/\bw-full\b/);
      expect(html).toContain(">Sources</span>");
    }
    // Enabled, the component child renders as itself, with its href.
    expect(
      render(
        <Button asChild>
          <StrictLink href="/sources">Sources</StrictLink>
        </Button>,
      ),
    ).toMatch(/^<a href="\/sources"/);
  });

  it("keeps the child's own aria-disabled when not disabled", () => {
    const html = render(
      <Button asChild>
        <a href="/x" aria-disabled="true">
          x
        </a>
      </Button>,
    );
    expect(html).toContain('aria-disabled="true"');
  });
});

describe("Button disabled with a reason", () => {
  it("description: its tooltip on focus and its accessible description, while enabled", async () => {
    const onClick = vi.fn();
    await mount(
      <Button
        variant="secondary"
        description="Arrange 9:16 by hand"
        aria-describedby="own"
        onClick={onClick}
        data-testid="customize"
      >
        Customize
      </Button>,
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="customize"]',
    )!;
    // Its name stays its text; the words are its description.
    expect(button.textContent).toBe("Customize");
    const ids = button.getAttribute("aria-describedby")!.split(" ");
    expect(ids[0]).toBe("own");
    expect(document.getElementById(ids[1]!)?.textContent).toBe(
      "Arrange 9:16 by hand",
    );
    await keyboardFocus(button);
    await waitFor(
      () =>
        document.querySelector('[data-slot="tooltip-content"]')?.textContent ===
        "Arrange 9:16 by hand",
    );
    await click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("description with asChild: an error in development, nothing rendered for it", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const html = render(
        <Button asChild description="Opens the guide">
          <a href="/guide">Guide</a>
        </Button>,
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("`description` does nothing with `asChild`"),
      );
      expect(html).not.toContain("Opens the guide");
      expect(html).not.toContain("aria-describedby");
    } finally {
      error.mockRestore();
    }
  });

  it("description while disabled with a reason: the reason shows instead", async () => {
    await mount(
      <Button
        disabled
        disabledReason="Saving…"
        description="Arrange 9:16 by hand"
        data-testid="customize"
      >
        Customize
      </Button>,
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="customize"]',
    )!;
    await expectDisabledWithReason(button, "Saving…");
  });

  it("stays focusable, is described by the reason and shows it on focus", async () => {
    const onClick = vi.fn();
    await mount(
      <Button
        disabled
        disabledReason="Only owners can delete sources"
        onClick={onClick}
        aria-describedby="own"
        data-testid="delete"
      >
        Delete
      </Button>,
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="delete"]',
    )!;
    expect(button.tagName).toBe("BUTTON");
    await expectDisabledWithReason(button, "Only owners can delete sources");
    // The caller's own description stays first.
    expect(button.getAttribute("aria-describedby")!.split(" ")[0]).toBe("own");
    await click(button);
    await press("Enter", {}, button);
    await press(" ", {}, button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("type=submit with a reason does not submit its form: click, or Enter in a field", async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    await mount(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <input aria-label="Name" data-testid="name" />
        <Button
          type="submit"
          disabled
          disabledReason="Fill in the name first"
          data-testid="save"
        >
          Save
        </Button>
      </form>,
    );
    const save = document.querySelector<HTMLElement>('[data-testid="save"]')!;
    await click(save);
    await press("Enter", {}, save);
    // Enter in a text field submits implicitly: the browser clicks the
    // form's default button (HTML "implicit submission"). jsdom does not,
    // so the test does what the browser does after the key.
    const name = document.querySelector<HTMLElement>('[data-testid="name"]')!;
    await press("Enter", {}, name);
    await click(save);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does nothing special without disabled: the reason is ignored", () => {
    const html = render(<Button disabledReason="x">Save</Button>);
    expect(html).not.toContain("aria-disabled=");
    expect(html).not.toContain("aria-describedby=");
    expect(html).not.toContain(">x<");
  });

  it("keeps the disabled attribute when disabled without a reason", () => {
    const html = render(<Button disabled>Save</Button>);
    expect(html).toMatch(/<button[^>]* disabled=""/);
  });

  it("as a link: a focusable inert span described by the reason", async () => {
    await mount(
      <Button asChild disabled disabledReason="Ask an admin">
        <a href="/settings" data-testid="settings">
          Settings
        </a>
      </Button>,
    );
    const span = document.querySelector<HTMLElement>('[role="link"]')!;
    expect(span.tagName).toBe("SPAN");
    expect(span.hasAttribute("href")).toBe(false);
    await expectDisabledWithReason(span, "Ask an admin");
  });
});

describe("mergeChildProps", () => {
  it("runs both handlers, the child's first", () => {
    const calls: string[] = [];
    const merged = mergeChildProps(
      { onClick: () => calls.push("button"), title: "outer" },
      { onClick: () => calls.push("child"), title: "inner" },
    );
    (merged.onClick as () => void)();
    expect(calls).toEqual(["child", "button"]);
    expect(merged.title).toBe("inner");
  });

  it("does not let undefined overwrite a value", () => {
    expect(
      mergeChildProps({ "aria-label": "Close" }, { "aria-label": undefined }),
    ).toEqual({ "aria-label": "Close" });
  });

  it("keeps a handler only one side has", () => {
    const onFocus = () => {};
    expect(mergeChildProps({}, { onFocus }).onFocus).toBe(onFocus);
    expect(mergeChildProps({ onFocus }, {}).onFocus).toBe(onFocus);
  });

  it("keeps the focus while it becomes disabled with a reason and enabled again", async () => {
    const view = (state: "on" | "off") => (
      <Button
        data-testid="b"
        disabled={state !== "on"}
        disabledReason="Saving…"
      >
        Save
      </Button>
    );
    const { rerender } = await mount(view("on"));
    const first = document.querySelector<HTMLElement>('[data-testid="b"]')!;
    first.focus();
    expect(document.activeElement).toBe(first);
    await rerender(view("off"));
    const disabled = document.querySelector<HTMLElement>('[data-testid="b"]')!;
    // The same element, still focused, now disabled with its reason.
    expect(disabled).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    await rerender(view("on"));
    expect(document.querySelector('[data-testid="b"]')).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(first.hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("A busy Button (loading)", () => {
  const live = () =>
    document.querySelector<HTMLElement>('[data-slot="button-busy-live"]');

  it("a busy button keeps the focus while it saves", async () => {
    const view = (loading: boolean) => (
      <Button data-testid="save" loading={loading}>
        Save
      </Button>
    );
    const { rerender } = await mount(view(false));
    const button = document.querySelector<HTMLElement>('[data-testid="save"]')!;
    button.focus();
    expect(document.activeElement).toBe(button);
    await rerender(view(true));
    // The same element, still focused, while it is busy.
    expect(document.querySelector('[data-testid="save"]')).toBe(button);
    expect(document.activeElement).toBe(button);
    // Not a disabled control, which a browser takes the focus from (jsdom
    // does not), and it can take the focus again.
    expect(button.matches(":disabled")).toBe(false);
    button.blur();
    button.focus();
    expect(document.activeElement).toBe(button);
    await rerender(view(false));
    expect(document.activeElement).toBe(button);
  });

  it("a busy button ignores clicks, Enter and Space and does not submit its form", async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    await mount(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <input aria-label="Name" data-testid="name" />
        <Button type="submit" loading onClick={onClick} data-testid="save">
          Save
        </Button>
      </form>,
    );
    const save = document.querySelector<HTMLElement>('[data-testid="save"]')!;
    await click(save);
    save.focus();
    const enter = await press("Enter", {}, save);
    const space = await press(" ", {}, save);
    // A browser activates a button by Enter's or Space's default action:
    // both are cancelled.
    expect(enter.defaultPrevented).toBe(true);
    expect(space.defaultPrevented).toBe(true);
    // Enter in a text field submits through the form's default button
    // (implicit submission): jsdom does not, so the test clicks as the
    // browser would after the key.
    await press("Enter", {}, document.querySelector("[data-testid=name]"));
    await click(save);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a busy button is aria-disabled and aria-busy, without the disabled attribute", async () => {
    await mount(
      <Button loading disabled data-testid="save">
        Save
      </Button>,
    );
    const button = document.querySelector<HTMLElement>('[data-testid="save"]')!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    // In the tab order: a keyboard user can stay on it.
    expect(button.tabIndex).toBe(0);
    // Its name stays its text: the spinner is decorative.
    expect(button.textContent).toBe("Save");
  });

  it("the spinner's label is announced once per busy period", async () => {
    const view = (loading: boolean, rest: Record<string, unknown> = {}) => (
      <Button loading={loading} loadingLabel="Saving…" {...rest}>
        Save
      </Button>
    );
    const { rerender } = await mount(view(false));
    // The live region is there before the first busy period, empty, and
    // outside the button (its name stays "Save").
    expect(live()).not.toBeNull();
    expect(live()!.getAttribute("aria-live")).toBe("polite");
    expect(live()!.textContent).toBe("");
    expect(document.querySelector("button")!.textContent).toBe("Save");
    await rerender(view(true));
    expect(live()!.textContent).toBe("Saving…");
    const first = live()!.firstElementChild;
    // Re-rendered while still busy: the same node, so nothing is said again.
    await rerender(view(true, { "data-x": "1" }));
    expect(live()!.textContent).toBe("Saving…");
    expect(live()!.firstElementChild).toBe(first);
    await rerender(view(false));
    expect(live()!.textContent).toBe("");
    // A new busy period: a new node, announced again.
    await rerender(view(true));
    expect(live()!.textContent).toBe("Saving…");
    expect(live()!.firstElementChild).not.toBe(first);
  });

  it("without loadingLabel there is no live region", async () => {
    await mount(<Button loading>Save</Button>);
    expect(live()).toBeNull();
  });
});
