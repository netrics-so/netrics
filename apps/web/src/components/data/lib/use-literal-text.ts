"use client";
/*
 * The builders' input-text hook, shared by the legacy LiteralField and the
 * Data area's (builder-logic.ts holds the pure logic).
 */
import { useState } from "react";

/**
 * Local input text that follows the literal: when the literal changes from
 * outside (another column, a reset), the text is read from it again.
 */
export function useLiteralText<T>(
  literal: T,
  text: (literal: T) => string[],
): [string[], (next: string[], emitted: T) => void] {
  const [state, setState] = useState(() => ({
    literal,
    text: text(literal),
  }));
  let current = state;
  if (state.literal !== literal) {
    current = { literal, text: text(literal) };
    setState(current);
  }
  return [
    current.text,
    (next, emitted) => setState({ literal: emitted, text: next }),
  ];
}
