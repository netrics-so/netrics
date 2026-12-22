"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { Banner } from "@netrics/ui/components/banner";

/*
 * A card's error line on the Account page (spec "Account": 429 is the
 * Password card's error line, a failed sign-out the Session card's). Each
 * is a Banner inside its card; the page shows at most one Banner, so the
 * cards share one scope and the last failure is the one shown: a new
 * failure in one card hides the other card's.
 */

type Scope = {
  owner: string | null;
  claim(id: string): void;
  release(id: string): void;
};

const ScopeContext = createContext<Scope | null>(null);

/** The scope of the page's cards: at most one of their Banners shows. */
export function CardBannerScope({ children }: { children: ReactNode }) {
  const [owner, setOwner] = useState<string | null>(null);
  const value = useMemo<Scope>(
    () => ({
      owner,
      claim: (id) => setOwner(id),
      release: (id) => setOwner((last) => (last === id ? null : last)),
    }),
    [owner],
  );
  return <ScopeContext value={value}>{children}</ScopeContext>;
}

export type CardBannerState = {
  /** The message to show, or null (none, or another card's shows). */
  message: string | null;
  ref: RefObject<HTMLDivElement | null>;
  /** Shows `message` in this card's Banner, which takes the focus. */
  show(message: string): void;
  clear(): void;
};

/** One card's error line, `id` naming the card within the scope. */
export function useCardBanner(id: string): CardBannerState {
  const scope = useContext(ScopeContext);
  const [state, setState] = useState<{ message: string; seq: number } | null>(
    null,
  );
  const ref = useRef<HTMLDivElement | null>(null);
  const shown =
    state !== null && (scope === null || scope.owner === id)
      ? state.message
      : null;
  const seq = state?.seq ?? 0;

  // Once the Banner is drawn (the card's controls enabled again): focus.
  useLayoutEffect(() => {
    if (seq > 0) ref.current?.focus();
  }, [seq]);

  const claim = scope?.claim;
  const release = scope?.release;
  const show = useCallback(
    (message: string) => {
      setState((last) => ({ message, seq: (last?.seq ?? 0) + 1 }));
      claim?.(id);
    },
    [claim, id],
  );
  const clear = useCallback(() => {
    setState(null);
    release?.(id);
  }, [release, id]);
  return { message: shown, ref, show, clear };
}

/** The card's Banner while it has a message to show. */
export function CardBanner({
  banner,
  ...native
}: {
  banner: CardBannerState;
  "data-testid": string;
}) {
  if (banner.message === null) return null;
  return (
    <Banner
      ref={banner.ref}
      tone="error"
      title={banner.message}
      role="alert"
      tabIndex={-1}
      className="outline-none focus-visible:focus-ring"
      {...native}
    />
  );
}
