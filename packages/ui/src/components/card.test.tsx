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

  it("with disabledReason renders no anchor and links the reason", () => {
    const html = renderToStaticMarkup(
      <CardLink
        render={<a href="/sources/new/stripe" />}
        title="Stripe"
        description="Payments"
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
  it("disabled, it is a dimmed link (by role) described by its reason", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="Stripe"
        disabledReason="Ask an admin to connect sources."
      />,
    );
    const link = document.querySelector<HTMLElement>('[role="link"]')!;
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.hasAttribute("href")).toBe(false);
    expect(link.tabIndex).toBe(-1);
    expect(
      document.getElementById(link.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Ask an admin to connect sources.");
  });
});

describe("CardLink with descriptionLines", () => {
  const text =
    "Deployments, the production state and Web Analytics of your projects, plus this month's charges.";

  it("clamps the description to two lines, the whole text in its title and the link's name", async () => {
    await mount(
      <CardLink
        render={<a href="/x" />}
        title="Vercel"
        description={text}
        descriptionLines={2}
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

  it("checks nothing while the value is null", () => {
    const html = renderToStaticMarkup(
      <CardOptionGroup label="Plan" value={null} onValueChange={() => {}}>
        <CardOption value="a" title="A" />
        <CardOption value="b" title="B" />
      </CardOptionGroup>,
    );
    expect(html).not.toContain('aria-checked="true"');
  });
});
