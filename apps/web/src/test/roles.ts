/*
 * For DOM tests (`// @vitest-environment jsdom`): find elements as a user
 * and assistive technology do, by role and accessible name, not by class
 * or markup. A small subset of the ARIA rules, enough for forms: explicit
 * roles, the implicit roles of form elements, names from aria-labelledby,
 * aria-label, <label>, <legend>, a table's <caption> and the text content. Elements hidden
 * from assistive technology (aria-hidden, hidden) are not found.
 */

const IMPLICIT: Record<string, string> = {
  alert: "",
  button:
    'button, input[type="button"], input[type="submit"], input[type="reset"], summary',
  checkbox: 'input[type="checkbox"]',
  combobox: "select:not([multiple])",
  group: "fieldset, details",
  heading: "h1, h2, h3, h4, h5, h6",
  link: "a[href]",
  list: "ul, ol",
  listitem: "li",
  navigation: "nav",
  radio: 'input[type="radio"]',
  searchbox: 'input[type="search"]',
  spinbutton: 'input[type="number"]',
  status: "output",
  table: "table",
  textbox:
    'input:not([type]), input[type="text"], input[type="email"], input[type="url"], input[type="tel"], textarea',
};

/** Whether `element` is hidden from assistive technology. */
export function isHidden(element: Element): boolean {
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (at.getAttribute("aria-hidden") === "true") return true;
    if (at instanceof HTMLElement && at.hidden) return true;
  }
  return false;
}

function text(element: Element | null | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function byIds(ids: string | null): string {
  return (ids ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => text(document.getElementById(id)))
    .join(" ")
    .trim();
}

/** The accessible name, as far as these tests need it. */
export function accessibleName(element: Element): string {
  const labelledBy = byIds(element.getAttribute("aria-labelledby"));
  if (labelledBy) return labelledBy;
  const label = element.getAttribute("aria-label");
  if (label) return label.trim();
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLButtonElement
  ) {
    const labels = [...(element.labels ?? [])].map(text).join(" ").trim();
    if (labels) return labels;
  }
  if (element instanceof HTMLTableElement && element.caption)
    return text(element.caption);
  if (element instanceof HTMLFieldSetElement)
    return text(element.querySelector(":scope > legend"));
  if (element instanceof HTMLDetailsElement)
    return text(element.querySelector(":scope > summary"));
  return text(element);
}

/** The accessible description (aria-describedby). */
export function accessibleDescription(element: Element): string {
  return byIds(element.getAttribute("aria-describedby"));
}

type NameMatch = string | RegExp;

function matches(name: string, wanted: NameMatch | undefined): boolean {
  if (wanted === undefined) return true;
  return typeof wanted === "string" ? name === wanted : wanted.test(name);
}

/** Every element of `role` (named `name`) inside `within`. */
export function allByRole(
  role: string,
  name?: NameMatch,
  within: ParentNode = document,
): HTMLElement[] {
  const implicit = IMPLICIT[role];
  const selector = [`[role="${role}"]`, implicit].filter(Boolean).join(", ");
  return [...within.querySelectorAll<HTMLElement>(selector)].filter(
    (element) =>
      !isHidden(element) &&
      // An explicit role wins over the implicit one.
      (element.getAttribute("role") ?? role) === role &&
      matches(accessibleName(element), name),
  );
}

/** The one element of `role` named `name`; throws on none or several. */
export function byRole(
  role: string,
  name?: NameMatch,
  within: ParentNode = document,
): HTMLElement {
  const found = allByRole(role, name, within);
  if (found.length !== 1)
    throw new Error(
      `byRole: ${found.length} elements of role ${role} named ${String(name)}`,
    );
  return found[0]!;
}

/** The element of `role` named `name`, or null. */
export function queryByRole(
  role: string,
  name?: NameMatch,
  within: ParentNode = document,
): HTMLElement | null {
  return allByRole(role, name, within)[0] ?? null;
}

/** The form control labelled `name` (any role). */
export function byLabel(name: NameMatch, within: ParentNode = document) {
  const found = [
    ...within.querySelectorAll<HTMLElement>(
      'input, textarea, select, [role="combobox"], [role="checkbox"], [role="radio"], [role="switch"]',
    ),
  ].filter(
    (element) =>
      !isHidden(element) &&
      !(element instanceof HTMLInputElement && element.type === "hidden") &&
      matches(accessibleName(element), name),
  );
  if (found.length !== 1)
    throw new Error(
      `byLabel: ${found.length} controls labelled ${String(name)}`,
    );
  return found[0]!;
}

/** Whether `text` is shown inside `within` (visible text, whitespace collapsed). */
export function hasText(text: string, within: Element = document.body) {
  return (within.textContent ?? "").replace(/\s+/g, " ").includes(text);
}
