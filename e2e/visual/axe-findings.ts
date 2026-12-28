/**
 * What an axe run reports, as the visual checks read it: each violation
 * with the nodes it found. One finding is left out: aria-hidden-focus on
 * Base UI's focus guards, 1 px aria-hidden spans with tabindex 0 at the
 * edges of an open popup that hand the focus on as soon as they get it
 * (its focus trap and portal tab order); axe reports them depending on
 * where they sit in the viewport (the open Select at 375 and 1280 px).
 * Every other rule still checks the guards, and aria-hidden-focus every
 * other node.
 */

/** The part of an axe result this reads. */
export interface AxeViolation {
  id: string;
  help: string;
  nodes: { target: unknown[]; html: string }[];
}

export interface Finding {
  rule: string;
  help: string;
  nodes: string[];
}

const FOCUS_GUARD = "data-base-ui-focus-guard";

/** A Base UI focus guard (the node's own tag carries the attribute). */
function isFocusGuard(html: string): boolean {
  const tag = html.match(/^<[^>]*>/)?.[0] ?? "";
  return tag.includes(FOCUS_GUARD);
}

export function axeFindings(violations: AxeViolation[]): Finding[] {
  return violations
    .map((violation) => ({
      rule: violation.id,
      help: violation.help,
      nodes: violation.nodes
        .filter(
          (node) =>
            !(violation.id === "aria-hidden-focus" && isFocusGuard(node.html)),
        )
        .map((node) => node.target.join(" ")),
    }))
    .filter((finding) => finding.nodes.length > 0);
}
