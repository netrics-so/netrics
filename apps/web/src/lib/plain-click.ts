/**
 * A plain left click: no modifier (a new tab or window, a download) and
 * the main button. Links that act in place (ShallowLink, PageLink,
 * RouteTabs) take only these and leave the others to the browser.
 */
export function isPlainClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
