/*
 * The Team page's URL state (spec "URL state, in one table"): the search
 * (`?q=`), the member flyout (`?member=<userId>`) and the invite flyout
 * (`?invite=1`). Pure: what a URL asks for, whatever arrives.
 */

export type TeamQuery = { q: string; member: string | null; invite: boolean };

type Raw = string | string[] | undefined;

/** The first value of a parameter given once or more. */
function first(value: Raw): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseTeamQuery(
  query: Record<string, string | string[] | undefined>,
): TeamQuery {
  const member = first(query.member)?.trim() ?? "";
  return {
    q: first(query.q) ?? "",
    member: member === "" ? null : member,
    invite: first(query.invite) === "1",
  };
}

/** The list's own parameters, as useListQuery writes them. */
export function teamQueryParams(query: {
  q: string;
}): Record<string, string | null> {
  return { q: query.q.trim() === "" ? null : query.q };
}

/** URLSearchParams as parseTeamQuery takes them (every value kept). */
export function searchRecord(
  params: URLSearchParams,
): Record<string, string[]> {
  const record: Record<string, string[]> = {};
  for (const [key, value] of params) (record[key] ??= []).push(value);
  return record;
}
