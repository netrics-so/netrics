"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { FieldIssue } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";

/** A server's refusal that names a field: its words, and their language. */
export interface FieldRefusal {
  text: string;
  lang?: string;
}

interface FieldIssuesValue {
  error(field: string): { text: string; lang?: string } | undefined;
  leave(field: string): void;
}

const FieldIssuesContext = createContext<FieldIssuesValue>({
  error: () => undefined,
  leave: () => {},
});

/**
 * The open issues of the builder's step at their fields (plan Task 22):
 * a field shows its issue when it holds a wrong value, or once it was
 * left empty; a refusal from the server that names the field shows
 * there at once, until that field's value changes (the user is fixing
 * it; the next request answers anew). `issues` are the step's placed
 * issues that block it now (the hints of a saved definition are not
 * errors). `refusalKey` names the refusal (the failure object): a new
 * one shows at every field it names again.
 */
export function FieldIssuesProvider({
  issues,
  refusals = {},
  refusalKey = null,
  children,
}: {
  issues: readonly FieldIssue[];
  refusals?: Readonly<Record<string, FieldRefusal>>;
  refusalKey?: unknown;
  children: ReactNode;
}) {
  const t = useT("customApi");
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  // The fields changed since the refusal `key` was shown.
  const [changed, setChanged] = useState<{
    key: unknown;
    fields: ReadonlySet<string>;
  }>({ key: refusalKey, fields: new Set() });
  const edited =
    changed.key === refusalKey ? changed.fields : new Set<string>();
  const value = useMemo<FieldIssuesValue>(() => {
    const shown = new Map<string, string[]>();
    for (const issue of issues) {
      if (!issue.filled && !left.has(issue.field)) continue;
      const text = t(issue.message as "issues.nameRequired", issue.values);
      const list = shown.get(issue.field) ?? [];
      if (!list.includes(text)) list.push(text);
      shown.set(issue.field, list);
    }
    return {
      error: (field) => {
        const refusal = edited.has(field) ? undefined : refusals[field];
        if (refusal) return refusal;
        const list = shown.get(field);
        return list ? { text: list.join(" ") } : undefined;
      },
      leave: (field) =>
        setLeft((current) =>
          current.has(field) ? current : new Set([...current, field]),
        ),
    };
  }, [issues, refusals, edited, left, t]);
  return (
    <FieldIssuesContext.Provider value={value}>
      {/* A typed change to a field (any input below) ends its refusal. */}
      <div
        className="contents"
        onInput={(event) => {
          const id = (event.target as HTMLElement).id;
          if (!id || !refusals[id] || edited.has(id)) return;
          setChanged({ key: refusalKey, fields: new Set([...edited, id]) });
        }}
      >
        {children}
      </div>
    </FieldIssuesContext.Provider>
  );
}

/**
 * A field's issue for Field (`error`, `errorLang`) and the control's
 * `onBlur`, which lets an empty required field say what it needs.
 */
export function useFieldIssue(field: string): {
  error?: string;
  errorLang?: string;
  onBlur: () => void;
} {
  const { error, leave } = useContext(FieldIssuesContext);
  const found = error(field);
  return {
    ...(found ? { error: found.text } : {}),
    ...(found?.lang ? { errorLang: found.lang } : {}),
    onBlur: () => leave(field),
  };
}

/** Field's props for a field's issue (error and its language). */
export function issueProps(issue: ReturnType<typeof useFieldIssue>) {
  return {
    ...(issue.error ? { error: issue.error } : {}),
    ...(issue.errorLang ? { errorLang: issue.errorLang } : {}),
  };
}

type Revealer = (target: string) => void;

const RevealContext = createContext<(revealer: Revealer) => () => void>(
  () => () => {},
);

/**
 * "Before you continue" opens what hides a field (plan Task 23): the
 * builder's list calls `reveal(target)` before it moves the focus to the
 * field, and every part of the step that can hide fields (the field
 * mapping's search and its details) registers what to open for a
 * target. Wrap the step in `RevealProvider value={register}`.
 */
export function useRevealers(): {
  register: (revealer: Revealer) => () => void;
  reveal: (target: string) => void;
} {
  const [revealers] = useState(() => new Set<Revealer>());
  return useMemo(
    () => ({
      register: (revealer) => {
        revealers.add(revealer);
        return () => revealers.delete(revealer);
      },
      reveal: (target) => {
        for (const revealer of revealers) revealer(target);
      },
    }),
    [revealers],
  );
}

export const RevealProvider = RevealContext.Provider;

/** Registers what this part opens for a field it hides (see useRevealers). */
export function useReveal(revealer: Revealer) {
  const register = useContext(RevealContext);
  const latest = useRef(revealer);
  useEffect(() => {
    latest.current = revealer;
  });
  useEffect(() => register((target) => latest.current(target)), [register]);
}
