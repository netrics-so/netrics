/**
 * Text as a list's search compares it: compatibility-normalised (NFKC: a
 * decomposed "é" pasted from a file name, full-width letters) and case
 * folded, "ß" as "ss", so "STRASSE" finds "Straße". Shared by the Data
 * area's lists (Connected, Data & measures).
 */
export function searchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ς/g, "σ")
    .trim();
}
