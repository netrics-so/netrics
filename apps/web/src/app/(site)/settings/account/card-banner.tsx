"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { FormFailure } from "@/components/form-flyout";

/*
 * A card's error line on the Account page (spec "Account": 429 is the
 * Password card's error line, a failed sign-out the Session card's). Each
 * is the app's one focused failure Banner (FormFailure) inside its card;
 * the page shows at most one Banner, so the cards share one scope and the
 * last failure is the one shown: a new failure in one card hides the
 * other card's.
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
  /** Counts the failures told: the same words again take the focus too. */
  attempt: number;
  /** Shows `message` in this card's Banner, which takes the focus. */
  show(message: string): void;
  clear(): void;
};

/** One card's error line, `id` naming the card within the scope. */
export function useCardBanner(id: string): CardBannerState {
  const scope = useContext(ScopeContext);
  const [state, setState] = useState<{
    message: string;
    attempt: number;
  } | null>(null);
  const shown =
    state !== null && (scope === null || scope.owner === id)
      ? state.message
      : null;

  const claim = scope?.claim;
  const release = scope?.release;
  const show = useCallback(
    (message: string) => {
      setState((last) => ({ message, attempt: (last?.attempt ?? 0) + 1 }));
      claim?.(id);
    },
    [claim, id],
  );
  const clear = useCallback(() => {
    setState(null);
    release?.(id);
  }, [release, id]);
  return { message: shown, attempt: state?.attempt ?? 0, show, clear };
}

/** The card's Banner while it has a message to show (FormFailure). */
export function CardBanner({
  banner,
  "data-testid": testId,
}: {
  banner: CardBannerState;
  "data-testid": string;
}) {
  return (
    <FormFailure
      title={banner.message}
      attempt={banner.attempt}
      data-testid={testId}
    />
  );
}
