"use client";

import { Spinner } from "@netrics/ui/components/spinner";
import { LinkTab, LinkTabs } from "@netrics/ui/components/tabs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type MouseEvent } from "react";

import type { ConnectionTab } from "./anchor-tabs";

/*
 * The connection page's tabs (spec "Detail page"): LinkTabs whose links
 * are the tabs' URLs, so Cmd/Ctrl and middle clicks open a tab elsewhere
 * and a copied link opens that tab. A plain click is followed in a
 * transition: the header, the banner and the shown tab stay (no
 * loading.tsx skeleton for the whole page), the chosen tab says it is
 * loading, and the focus stays on its link. No scroll to the top: the
 * tabs sit right under the header.
 */
export function ConnectionTabs({
  label,
  current,
  tabs,
}: {
  label: string;
  current: ConnectionTab;
  tabs: { tab: ConnectionTab; label: string; href: string; loading: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<ConnectionTab | null>(null);
  return (
    <LinkTabs label={label}>
      {tabs.map((entry) => (
        <LinkTab
          key={entry.tab}
          current={entry.tab === current}
          render={
            <Link
              href={entry.href}
              prefetch={false}
              scroll={false}
              onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                if (entry.tab === current && !pending) return;
                setTarget(entry.tab);
                startTransition(() => {
                  router.push(entry.href, { scroll: false });
                });
              }}
            />
          }
        >
          {entry.label}
          {pending && target === entry.tab ? (
            <Spinner label={entry.loading} className="ms-1.5 align-middle" />
          ) : null}
        </LinkTab>
      ))}
    </LinkTabs>
  );
}
