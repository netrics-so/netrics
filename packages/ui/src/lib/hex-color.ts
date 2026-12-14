/*
 * Hex colours as a ColorField takes them. A colour is stored as
 * `#rrggbb` in lower case (what a native colour input reads and writes,
 * and what a dashboard theme stores); people also type or paste the
 * short form and leave out the "#".
 */

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * The colour `text` names as `#rrggbb` in lower case, or null.
 * "#abc", "abc", "#AABBCC" and "aabbcc" are all "#aabbcc"; spaces
 * around it (a paste) are ignored. Anything else ("#12", "#ggg", "",
 * "rgb(1, 2, 3)", "red") is null.
 */
export function parseHex(text: string): string | null {
  const match = HEX.exec(text.trim());
  if (!match) return null;
  const digits = match[1]!.toLowerCase();
  return digits.length === 3
    ? `#${[...digits].map((digit) => digit + digit).join("")}`
    : `#${digits}`;
}

/**
 * True for the six-digit form only: the form typing ends on. While a
 * colour is typed, "#123" is on the way to "#123456" and is not taken
 * yet; it is taken when it is pasted or the field is left.
 */
export function isFullHex(text: string): boolean {
  return /^#?[0-9a-f]{6}$/i.test(text.trim());
}
