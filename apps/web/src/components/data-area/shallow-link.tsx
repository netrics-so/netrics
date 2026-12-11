"use client";

import type { ComponentProps, MouseEvent } from "react";

import { LEAVE_GUARD_SELF, pushPageState } from "@/lib/leave-guard";

export type ShallowLinkProps = Omit<ComponentProps<"a">, "href"> & {
  /** Another URL of this same page (another `?step=`). */
  href: string;
  /**
   * "self" (default): nothing is lost by following it (the page keeps
   * what was typed), so the leave guard lets it pass. "page": following
   * it drops unsaved work, so the page's leave guard asks first, as for
   * any link.
   */
  guard?: "self" | "page";
};

/**
 * A link to another state of the same page, followed without a
 * navigation (plan Task 19, the Add source wizard's steps): a history
 * entry of its own (`pushPageState`: a `history.pushState`, which Next's
 * router takes over, so useSearchParams, Back and Forward see it; on the
 * leave guard's extra entry, that entry taken over), no server request,
 * and the page stays mounted, so what was typed into it stays. A modified click
 * (new tab, new window) is the plain link it is.
 */
export function ShallowLink({
  href,
  guard = "self",
  onClick,
  ...props
}: ShallowLinkProps) {
  return (
    <a
      {...props}
      href={href}
      {...(guard === "self" ? { [LEAVE_GUARD_SELF]: "" } : {})}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (
          href ===
          window.location.pathname +
            window.location.search +
            window.location.hash
        )
          return;
        pushPageState(href);
      }}
    />
  );
}
