/**
 * How long an action that leaves the page (a delete that moves to the
 * list, a copy that opens the editor) waits for its navigation before it
 * takes the navigation as failed and lets the page act again. Shared by
 * every such action, so they all give up alike.
 */
export const NAVIGATION_GIVE_UP_MS = 15_000;
