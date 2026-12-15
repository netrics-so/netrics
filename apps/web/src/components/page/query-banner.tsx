"use client";

import { Banner, type BannerTone } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useUrlState } from "./use-url-state";

/*
 * A result carried in the query that asks the user to do something
 * elsewhere (remove a key at the provider, take back an access that was
 * not confirmed gone): a Banner that stays until dismissed, with the
 * provider's page as a link. Dismiss takes its parameters out of the URL
 * in place (useUrlState().shallow), so neither a reload nor Back brings
 * it again, and gives the focus on: to the next banner's Dismiss, else
 * to the page's title (focusable by script only), never to the page's
 * body. A plain success is a QueryNotice instead. With `once` the
 * parameters leave the URL as soon as the banner was shown, and the
 * banner stays until dismissed: a result told on arrival that a reload
 * or Back should not bring again.
 */

/** Marks each banner's Dismiss, to hand the focus on to the next one. */
const DISMISS = "data-query-banner-dismiss";

/** Where the focus goes once `button`'s banner is gone. */
function focusAfter(button: HTMLElement | null) {
  const all = [...document.querySelectorAll<HTMLElement>(`[${DISMISS}]`)];
  const index = button ? all.indexOf(button) : -1;
  const next = all[index + 1] ?? (index > 0 ? all[index - 1] : undefined);
  if (next) {
    next.focus();
    return;
  }
  const title = document.querySelector<HTMLElement>("h1");
  if (!title) return;
  if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
  title.focus({ preventScroll: true });
}

export type QueryBannerProps = {
  /** The query parameter that carries the result. */
  param: string;
  /** Parameters that only qualify it, removed with it. */
  companions?: string[];
  tone: BannerTone;
  title: string;
  /** The detail under the title. */
  children?: ReactNode;
  /** The provider's page, opened in a new tab. */
  link?: { href: string; label: string };
  /** The dismiss button's name. */
  dismissLabel: string;
  /** Take the parameters out of the URL once shown, not on Dismiss. */
  once?: boolean;
};

export function QueryBanner({
  param,
  companions = [],
  tone,
  title,
  children,
  link,
  dismissLabel,
  once = false,
}: QueryBannerProps) {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const [dismissed, setDismissed] = useState(false);
  const present = params.get(param) !== null;
  // With `once`: shown since its parameter was seen, gone from the URL.
  const [seen, setSeen] = useState(present);
  const own = useRef<HTMLButtonElement>(null);
  // Parameter names hold no spaces: one string keeps the effect's
  // dependencies stable across renders.
  const names = [param, ...companions].join(" ");
  const remove = useCallback(
    () =>
      shallow(Object.fromEntries(names.split(" ").map((name) => [name, null]))),
    [names, shallow],
  );
  useEffect(() => {
    if (!once || !present) return;
    setSeen(true);
    remove();
  }, [once, present, remove]);
  if (dismissed || !(present || (once && seen))) return null;
  const dismiss = () => {
    focusAfter(own.current);
    setDismissed(true);
    if (!once) remove();
  };
  return (
    <Banner
      tone={tone}
      title={title}
      role={tone === "error" ? "alert" : "status"}
      action={
        <>
          {link ? (
            <Button
              size="small"
              variant="secondary"
              icon="external-link"
              asChild
            >
              <a href={link.href} target="_blank" rel="noreferrer">
                {link.label}
              </a>
            </Button>
          ) : null}
          <IconButton
            ref={own}
            {...{ [DISMISS]: "" }}
            icon="close"
            variant="ghost"
            label={dismissLabel}
            onClick={dismiss}
          />
        </>
      }
    >
      {children}
    </Banner>
  );
}
