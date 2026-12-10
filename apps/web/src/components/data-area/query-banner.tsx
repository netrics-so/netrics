"use client";

import { Banner, type BannerTone } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";

import { useUrlState } from "./use-url-state";

/*
 * A result carried in the query that asks the user to do something
 * elsewhere (remove a key at the provider, take back an access that was
 * not confirmed gone): a Banner that stays until dismissed, with the
 * provider's page as a link. Dismiss takes its parameters out of the URL
 * in place (useUrlState().shallow), so neither a reload nor Back brings
 * it again. A plain success is a QueryNotice instead.
 */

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
};

export function QueryBanner({
  param,
  companions = [],
  tone,
  title,
  children,
  link,
  dismissLabel,
}: QueryBannerProps) {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || params.get(param) === null) return null;
  const dismiss = () => {
    setDismissed(true);
    shallow(
      Object.fromEntries([param, ...companions].map((name) => [name, null])),
    );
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
