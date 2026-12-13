/**
 * Whether a key belongs to an input method (IME) that is composing
 * (Japanese, Chinese, Korean): its Enter confirms a candidate and its
 * Escape drops one, so they are not a control's commands. Safari sends
 * the confirming Enter after compositionend with keyCode 229, so both
 * are checked.
 */
export function isComposing(event: {
  isComposing?: boolean;
  keyCode?: number;
}): boolean {
  return event.isComposing === true || event.keyCode === 229;
}
