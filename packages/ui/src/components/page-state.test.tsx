import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageState, type PageStateKind } from "./page-state";

const KINDS: PageStateKind[] = ["error", "no-access", "not-found"];

/** The root element's opening tag. */
const root = (html: string) => html.slice(0, html.indexOf(">") + 1);

describe("PageState", () => {
  it.each(KINDS)(
    "%s: one <h1> with the title, data-kind on the root",
    (kind) => {
      const html = renderToStaticMarkup(
        <PageState kind={kind} title="Something to say" />,
      );
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html).toMatch(/<h1[^>]*>Something to say<\/h1>/);
      expect(html).not.toMatch(/<h[2-6][ >]/);
      expect(root(html)).toContain('data-slot="page-state"');
      expect(root(html)).toContain(`data-kind="${kind}"`);
    },
  );

  it("error is an alert; no-access and not-found are not", () => {
    const html = (kind: PageStateKind) =>
      renderToStaticMarkup(<PageState kind={kind} title="T" />);
    expect(root(html("error"))).toContain('role="alert"');
    expect(html("no-access")).not.toContain("role=");
    expect(html("not-found")).not.toContain("role=");
  });

  it("shows description, both actions and the detail, in that order", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title="This page could not be loaded"
        description="The server did not answer."
        action={<button type="button">Try again</button>}
        secondaryAction={<a href="/data">Go to Data</a>}
        detail="Error ID 3141592653"
      />,
    );
    const at = (text: string) => html.indexOf(text);
    expect(at("The server did not answer.")).toBeGreaterThan(
      at("This page could not be loaded"),
    );
    expect(at(">Try again</button>")).toBeGreaterThan(
      at("The server did not answer."),
    );
    expect(at(">Go to Data</a>")).toBeGreaterThan(at(">Try again</button>"));
    expect(at("Error ID 3141592653")).toBeGreaterThan(at(">Go to Data</a>"));
  });

  it("renders the detail only when given: small, monospace, selectable", () => {
    const without = renderToStaticMarkup(<PageState kind="error" title="T" />);
    expect(without).not.toContain("page-state-detail");
    expect(without).not.toContain("page-state-actions");
    expect(without.match(/<p[ >]/g)).toBeNull();

    const html = renderToStaticMarkup(
      <PageState kind="error" title="T" detail="digest-1a2b3c" />,
    );
    const detail = html.match(
      /<p[^>]*data-slot="page-state-detail"[^>]*>digest-1a2b3c<\/p>/,
    );
    expect(detail).not.toBeNull();
    expect(detail![0]).toMatch(/\bfont-mono\b/);
    expect(detail![0]).toMatch(/\btext-xs\b/);
    expect(detail![0]).toMatch(/\bselect-all\b/);
    // A digest has no spaces: it breaks anywhere instead of widening.
    expect(detail![0]).toMatch(/\bbreak-all\b/);
  });

  it("wraps a 200-character title instead of widening the page", () => {
    const long = "x".repeat(200);
    const html = renderToStaticMarkup(
      <PageState kind="not-found" title={long} />,
    );
    const heading = html.match(/<h1 class="([^"]*)"[^>]*>x{200}<\/h1>/);
    expect(heading).not.toBeNull();
    expect(heading![1]).toMatch(/\bbreak-words\b/);
    // A definite width (the container's, at most 36 rem), so it wraps
    // there instead of taking the unbroken word's width.
    expect(heading![1]).toMatch(/(^| )w-full( |$)/);
  });

  it("fills its container and centres its content", () => {
    const html = renderToStaticMarkup(<PageState kind="not-found" title="T" />);
    const classes = root(html).match(/class="([^"]*)"/)![1]!;
    for (const name of [
      "flex-1",
      "min-h-full",
      "w-full",
      "min-w-0",
      "items-center",
      "justify-center",
      "text-center",
    ])
      expect(classes.split(" ")).toContain(name);
  });

  it("gives each kind its own icon, hidden from assistive technology", () => {
    const icons = KINDS.map((kind) => {
      const html = renderToStaticMarkup(<PageState kind={kind} title="T" />);
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
      return html.match(/<svg[^>]*class="([^"]*)"/)![1];
    });
    expect(new Set(icons).size).toBe(3);
  });

  it("makes the actions 44 px high on phones", () => {
    const html = renderToStaticMarkup(
      <PageState kind="no-access" title="T" action={<a href="/">Back</a>} />,
    );
    expect(html).toMatch(
      /data-slot="page-state-actions"[^>]*class="[^"]*max-phone:\[&amp;_\[data-slot=button\]\]:min-h-11/,
    );
  });

  it("takes a lower heading level where the page already has its <h1>", () => {
    const html = renderToStaticMarkup(
      <PageState kind="not-found" title="Gone" headingLevel={3} />,
    );
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<h3[^>]*>Gone<\/h3>/);
  });

  it("passes native attributes to its root", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title="T"
        id="state"
        data-testid="page-error"
        aria-describedby="why"
      />,
    );
    const tag = root(html);
    expect(tag).toContain('id="state"');
    expect(tag).toContain('data-testid="page-error"');
    expect(tag).toContain('aria-describedby="why"');
    expect(tag).toContain('data-slot="page-state"');
  });
});
