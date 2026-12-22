"use client";

import { cn } from "@netrics/ui/lib/cn";

/**
 * Moves the focus to the content container (`main#main`). Focusable only
 * for that moment: a lasting tabindex would make every click in the page
 * focus the container instead of leaving the focus where the page puts it.
 */
function focusContent() {
  const element = document.getElementById("main");
  if (!element) return;
  element.tabIndex = -1;
  element.addEventListener("blur", () => element.removeAttribute("tabindex"), {
    once: true,
  });
  element.focus();
}

/**
 * The first tab stop of the shell and the site frame: past the top bar
 * (and the menu) to the page, shown only while it has the keyboard
 * focus.
 */
export function SkipLink({ label }: { label: string }) {
  return (
    <a
      href="#main"
      data-testid="skip-link"
      onClick={(event) => {
        event.preventDefault();
        focusContent();
      }}
      className={cn(
        "fixed top-2 left-2 z-(--z-layer) -translate-y-16 rounded-full bg-ink px-4 py-2.5 font-medium text-on-ink no-underline opacity-0",
        "outline-none focus-visible:translate-y-0 focus-visible:opacity-100 focus-visible:focus-ring",
      )}
    >
      {label}
    </a>
  );
}
