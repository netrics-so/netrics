import { z } from "zod";

import { utf8ByteLength } from "./utf8.js";

/**
 * A connector's logo (SDK 0.2.26, #965): one SVG document as a string,
 * drawn for a light background. Hosts show it on a light tile, inside an
 * `<img>`, and fall back to the initials tile without it.
 *
 * Only a small, static subset of SVG passes: shapes, groups, gradients,
 * clip paths and masks, with presentation attributes. No scripts, styles,
 * event handlers, links, images, fonts, entities or comments, and no
 * reference outside the document (`url(#id)` only). The logo is data the
 * host serves to browsers, so it is checked here, where every manifest is
 * read, and not left to the renderer.
 */
export const LOGO_MAX_BYTES = 32_768;

/**
 * Anything outside XML's Char production: C0 controls but tab, LF and CR,
 * lone surrogates, U+FFFE and U+FFFF.
 */
const NOT_XML_CHARACTER = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/u;

const ELEMENTS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "title",
  "desc",
]);

const ATTRIBUTES = new Set([
  "xmlns",
  "viewBox",
  "preserveAspectRatio",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "cx",
  "cy",
  "fx",
  "fy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "transform",
  "id",
  "role",
  "aria-hidden",
  "fill",
  "fill-rule",
  "fill-opacity",
  "clip-rule",
  "clip-path",
  "clipPathUnits",
  "mask",
  "maskUnits",
  "maskContentUnits",
  "opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientUnits",
  "gradientTransform",
  "spreadMethod",
]);

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const TAG =
  /^<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[A-Za-z][A-Za-z0-9:-]*\s*=\s*"[^"<>&]*")*)\s*(\/?)>/;
const ATTRIBUTE = /([A-Za-z][A-Za-z0-9:-]*)\s*=\s*"([^"]*)"/g;
const TEXT = /^[^<&]+/;
/**
 * Attributes that may hold a reference, `url(#id)`, to an element of the
 * same document: only that whole value, or a plain one, passes.
 */
const REFERENCE_ATTRIBUTES = new Set(["fill", "stroke", "clip-path", "mask"]);
const LOCAL_REFERENCE = /^\s*url\(\s*#[A-Za-z_][A-Za-z0-9_.-]*\s*\)\s*$/;
/** Transforms are lists of numeric functions: `translate(1 2) scale(2)`. */
const TRANSFORM =
  /^\s*(?:(?:matrix|translate|scale|rotate|skewX|skewY)\s*\([\s0-9.,eE+-]*\)[\s,]*)*$/;
/** Everything else: numbers, names, colours, path data. No functions. */
const PLAIN = /^[A-Za-z0-9\s#%.,:/+-]*$/;
const SAFE_ID = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

/**
 * What is wrong with an allowed attribute's value, if anything. Values are
 * matched whole against what each attribute may hold (#965 review), so no
 * spelling of an outside reference passes: no `url(` but a whole
 * `url(#id)`, no CSS escapes (`\`), quotes or other functions.
 */
function valueProblem(attribute: string, value: string): string | null {
  if (attribute === "xmlns") {
    return value === SVG_NAMESPACE
      ? null
      : `logo's xmlns is not ${SVG_NAMESPACE}`;
  }
  if (attribute === "id") {
    return SAFE_ID.test(value) ? null : "logo has an id that is not a name";
  }
  if (REFERENCE_ATTRIBUTES.has(attribute) && LOCAL_REFERENCE.test(value)) {
    return null;
  }
  if (attribute === "transform" || attribute === "gradientTransform") {
    return TRANSFORM.test(value)
      ? null
      : `logo's ${attribute} is not a list of transforms`;
  }
  return PLAIN.test(value) && !/url/i.test(value)
    ? null
    : `logo's ${attribute} is neither a plain value nor url(#id)`;
}

/**
 * What keeps an SVG from being a logo, or an empty list when it is one.
 * Exported for hosts and tests; the manifest schema uses it.
 */
export function logoProblems(svg: string): string[] {
  const problems: string[] = [];
  if (utf8ByteLength(svg) > LOGO_MAX_BYTES) {
    return [`logo is larger than ${LOGO_MAX_BYTES} bytes (UTF-8)`];
  }
  // Characters XML does not allow (#965 review): besides being no XML,
  // PostgreSQL's jsonb refuses NUL and lone surrogates, and the catalogue
  // is stored as jsonb when the server starts.
  if (NOT_XML_CHARACTER.test(svg)) {
    return ["logo has a character XML does not allow"];
  }
  const source = svg.trim();
  const stack: string[] = [];
  let roots = 0;
  let rest = source;
  while (rest.length > 0) {
    const text = TEXT.exec(rest);
    if (text) {
      if (stack.length === 0 && text[0].trim() !== "") {
        problems.push("logo has text outside its <svg> element");
      }
      rest = rest.slice(text[0].length);
      continue;
    }
    const tag = TAG.exec(rest);
    if (!tag) {
      problems.push(
        rest.startsWith("&")
          ? "logo uses an entity or character reference"
          : `logo has markup that is not a plain element: "${rest.slice(0, 24)}"`,
      );
      break;
    }
    rest = rest.slice(tag[0].length);
    const [, closing, name, attributes, selfClosing] = tag as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (!ELEMENTS.has(name)) {
      problems.push(`logo uses the element <${name}>`);
      break;
    }
    if (closing) {
      if (attributes.trim() !== "" || selfClosing) {
        problems.push(`logo has a malformed closing tag </${name}>`);
        break;
      }
      if (stack.pop() !== name) {
        problems.push(`logo closes <${name}> out of order`);
        break;
      }
      continue;
    }
    if (stack.length === 0) {
      roots += 1;
      if (name !== "svg") problems.push("logo's root element is not <svg>");
    }
    // Malformed XML is refused before the allowlist (#965 review): a
    // repeated attribute is an XML error browsers may read either way.
    const seen = new Set<string>();
    for (const [, attribute, value] of attributes.matchAll(ATTRIBUTE)) {
      if (seen.has(attribute!)) {
        problems.push(`logo repeats the attribute ${attribute} on <${name}>`);
        continue;
      }
      seen.add(attribute!);
      if (!ATTRIBUTES.has(attribute!)) {
        problems.push(`logo uses the attribute ${attribute}`);
        continue;
      }
      const problem = valueProblem(attribute!, value!);
      if (problem) problems.push(problem);
    }
    if (stack.length === 0 && !/\sxmlns\s*=/.test(attributes)) {
      problems.push(`logo's <svg> has no xmlns="${SVG_NAMESPACE}"`);
    }
    if (!selfClosing) stack.push(name);
  }
  if (problems.length === 0) {
    if (roots !== 1) problems.push("logo must be exactly one <svg> element");
    if (stack.length > 0) problems.push(`logo leaves <${stack.at(-1)}> open`);
    if (!/^<svg[\s>]/.test(source) || !source.endsWith("</svg>")) {
      problems.push("logo must start with <svg and end with </svg>");
    }
  }
  return problems;
}

export const logoSchema = z.string().superRefine((svg, context) => {
  for (const message of logoProblems(svg)) {
    context.addIssue({ code: "custom", message });
  }
});
