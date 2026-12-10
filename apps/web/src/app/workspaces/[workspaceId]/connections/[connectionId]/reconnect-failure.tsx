"use client";

import { IconButton } from "@netrics/ui/components/icon-button";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { useUrlState } from "@/components/data-area/use-url-state";

import type { ReconnectFailure } from "./query-results";

/**
 * Why the last reconnect attempt failed (`?oauth=<failure>`), inside the
 * reconnect banner, so the page keeps one error banner and the reason
 * stays readable (spec: an OAuth failure is a lasting banner, not a
 * passing notice). Shown while the URL carries it; Dismiss takes the
 * parameter out in place (neither a reload nor Back brings it again)
 * and hands the focus to the page's title.
 */
export function ReconnectFailureDetail({
  failure,
}: {
  failure: ReconnectFailure;
}) {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || params.get(failure.param) === null) return null;
  const dismiss = () => {
    setDismissed(true);
    shallow({ [failure.param]: null });
    const title = document.querySelector<HTMLElement>("h1");
    if (!title) return;
    if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
    title.focus({ preventScroll: true });
  };
  return (
    <div
      data-slot="reconnect-failure"
      className="mt-2 flex items-start gap-2 border-t border-current/20 pt-2"
    >
      <div className="min-w-0 flex-1">
        <p className="m-0 font-semibold break-words">{failure.title}</p>
        <p className="m-0 break-words">{failure.detail}</p>
      </div>
      <IconButton
        icon="close"
        variant="ghost"
        label={failure.dismissLabel}
        onClick={dismiss}
      />
    </div>
  );
}
