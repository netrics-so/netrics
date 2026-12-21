/**
 * Text as every list's search compares it (the Build and Data areas'
 * lists, the wizards' pickers): compatibility-normalised (NFKC: a
 * decomposed "é" pasted from a file name, full-width letters), case
 * folded, "ß" as "ss" (so "STRASSE" finds "Straße") and accents folded
 * (so "cafe" finds "Café" and "kuche" finds "Küche").
 */
export function searchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ς/g, "σ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();
}

/** The longest search a list keeps from its URL (`?q=`). */
export const MAX_SEARCH = 200;

/** A query parameter's one value; a repeated or missing one is none. */
export const singleParam = (
  value: string | string[] | undefined,
): string | undefined => (typeof value === "string" ? value : undefined);
