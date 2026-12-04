/**
 * Copies text to the clipboard; false when the browser would not. The
 * Clipboard API needs a secure context, which a self-hosted instance on
 * plain HTTP is not (#993): there `navigator.clipboard` is missing, and the
 * older copy command on a selected, hidden text field still works while a
 * click is being handled. Callers say when copying failed, so the person can
 * select the text and copy it themselves.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Denied or unavailable: try the copy command below.
    }
  }
  return copyWithCommand(text);
}

function copyWithCommand(text: string): boolean {
  if (typeof document === "undefined") return false;
  // Selecting the field moves focus to it, and removing it leaves focus on
  // the page body: give focus back to the button that asked, so keyboard
  // users carry on from there.
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  try {
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    (focused as HTMLElement | null)?.focus?.();
  }
}
