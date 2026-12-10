import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Input } from "./input";

describe("Input", () => {
  it("is a 44 px native input with the control radius", () => {
    const html = renderToStaticMarkup(
      <Input name="name" placeholder="e.g. Stripe production" />,
    );
    expect(html).toMatch(/^<input/);
    expect(html).toContain('data-slot="input"');
    expect(html).toContain('name="name"');
    expect(html).toContain('placeholder="e.g. Stripe production"');
    expect(html).toMatch(/class="[^"]*\bh-11\b/);
    expect(html).toMatch(/class="[^"]*\brounded-control\b/);
  });

  it("draws focus with the accent and the error with --bad", () => {
    const html = renderToStaticMarkup(<Input />);
    expect(html).toContain("focus-visible:field-focus");
    expect(html).toContain("aria-invalid:field-invalid");
  });

  it("keeps its own surface and ink when the browser autofills it", () => {
    const html = renderToStaticMarkup(<Input autoComplete="username" />);
    expect(html).toContain("autofill:field-autofill");
  });

  it("reads placeholders in ink-muted, not the 3:1 faint ink", () => {
    const html = renderToStaticMarkup(<Input />);
    expect(html).toContain("placeholder:text-ink-muted");
    expect(html).not.toContain("placeholder:text-ink-faint");
  });

  it("is quieter when read-only, as a field (not as any :read-only element)", () => {
    const html = renderToStaticMarkup(<Input readOnly />);
    expect(html).toContain(
      "[&amp;:is(input,textarea)]:read-only:enabled:bg-subtle",
    );
  });

  it("passes native props and merges classes", () => {
    const html = renderToStaticMarkup(
      <Input type="email" readOnly disabled className="max-w-80" />,
    );
    expect(html).toContain('type="email"');
    expect(html).toContain("readOnly");
    expect(html).toContain('disabled=""');
    expect(html).toMatch(/class="[^"]*\bmax-w-80\b/);
  });
});
