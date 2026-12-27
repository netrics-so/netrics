import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "./button";
import { PageState, type PageStateKind } from "./page-state";

const KINDS: PageStateKind[] = ["error", "no-access", "not-found", "success"];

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

  it("error: title and description are the alert; actions and detail are not", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title="Failed"
        description="Why"
        action={<button type="button">Try again</button>}
        detail="abc"
      />,
    );
    expect(root(html)).not.toContain("role=");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    const alert = html.match(/<div[^>]*role="alert"[^>]*>(.*?)<\/div>/);
    expect(alert).not.toBeNull();
    expect(alert![0]).toContain('data-slot="page-state-message"');
    expect(alert![1]).toMatch(/^<h1[^>]*>Failed<\/h1><p[^>]*>Why<\/p>$/);
    expect(alert![1]).not.toContain("Try again");
    expect(alert![1]).not.toContain("abc");
  });

  it("success: title and description are a polite status, in the ok colours", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="success"
        title="Lobby left is paired"
        description="It shows Sales within a minute."
        action={<a href="/screens">Open Screens</a>}
      />,
    );
    expect(html).not.toContain('role="alert"');
    const status = html.match(/<div[^>]*role="status"[^>]*>(.*?)<\/div>/);
    expect(status).not.toBeNull();
    expect(status![1]).toContain("Lobby left is paired");
    expect(status![1]).not.toContain("Open Screens");
    expect(html).toMatch(/data-slot="page-state-icon"[^>]*bg-ok-tint/);
  });

  it("no-access and not-found are not alerts", () => {
    for (const kind of ["no-access", "not-found"] as const) {
      const html = renderToStaticMarkup(
        <PageState kind={kind} title="T" description="D" />,
      );
      expect(html).not.toContain("role=");
      expect(html).toContain('data-slot="page-state-message"');
    }
  });

  it("shows description, both actions and the detail, in that order", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title="This page could not be loaded"
        description="The server did not answer."
        action={<button type="button">Try again</button>}
        secondaryAction={<a href="/data">Go to Data</a>}
        detailLabel="Error ID"
        detail="3141592653"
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
    expect(at("Error ID")).toBeGreaterThan(at(">Go to Data</a>"));
    expect(at("3141592653")).toBeGreaterThan(at("Error ID"));
  });

  it("renders the detail only when given: small, monospace, selectable", () => {
    const without = renderToStaticMarkup(<PageState kind="error" title="T" />);
    expect(without).not.toContain("page-state-detail");
    expect(without).not.toContain("page-state-actions");
    expect(without.match(/<p[ >]/g)).toBeNull();

    const html = renderToStaticMarkup(
      <PageState kind="error" title="T" detail="digest-1a2b3c" />,
    );
    const line = html.match(
      /<p[^>]*data-slot="page-state-detail"[^>]*>(.*?)<\/p>/,
    );
    expect(line).not.toBeNull();
    expect(line![0]).toMatch(/\btext-xs\b/);
    const value = line![1]!.match(
      /^<code[^>]*data-slot="page-state-detail-value"[^>]*>digest-1a2b3c<\/code>$/,
    );
    expect(value).not.toBeNull();
    expect(value![0]).toMatch(/\bfont-mono\b/);
    expect(value![0]).toMatch(/\bselect-all\b/);
    // A digest has no spaces: it breaks anywhere instead of widening.
    expect(value![0]).toMatch(/\bbreak-all\b/);
  });

  it("keeps the detail's label out of the copyable value", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title="T"
        detailLabel="Reference"
        detail="7f3a9c2e41b8d065"
      />,
    );
    const line = html.match(
      /<p[^>]*data-slot="page-state-detail"[^>]*>(.*?)<\/p>/,
    )![1]!;
    // The label is plain text before the value, never inside it.
    const label = line.match(/^<span[^>]*>Reference<\/span> <code/);
    expect(label).not.toBeNull();
    expect(label![0]).not.toMatch(/select-all|break-all/);
    expect(line).toMatch(/<code[^>]*select-all[^>]*>7f3a9c2e41b8d065<\/code>$/);
  });

  it("says its title and the detail's label in two languages, each part with its lang", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="error"
        title={
          <>
            <span lang="en">Failed</span> <span lang="de">Fehlgeschlagen</span>
          </>
        }
        detailLabel={
          <>
            <span lang="en">Reference</span> / <span lang="de">Referenz</span>
          </>
        }
        detail="7f3a9c2e41b8d065"
      />,
    );
    expect(html).toMatch(
      /<h1[^>]*><span lang="en">Failed<\/span> <span lang="de">Fehlgeschlagen<\/span><\/h1>/,
    );
    expect(html).toMatch(
      /<span><span lang="en">Reference<\/span> \/ <span lang="de">Referenz<\/span><\/span> <code/,
    );
  });

  it("shows no label without a detail", () => {
    const html = renderToStaticMarkup(
      <PageState kind="error" title="T" detailLabel="Reference" />,
    );
    expect(html).not.toContain("Reference");
  });

  it("wraps a 200-character title instead of widening the page", () => {
    const long = "x".repeat(200);
    const html = renderToStaticMarkup(
      <PageState kind="not-found" title={long} />,
    );
    const heading = html.match(/<h1[^>]*class="([^"]*)"[^>]*>x{200}<\/h1>/);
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
    expect(new Set(icons).size).toBe(KINDS.length);
  });

  it("lets error.tsx focus the title after a retry (tabIndex -1, no ring)", () => {
    const html = renderToStaticMarkup(
      <PageState kind="error" title="Failed" />,
    );
    const heading = html.match(/<h1[^>]*>Failed<\/h1>/)![0];
    expect(heading).toContain('data-slot="page-state-title"');
    expect(heading).toContain('tabindex="-1"');
    expect(heading).toMatch(/\boutline-none\b/);
  });

  it("shows a lock for no access", () => {
    const html = renderToStaticMarkup(<PageState kind="no-access" title="T" />);
    expect(html).toMatch(/<svg[^>]*class="[^"]*\blucide-lock\b/);
  });

  it("its actions are 44 px high on phones, as every Button is", () => {
    const html = renderToStaticMarkup(
      <PageState
        kind="no-access"
        title="T"
        action={
          <Button asChild>
            <a href="/">Back</a>
          </Button>
        }
      />,
    );
    expect(html).toMatch(
      /data-slot="page-state-actions"[^]*data-slot="button"[^>]*class="[^"]*max-phone:min-h-11/,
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
