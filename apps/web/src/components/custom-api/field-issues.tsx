"use client";

import {
  createContext,
  useContext,
  useMemo,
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
      const text = t(issue.message as "issues.nameRequired");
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
