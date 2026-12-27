"use client";

/**
 * Finished flows (finishPageStates): Back from a wizard's Done leaves
 * the page in one press.
 */

import { useEffect } from "react";

import { needsSentinel, syncHistoryListener } from "./back-guards";
import { currentIndex, deadExtraToken, placeOfHere, underOf } from "./entries";
import { HOME, ID, memory, NO_UNDER, stateOf, text } from "./model";

/*
 * A finished flow (finishPageStates). A wizard whose steps are states of
 * one page (`?step=`) ends on a state that shows what it made (Done);
 * every earlier state of the page would show that same Done again once
 * the flow is finished, so the reader's Back from it would seem to do
 * nothing, once per step. While a flow is marked finished, a Back the
 * reader pressed that lands on an earlier state of its page's family
 * goes on past every state of that family (the walk Leave makes at Back,
 * leaveAtBack) to the entry before the page.
 *
 * Its five rules, each a test (leave-guard-finished.test.tsx):
 * 1. It only carries on a Back the reader pressed; it never moves by
 *    itself.
 * 2. It never acts on Forward: it acts only when the entry landed on lies
 *    below the one the page stood on, told by the Navigation API's index,
 *    else by the entries' own ids (`${DOCUMENT}.${n}`, counted up as
 *    entries are made, so of one document a smaller n is older). Where
 *    neither tells (no Navigation API and entries of another load), it
 *    does nothing.
 * 3. It never acts while any guard of the page holds unsaved work: that
 *    guard's own rules decide Back then.
 * 4. It never outlives its flow: releasing the flow drops its queued
 *    steps, and each step checks that its flow is still the current one.
 * 5. It never steps back from the first entry: with the Navigation API
 *    the walk stops at index 0; without it a step that finds nothing
 *    below (no popstate within a moment) is dropped.
 */
export type Finished = {
  /** The family (home) of the page's states. */
  family: string;
  /** The page's path. */
  path: string;
  /** The entry that shows the finished flow. */
  id: string;
  /** Where the page stood last: its index (Navigation API) and id. */
  at: { index: number | null; id: string | null };
  /** Its queued steps and their give-up timers. */
  pops: Set<() => void>;
  timers: Set<ReturnType<typeof setTimeout>>;
};

/** The current entry's id, as its own state or its extra entry tells. */
function idHere(): string | null {
  const state = stateOf();
  const dead = deadExtraToken();
  return text(state?.[ID]) ?? (dead === null ? null : underOf(state).id);
}

/** The page stands on a state of the finished flow's family. */
function onFinishedFamily(flow: Finished): boolean {
  if (window.location.pathname !== flow.path) return false;
  const state = stateOf();
  const dead = deadExtraToken();
  const identity = dead === null ? NO_UNDER : underOf(state);
  const id = text(state?.[ID]) ?? identity.id;
  return (text(state?.[HOME]) ?? id ?? identity.home) === flow.family;
}

/** An id's place among the entries one load made; null: not ours. */
function ordinal(id: string | null): { load: string; n: number } | null {
  const at = id?.lastIndexOf(".") ?? -1;
  if (!id || at < 0) return null;
  const n = Number(id.slice(at + 1));
  return Number.isInteger(n) ? { load: id.slice(0, at), n } : null;
}

/**
 * The entry the page landed on lies below the one it stood on (a Back):
 * by the Navigation API's index, else by the ids of one load; false when
 * neither can tell.
 */
function landedBelow(flow: Finished): boolean {
  const index = currentIndex();
  if (index !== null && flow.at.index !== null) return index < flow.at.index;
  const here = ordinal(idHere());
  const before = ordinal(flow.at.id);
  return !!here && !!before && here.load === before.load && here.n < before.n;
}

/** Remembers where the page stands now, for the next traversal. */
export function standHere(flow: Finished) {
  flow.at = { index: currentIndex(), id: idHere() };
}

/** Lets go of a flow: no step of it may act any more. */
function dropFlow(flow: Finished) {
  for (const timer of flow.timers) clearTimeout(timer);
  flow.timers.clear();
  if (flow.pops.size)
    memory.ownPops = memory.ownPops.filter((pop) => !flow.pops.has(pop));
  flow.pops.clear();
  if (memory.finished === flow) memory.finished = null;
}

/**
 * A traversal while a flow is finished, before the guards look at it:
 * true when it was the flow's (a Back it carries on). Rule 2: only a
 * Back; rule 3: not while a guard holds unsaved work.
 */
export function finishedFlowPop(flow: Finished): boolean {
  const back = landedBelow(flow);
  if (
    !back ||
    memory.sentinel !== null ||
    needsSentinel() ||
    !onFinishedFamily(flow)
  ) {
    standHere(flow);
    return false;
  }
  stepPastFamily(flow);
  return true;
}

/**
 * One step of the walk past the flow's family: a Back of the module's
 * own, queued as the flow's, given up when nothing lies below (rule 5).
 * Each step checks first that its flow is still the finished one and
 * that no guard turned dirty meanwhile (rules 3 and 4).
 */
function stepPastFamily(flow: Finished) {
  if (memory.finished !== flow) return;
  // Where this step leaves from: its traversal must land below it.
  standHere(flow);
  if (currentIndex() === 0) return;
  let moved = false;
  const step = () => {
    moved = true;
    flow.pops.delete(step);
    if (memory.finished !== flow) return;
    // Rule 2 for a queued step too: a traversal that did not land below
    // (a Forward pressed while the step waited) is not its Back.
    const back = landedBelow(flow);
    if (!back || needsSentinel() || !onFinishedFamily(flow)) {
      standHere(flow);
      return;
    }
    stepPastFamily(flow);
  };
  flow.pops.add(step);
  memory.ownPops.push(step);
  if (currentIndex() === null) {
    // Without the Navigation API: a Back that goes nowhere within a
    // moment found nothing below; its step is dropped.
    const timer = setTimeout(() => {
      flow.timers.delete(timer);
      if (moved) return;
      flow.pops.delete(step);
      memory.ownPops = memory.ownPops.filter((pop) => pop !== step);
      standHere(flow);
    }, 500);
    flow.timers.add(timer);
  }
  window.history.back();
}

/**
 * Marks the flow on the page's current entry as finished (a wizard made
 * what it set up and shows it, its Done step): from now on, until the
 * returned function is called, the reader's Back from it leaves the page
 * in one press, past every state the page pushed on the way (its steps),
 * to the entry before the page. Call it on the entry that shows the
 * finished flow; call the returned function when the flow is no longer
 * finished (a new one starts) or the page unmounts (useFinishedPageStates
 * does both). Without effect while a guard holds unsaved work.
 */
export function finishPageStates(): () => void {
  if (typeof window === "undefined") return () => {};
  if (memory.finished) dropFlow(memory.finished);
  const { id, home } = placeOfHere();
  const flow: Finished = {
    family: home,
    path: window.location.pathname,
    id,
    at: { index: currentIndex(), id },
    pops: new Set(),
    timers: new Set(),
  };
  memory.finished = flow;
  syncHistoryListener();
  // A document left for the back/forward cache takes no step along: a
  // step still queued then would take the next traversal after a
  // restore for its own. Restored, the flow stands where the page is.
  const onPageHide = () => {
    for (const timer of flow.timers) clearTimeout(timer);
    flow.timers.clear();
    if (flow.pops.size)
      memory.ownPops = memory.ownPops.filter((pop) => !flow.pops.has(pop));
    flow.pops.clear();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && memory.finished === flow) standHere(flow);
  };
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    dropFlow(flow);
    syncHistoryListener();
  };
}

/**
 * finishPageStates for a component: while `done` (a wizard's Done step is
 * shown for what it made), Back leaves the page in one press.
 */
export function useFinishedPageStates(done: boolean): void {
  useEffect(() => (done ? finishPageStates() : undefined), [done]);
}
