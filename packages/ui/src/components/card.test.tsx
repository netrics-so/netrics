// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { useState } from "react";

import { cleanup, mount, press } from "../test/dom";

import { Card, CardLink, CardOption, CardOptionGroup } from "./card";

afterEach(cleanup);

describe("Card", () => {
  it("with a title is a section named by it", () => {
    const html = renderToStaticMarkup(
      <Card
        title="Danger zone"
        description="Disconnecting stops every sync."
        actions={<button type="button">Edit</button>}
        footer={<button type="button">Disconnect</button>}
        tone="danger"
      >
        <p>Body</p>
      </Card>,
    );
    expect(html).toMatch(/^<section/);
    const labelledBy = html.match(/aria-labelledby="([^"]*)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toMatch(
      new RegExp(`<h3[^>]*id="${labelledBy}"[^>]*>Danger zone</h3>`),
    );
    expect(html).toContain('data-tone="danger"');
    expect(html).toContain("Disconnecting stops every sync.");
    expect(html).toMatch(/data-slot="card-footer"[^>]*>.*Disconnect/);
  });

  it("without a title, or as a div, is a plain group", () => {
    expect(renderToStaticMarkup(<Card>Body</Card>)).toMatch(/^<div/);
    const html = renderToStaticMarkup(
      <Card title="Account" as="div">
        Body
      </Card>,
    );
    expect(html).toMatch(/^<div/);
    expect(html).not.toContain("aria-labelledby");
  });

  it("renders the title at the heading level asked for", () => {
    for (const level of [2, 3, 4] as const) {
      const html = renderToStaticMarkup(
        <Card title="Account" headingLevel={level}>
          a
        </Card>,
      );
      expect(html).toMatch(new RegExp(`<h${level}[^>]*>Account</h${level}>`));
    }
    expect(renderToStaticMarkup(<Card title="Account">a</Card>)).toMatch(
      /<h3[^>]*>Account<\/h3>/,
    );
  });

  it("keeps a caller's aria-labelledby", () => {
    const html = renderToStaticMarkup(
      <Card title="Account" aria-labelledby="page-title">
        a
      </Card>,
    );
    expect(html).toMatch(/^<section[^>]*aria-labelledby="page-title"/);
  });

  it("wraps a long title instead of overflowing", () => {
    const html = renderToStaticMarkup(<Card title={"x".repeat(80)}>a</Card>);
    expect(html).toMatch(/<h3[^>]*class="[^"]*\bbreak-words\b/);
  });
});

describe("CardLink", () => {
  it("renders one anchor that contains the title", () => {
    const html = renderToStaticMarkup(
      <CardLink
        render={<a href="/sources/new/stripe" />}
        icon={<svg />}
        title="Stripe"
        description="Payments, refunds and payouts"
        trailing={<span>Beta</span>}
      />,
    );
    const anchors = html.match(/<a\b/g) ?? [];
    expect(anchors).toHaveLength(1);
    expect(html).toMatch(/^<a[^>]*href="\/sources\/new\/stripe"/);
    expect(html).toMatch(/<a[^>]*>.*Stripe.*<\/a>$/);
    expect(html).toContain("Payments, refunds and payouts");
    expect(html).toContain("<span>Beta</span>");
  });

  it("disabled with a reason renders no anchor and links the reason", () => {
    const html = renderToStaticMarkup(
      <CardLink
        render={<a href="/sources/new/stripe" />}
        title="Stripe"
        description="Payments"
        disabled
        disabledReason="Ask an admin to connect sources."
      />,
    );
    expect(html).not.toMatch(/<a\b/);
    expect(html).not.toContain("href");
    expect(html).toMatch(/^<div[^>]*role="link"[^>]*aria-disabled="true"/);
    const describedBy = html.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toMatch(
      new RegExp(
        `id="${describedBy}"[^>]*>Ask an admin to connect sources\\.<`,
      ),
    );
  });
});

function Options({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState<string | null>("hourly");
  return (
    <CardOptionGroup
      label="Sync interval"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      columns={3}
    >
      <CardOption value="hourly" title="Hourly" description="Every hour" />
      <CardOption value="daily" title="Daily" disabled />
      <CardOption value="weekly" title="Weekly" />
    </CardOptionGroup>
  );
}

describe("CardLink in a DOM", () => {
  it("disabled with a reason, it is a dimmed link that stays in the tab order, as a Button", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="Stripe"
        disabled
        disabledReason="Ask an admin to connect sources."
      />,
    );
    const link = document.querySelector<HTMLElement>('[role="link"]')!;
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.hasAttribute("href")).toBe(false);
    // Focusable, so a keyboard user reaches it and hears why.
    expect(link.tabIndex).toBe(0);
    expect(
      document.getElementById(link.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Ask an admin to connect sources.");
  });

  it("disabled without a reason, it is dimmed and out of the tab order, as a Button", async () => {
    await mount(<CardLink render={<a href="/x" />} title="Stripe" disabled />);
    expect(document.querySelector("a")).toBeNull();
    const link = document.querySelector<HTMLElement>('[role="link"]')!;
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.hasAttribute("tabindex")).toBe(false);
    expect(link.hasAttribute("aria-describedby")).toBe(false);
  });

  it("a reason without disabled is not shown, and says so in development", async () => {
    const errors: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      await mount(
        <CardLink
          render={<a href="/x" />}
          title="Stripe"
          disabledReason="Ask an admin to connect sources."
        />,
      );
    } finally {
      console.error = original;
    }
    expect(document.querySelector("a")?.getAttribute("href")).toBe("/x");
    expect(document.body.textContent).not.toContain("Ask an admin");
    expect(errors.flat().join(" ")).toContain(
      "CardLink: `disabledReason` without `disabled`",
    );
  });

  it("the reason is read once: the card's description, not part of its name", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="Stripe"
        description="Payments"
        disabled
        disabledReason="Ask an admin to connect sources."
      />,
    );
    const link = document.querySelector<HTMLElement>('[role="link"]')!;
    const reason = document.getElementById(
      link.getAttribute("aria-describedby")!,
    )!;
    expect(reason.textContent).toBe("Ask an admin to connect sources.");
    // The name comes from the content: the reason's line is left out of
    // it (aria-hidden), and still describes the link by its id.
    expect(reason.closest('[aria-hidden="true"]')).not.toBeNull();
    const named = [...link.querySelectorAll("*")].filter(
      (node) =>
        node.children.length === 0 &&
        node.closest('[aria-hidden="true"]') === null,
    );
    expect(named.map((node) => node.textContent).join(" ")).toBe(
      "Stripe Payments",
    );
  });
});

describe("CardLink with clampDescription", () => {
  const text =
    "Deployments, the production state and Web Analytics of your projects, plus this month's charges.";

  it("clamps the description to two lines, the whole text in its title and the link's name", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="Vercel"
        description={text}
        clampDescription
      />,
    );
    const link = document.querySelector("a")!;
    const description = [...link.querySelectorAll("span")].find(
      (span) => span.textContent === text,
    )!;
    expect(description.className).toContain("line-clamp-2");
    expect(description.getAttribute("title")).toBe(text);
    // Clamped by CSS only: the whole text is still the link's content.
    expect(link.textContent).toContain(text);
  });

  it("does not clamp without it, nor in the disabled card's reason", async () => {
    await mount(
      <CardLink render={<a href="/x" />} title="Vercel" description={text} />,
    );
    expect(document.querySelector(".line-clamp-2")).toBeNull();
    expect(document.querySelector("[title]")).toBeNull();
  });
});

describe("CardLink with badges", () => {
  it("puts them on a line of their own under the title, inside the link", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="A rather long connector name that wraps"
        description="What it reads."
        badges={<span data-testid="badge">Preview</span>}
      />,
    );
    const link = document.querySelector("a")!;
    const badge = link.querySelector('[data-testid="badge"]')!;
    const line = badge.closest('[data-slot="card-link-badges"]')!;
    expect(line).not.toBeNull();
    // Not beside the title: its own line, between title and description.
    const title = [...link.querySelectorAll("span")].find(
      (span) => span.textContent === "A rather long connector name that wraps",
    )!;
    expect(line.contains(title)).toBe(false);
    expect(
      title.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const description = [...link.querySelectorAll("span")].find(
      (span) => span.textContent === "What it reads.",
    )!;
    expect(
      line.compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("CardOptionGroup", () => {
  it("one radio checked, ArrowRight moves the selection, a disabled option is skipped", async () => {
    const changes: string[] = [];
    await mount(<Options onChange={(value) => changes.push(value)} />);
    const group = document.querySelector('[role="radiogroup"]')!;
    const labelledBy = group.getAttribute("aria-labelledby")!;
    expect(document.getElementById(labelledBy)?.textContent).toBe(
      "Sync interval",
    );
    const radios = () => [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    expect(radios()).toHaveLength(3);
    expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(
      ["true", "false", "false"],
    );
    // Named by its title, described by its description.
    const first = radios()[0]!;
    expect(
      document.getElementById(first.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("Hourly");
    expect(
      document.getElementById(first.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Every hour");
    expect(radios()[1]!.getAttribute("aria-disabled")).toBe("true");

    first.focus();
    await press("ArrowRight");
    expect(changes).toEqual(["weekly"]);
    expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(
      ["false", "false", "true"],
    );
    expect(document.activeElement).toBe(radios()[2]);
  });

  it("CardOption joins a caller's description and name with its own", async () => {
    await mount(
      <>
        <p id="extra">Applies to new syncs.</p>
        <CardOptionGroup label="Plan" value="a" onValueChange={() => {}}>
          <CardOption
            value="a"
            title="Hourly"
            description="Every hour"
            aria-describedby="extra"
            aria-labelledby="extra"
          />
        </CardOptionGroup>
      </>,
    );
    const radio = document.querySelector('[role="radio"]')!;
    const described = radio.getAttribute("aria-describedby")!.split(" ");
    expect(described[0]).toBe("extra");
    expect(document.getElementById(described[1]!)?.textContent).toBe(
      "Every hour",
    );
    const labelled = radio.getAttribute("aria-labelledby")!.split(" ");
    expect(labelled).toHaveLength(2);
    expect(labelled).toContain("extra");
  });

  it("CardOption with an aria-label is named by it, not by its title", async () => {
    await mount(
      <CardOptionGroup label="Format" value="tv" onValueChange={() => {}}>
        <CardOption
          value="tv"
          title="TV"
          description="16:9"
          aria-label="TV, 16:9"
        />
      </CardOptionGroup>,
    );
    const radio = document.querySelector('[role="radio"]')!;
    expect(radio.getAttribute("aria-label")).toBe("TV, 16:9");
    expect(radio.hasAttribute("aria-labelledby")).toBe(false);
    // The description still describes it.
    const described = radio.getAttribute("aria-describedby")!;
    expect(document.getElementById(described)?.textContent).toBe("16:9");
  });

  it("checks nothing while the value is null", () => {
    const html = renderToStaticMarkup(
      <CardOptionGroup label="Plan" value={null} onValueChange={() => {}}>
        <CardOption value="a" title="A" />
        <CardOption value="b" title="B" />
      </CardOptionGroup>,
    );
    expect(html).not.toContain('aria-checked="true"');
  });

  it("shows its description, then its error at the group, which describes it", async () => {
    const view = await mount(
      <CardOptionGroup
        label="Plan"
        value={null}
        onValueChange={() => {}}
        description="You can change it later."
      >
        <CardOption value="a" title="A" />
      </CardOptionGroup>,
    );
    const group = () => document.querySelector('[role="radiogroup"]')!;
    const describedBy = () => group().getAttribute("aria-describedby")!;
    expect(document.getElementById(describedBy())?.textContent).toBe(
      "You can change it later.",
    );
    expect(group().hasAttribute("aria-invalid")).toBe(false);
    await view.rerender(
      <CardOptionGroup
        label="Plan"
        value={null}
        onValueChange={() => {}}
        description="You can change it later."
        error="Choose a plan."
        errorLang="en"
      >
        <CardOption value="a" title="A" />
      </CardOptionGroup>,
    );
    expect(group().getAttribute("aria-invalid")).toBe("true");
    const error = document.getElementById(describedBy())!;
    expect(error.textContent).toBe("Choose a plan.");
    expect(error.querySelector('[lang="en"]')?.textContent).toBe(
      "Choose a plan.",
    );
    // The error takes the description's place, as in Field.
    expect(document.body.textContent).not.toContain("You can change it later.");
  });

  it("disabled as a whole: every card disabled, the label dimmed", async () => {
    await mount(
      <CardOptionGroup label="Plan" defaultValue="a" disabled>
        <CardOption value="a" title="A" />
        <CardOption value="b" title="B" />
      </CardOptionGroup>,
    );
    const radios = [...document.querySelectorAll('[role="radio"]')];
    expect(radios.map((radio) => radio.getAttribute("aria-disabled"))).toEqual([
      "true",
      "true",
    ]);
    const group = document.querySelector('[role="radiogroup"]')!;
    const label = document.getElementById(
      group.getAttribute("aria-labelledby")!,
    )!;
    expect(label.className).toContain("opacity-45");
  });

  it("read-only: the choice shows, arrow keys do not change it", async () => {
    const changes: string[] = [];
    await mount(
      <CardOptionGroup
        label="Plan"
        value="a"
        onValueChange={(next) => changes.push(next)}
        readOnly
      >
        <CardOption value="a" title="A" />
        <CardOption value="b" title="B" />
      </CardOptionGroup>,
    );
    const group = document.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute("aria-readonly")).toBe("true");
    const first = document.querySelector<HTMLElement>('[role="radio"]')!;
    first.focus();
    await press("ArrowRight");
    expect(changes).toEqual([]);
  });

  it("uncontrolled with defaultValue and name: a form sends the choice", async () => {
    await mount(
      <form>
        <CardOptionGroup label="Plan" defaultValue="b" name="plan">
          <CardOption value="a" title="A" />
          <CardOption value="b" title="B" />
        </CardOptionGroup>
      </form>,
    );
    const data = new FormData(document.querySelector("form")!);
    expect(data.get("plan")).toBe("b");
  });

  it("takes value or defaultValue, never both (by type)", () => {
    const both = (
      // @ts-expect-error: controlled and uncontrolled at once
      <CardOptionGroup
        label="Plan"
        value="a"
        defaultValue="b"
        onValueChange={() => {}}
      >
        <CardOption value="a" title="A" />
      </CardOptionGroup>
    );
    expect(both).toBeTruthy();
  });
});
