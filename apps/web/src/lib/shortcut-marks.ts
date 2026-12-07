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
