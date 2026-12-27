"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { ANNOUNCER } from "#lib/inert-outside";
import { usePortalContainer } from "#lib/portal-container";

/**
 * What a busy control is busy with ("Saving…"), said once per busy
 * period: a polite live region, portalled to the body (or where a
 * PortalContainer says) so it is never part of the control's name and
 * stays usable behind a layer (an announcer: lib/inert-outside keeps it).
 * The region is there before the first busy period; each period inserts
 * one new node, which screen readers announce, and removes it when the
 * period ends. A control that mounts busy says nothing (no change).
 */
export function BusyLive({ busy, label }: { busy: boolean; label: string }) {
  const container = usePortalContainer();
  // The body exists on the client only.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Counts the busy periods that began while mounted: each one's node
  // has its own key.
  const [period, setPeriod] = useState(0);
  const [wasBusy, setWasBusy] = useState(busy);
  if (busy !== wasBusy) {
    setWasBusy(busy);
    if (busy) setPeriod((count) => count + 1);
  }
  if (!mounted) return null;
  return createPortal(
    <span
      data-slot="button-busy-live"
      aria-live="polite"
      {...{ [ANNOUNCER]: "" }}
      className="sr-only"
    >
      {busy && period > 0 ? <span key={period}>{label}</span> : null}
    </span>,
    container ?? document.body,
  );
}
