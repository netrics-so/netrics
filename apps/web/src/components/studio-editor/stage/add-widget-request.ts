/*
 * The empty slide's "Add widget" (web UI redesign, stage 5, Task 11; spec
 * "The editing overlay": "an Add widget button that opens the add
 * popover"): the stage asks, the rail's add list answers (its popover in
 * the compact rail, its first tile in the wide rail's palette). One
 * Studio at a time, so a module-level set of listeners.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** Asks the rail's add list to open; true when one listened. */
export function requestAddWidget(): boolean {
  for (const listener of listeners) listener();
  return listeners.size > 0;
}

/** Listens for the stage's asks; returns the unsubscribe. */
export function onAddWidgetRequest(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
