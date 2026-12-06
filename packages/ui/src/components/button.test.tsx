import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "./button";

const render = (node: React.ReactNode) => renderToStaticMarkup(node);

describe("Button", () => {
  it("is a primary, default-size <button type=button> by default", () => {
    const html = render(<Button>Save</Button>);
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain('data-variant="primary"');
    expect(html).toContain('data-size="default"');
    expect(html).toContain(">Save</button>");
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

  it("uses the accent on primary buttons only under [data-accent-buttons]", () => {
    expect(render(<Button>x</Button>)).toContain(
      "in-data-accent-buttons:bg-accent",
    );
    expect(render(<Button variant="secondary">x</Button>)).not.toContain(
      "bg-accent",
    );
  });

  it("is busy and disabled while loading, with a decorative spinner", () => {
    const html = render(<Button loading>Save</Button>);
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/<button[^>]* disabled=""/);
    expect(html).toMatch(
      /<span[^>]*aria-hidden="true"[^>]*data-slot="spinner-mark"/,
    );
    expect(html).not.toContain('role="status"');
  });

  it("shows its icon before the text, and the spinner instead of it while loading", () => {
    expect(render(<Button icon="plus">Add</Button>)).toMatch(
      /<svg[^>]*aria-hidden="true".*<\/svg>Add<\/button>/,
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
    expect(html).toMatch(/<svg.*<\/svg>Add source<\/a>$/);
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
});
