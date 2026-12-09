/*
 * Pure helpers of a control disabled with a reason, callable on the
 * server (Button renders there); the tooltip and its activation live in
 * disabled-reason-tooltip.tsx, a client module.
 */

/** The caller's own description first, then the reason's. */
export function describedBy(
  own: unknown,
  reasonId: string | undefined,
): string | undefined {
  return (
    [typeof own === "string" ? own : undefined, reasonId]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

/** Props without event handlers: a control disabled with a reason runs none. */
export function withoutHandlers(
  props: Record<string, unknown>,
): Record<string, unknown> {
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props))
    if (!/^on[A-Z]/.test(key)) rest[key] = value;
  return rest;
}
