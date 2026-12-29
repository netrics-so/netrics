/**
 * The data attributes on <html> (as dataset keys) that say a shell
 * shortcut is listening: `data-palette-shortcut` (Cmd/Ctrl+K) and
 * `data-menu-shortcut` (Cmd/Ctrl+B). Each listener is attached in an
 * effect, after hydration; until then the key does nothing. Nothing styles
 * them: they tell a test (or anything else) when the keys work.
 */
export const SHORTCUT_MARKS = {
  palette: "paletteShortcut",
  menu: "menuShortcut",
} as const;

/** How many listeners hold each mark (two providers, a remount). */
const holders = new Map<string, number>();

/**
 * Marks `<html>` while a listener of the key is attached; returns the
 * removal. Counted, so the mark stays while any listener is left: two
 * providers of one key never clear each other's.
 */
export function markShortcut(
  mark: (typeof SHORTCUT_MARKS)[keyof typeof SHORTCUT_MARKS],
): () => void {
  const root = document.documentElement;
  holders.set(mark, (holders.get(mark) ?? 0) + 1);
  root.dataset[mark] = "on";
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const left = (holders.get(mark) ?? 1) - 1;
    if (left > 0) holders.set(mark, left);
    else {
      holders.delete(mark);
      delete root.dataset[mark];
    }
  };
}
