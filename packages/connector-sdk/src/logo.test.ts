import { describe, expect, it } from "vitest";

import { LOGO_MAX_BYTES, logoProblems } from "./logo.js";
import { connectorManifestSchema } from "./manifest.js";
import { SDK_VERSION } from "./version.js";

const NS = 'xmlns="http://www.w3.org/2000/svg"';

const manifest = (logo: unknown) => ({
  id: "acme-analytics",
  version: "1.0.0",
  sdkVersion: `^${SDK_VERSION}`,
  name: "Acme Analytics",
  description: "Fixture manifest for SDK tests.",
  authStrategies: [{ strategy: "token" }],
  configSchema: { type: "object" },
  metrics: [
    {
      key: "acme.visitors",
      name: "Visitors",
      description: "Daily visitors.",
      kind: "gauge",
      unit: "visitors",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "last"],
    },
  ],
  minRefreshIntervalSeconds: 300,
  supportsBackfill: false,
  outboundDomains: ["api.acme.test"],
  logo,
});

describe("connector logos (SDK 0.2.26, #965)", () => {
  it("accepts static SVG shapes, gradients and in-document references", () => {
    const svg = `<svg ${NS} viewBox="0 0 24 24" role="img">
      <title>Acme</title>
      <defs><linearGradient id="a" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs>
      <g transform="translate(1 1)"><path fill="url(#a)" d="M0 0h10v10z"/><circle cx="5" cy="5" r="2" stroke="#111" stroke-width="2"/></g>
    </svg>`;
    expect(logoProblems(svg)).toEqual([]);
    expect(connectorManifestSchema.parse(manifest(svg)).logo).toBe(svg);
    expect(
      connectorManifestSchema.parse(manifest(undefined)).logo,
    ).toBeUndefined();
  });

  it.each([
    ["a script", `<svg ${NS}><script>alert(1)</script></svg>`],
    ["an event handler", `<svg ${NS} onload="alert(1)"><path d="M0 0"/></svg>`],
    ["a style element", `<svg ${NS}><style>*{}</style></svg>`],
    ["a style attribute", `<svg ${NS}><path style="fill:red" d="M0 0"/></svg>`],
    [
      "a link",
      `<svg ${NS}><a href="https://x.test"><path d="M0 0"/></a></svg>`,
    ],
    [
      "an external use",
      `<svg ${NS}><use href="https://x.test/a.svg#a"/></svg>`,
    ],
    ["an image", `<svg ${NS}><image href="https://x.test/a.png"/></svg>`],
    ["foreign content", `<svg ${NS}><foreignObject/></svg>`],
    [
      "an external url()",
      `<svg ${NS}><path fill="url(https://x.test/a)" d="M0 0"/></svg>`,
    ],
    [
      "a javascript url()",
      `<svg ${NS}><path fill="url(javascript:alert(1))" d="M0 0"/></svg>`,
    ],
    ["an entity", `<svg ${NS}><title>&xxe;</title></svg>`],
    ["a doctype", `<!DOCTYPE svg><svg ${NS}/>`],
    ["a comment", `<svg ${NS}><!-- x --></svg>`],
    ["an XML declaration", `<?xml version="1.0"?><svg ${NS}/>`],
    ["a missing namespace", `<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>`],
    ["another namespace", `<svg xmlns="http://www.w3.org/1999/xhtml"/>`],
    ["a non-svg root", `<g ${NS}/>`],
    ["two roots", `<svg ${NS}/><svg ${NS}/>`],
    ["an unclosed element", `<svg ${NS}><g>`],
    ["misnested elements", `<svg ${NS}><g></svg></g>`],
    ["text outside", `<svg ${NS}/>hello`],
    ["single-quoted attributes", `<svg xmlns='http://www.w3.org/2000/svg'/>`],
    ["an xlink:href", `<svg ${NS}><path xlink:href="#a" d="M0 0"/></svg>`],
  ])("refuses %s", (_, svg) => {
    expect(logoProblems(svg)).not.toEqual([]);
    expect(() => connectorManifestSchema.parse(manifest(svg))).toThrow();
  });

  // #965 review: values are matched whole, not searched for `url(`.
  it.each([
    ["a CSS-escaped url()", `<path fill="u\\72l(https://x.test/a)" d="M0 0"/>`],
    ["an escaped url() in a mask", `<g mask="\\75rl(https://x.test/m)"/>`],
    ["a quoted url()", `<path fill="url('https://x.test/a')" d="M0 0"/>`],
    ["two references", `<path fill="url(#a) url(#b)" d="M0 0"/>`],
    [
      "a function in a plain value",
      `<path fill="image(https://x.test/a)" d="M0 0"/>`,
    ],
    ["url() in a plain attribute", `<rect width="url(#a)"/>`],
    ["a non-numeric transform", `<g transform="url(#a)"/>`],
    ["an id that is not a name", `<g id="a b"/>`],
    ["a repeated attribute", `<path d="M0 0" d="M1 1"/>`],
    ["a repeated fill", `<g fill="#000" fill="url(#a)"/>`],
  ])("refuses %s", (_, inner) => {
    expect(logoProblems(`<svg ${NS}>${inner}</svg>`)).not.toEqual([]);
  });

  it("accepts whitespace inside url(#id) and numeric transforms", () => {
    expect(
      logoProblems(
        `<svg ${NS}><g transform="translate(1 2) scale(.5)" clip-path=" url( #a ) "><path stroke="url(#b-1)" d="M0 0"/></g></svg>`,
      ),
    ).toEqual([]);
  });

  it("refuses a logo over the size limit", () => {
    const svg = `<svg ${NS}><path d="${"M0 0".repeat(LOGO_MAX_BYTES)}"/></svg>`;
    expect(logoProblems(svg)).toEqual([
      `logo is larger than ${LOGO_MAX_BYTES} bytes (UTF-8)`,
    ]);
  });

  // #965 review: the limit counts UTF-8 bytes, not UTF-16 code units.
  it("counts the size limit in UTF-8 bytes", () => {
    // "é" is one code unit and two bytes: the logo fills the limit in
    // bytes with far fewer characters ("a" evens out the frame's length).
    const frame = `<svg ${NS}><title></title></svg>`;
    const pad = (LOGO_MAX_BYTES - frame.length) % 2 === 1 ? "a" : "";
    const fill = (LOGO_MAX_BYTES - frame.length - pad.length) / 2;
    const at = `<svg ${NS}><title>${pad}${"é".repeat(fill)}</title></svg>`;
    expect(new TextEncoder().encode(at).length).toBe(LOGO_MAX_BYTES);
    expect(logoProblems(at)).toEqual([]);
    const over = `<svg ${NS}><title>${pad}${"é".repeat(fill)}x</title></svg>`;
    expect(over.length).toBeLessThan(LOGO_MAX_BYTES);
    expect(logoProblems(over)).toEqual([
      `logo is larger than ${LOGO_MAX_BYTES} bytes (UTF-8)`,
    ]);
  });

  // #965 review: characters outside XML's range, which jsonb also refuses.
  it.each([
    ["NUL", "\u0000"],
    ["another C0 control", "\u0007"],
    ["an unpaired high surrogate", "\uD800"],
    ["an unpaired low surrogate", "\uDC00"],
    ["U+FFFE", "\uFFFE"],
    ["U+FFFF", "\uFFFF"],
  ])("refuses %s in a title", (_, character) => {
    expect(
      logoProblems(`<svg ${NS}><title>Acme${character}</title></svg>`),
    ).toEqual(["logo has a character XML does not allow"]);
  });

  it("accepts tab, line breaks and astral characters", () => {
    expect(
      logoProblems(`<svg ${NS}>\t\r\n<title>Acme \u{1F600}</title></svg>`),
    ).toEqual([]);
  });
});
