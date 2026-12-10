/*
 * The Data & measures page's URL state (spec "Rulings after planning":
 * editors are query state on the data route, not routes of their own):
 *
 * - `?section=` the list shown: datasets (the default, left out),
 *   preparations or models.
 * - The open editor, one of `?model=`, `?preparation=` and `?reference=`,
 *   each an id or `new`; a new preparation may name the dataset it starts
 *   from (`&source=`). `?model=<id>` and `?preparation=<id>` are the links
 *   the Studio and the store-template updates have always used.
 *
 * Pure, so the server page and the client read the same thing.
 */

export const DATA_SECTIONS = ["datasets", "preparations", "models"] as const;
export type DataSection = (typeof DATA_SECTIONS)[number];

export type EditorParam =
  | { kind: "model"; id: string | "new" }
  | { kind: "preparation"; id: string | "new"; sourceId?: string }
  | { kind: "reference"; id: string | "new" }
  | null;

/** The editors' parameters, in the order the first present wins. */
const EDITOR_KINDS = ["model", "preparation", "reference"] as const;

/** No id is longer (dataset ids are at most 240 characters). */
const MAX_ID = 240;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether an id can name a preparation or model (both are UUIDs). */
export const isUuid = (id: string) => UUID.test(id);

/**
 * A parameter's value as an id: trimmed, a UUID lowercased; null when
 * missing, empty or longer than any id. Anything else stays as typed,
 * so the page can say that it names nothing.
 */
function idOf(value: string | null): string | null {
  const id = value?.trim();
  if (!id || id.length > MAX_ID) return null;
  return isUuid(id) ? id.toLowerCase() : id;
}

/** The editor the URL opens, or null for the lists. */
export function editorFromQuery(query: URLSearchParams): EditorParam {
  for (const kind of EDITOR_KINDS) {
    const id = idOf(query.get(kind));
    if (id === null) continue;
    if (kind === "preparation" && id === "new") {
      const sourceId = idOf(query.get("source"));
      return sourceId === null ? { kind, id } : { kind, id, sourceId };
    }
    return { kind, id };
  }
  return null;
}

/** The list the URL shows: datasets when missing or unknown. */
export function sectionFromQuery(query: URLSearchParams): DataSection {
  const value = query.get("section");
  return (DATA_SECTIONS as readonly string[]).includes(value ?? "")
    ? (value as DataSection)
    : "datasets";
}

/**
 * The page's URL for `section` with `editor` open (null: the list
 * alone). The default section is left out, as in every list's URL.
 */
export function editorHref(
  workspaceId: string,
  editor: EditorParam,
  section: DataSection,
): string {
  const params = new URLSearchParams();
  if (section !== "datasets") params.set("section", section);
  if (editor) {
    params.set(editor.kind, editor.id);
    if (editor.kind === "preparation" && editor.sourceId)
      params.set("source", editor.sourceId);
  }
  const query = params.toString();
  const path = `/workspaces/${workspaceId}/data`;
  return query ? `${path}?${query}` : path;
}

/** One value per editor, the same for the same URL (a key for its state). */
export function editorIdentity(editor: EditorParam): string | null {
  if (!editor) return null;
  return editor.kind === "preparation" && editor.sourceId
    ? `${editor.kind}:${editor.id}:${editor.sourceId}`
    : `${editor.kind}:${editor.id}`;
}
