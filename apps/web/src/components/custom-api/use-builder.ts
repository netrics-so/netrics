"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import type {
  CustomApiDefinitionDraft,
  CustomApiDefinitionResponse,
  CustomApiTestResponse,
} from "@netrics/contracts";

import {
  DEFAULT_DEFINITION_TAB,
  DEFINITION_TABS,
} from "@/app/workspaces/[workspaceId]/custom-apis/[definitionId]/definition-tabs";
import { tabFromParam } from "@/components/page/tab-param";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { CustomApiRequestError } from "@/lib/custom-api";
import {
  BUILDER_STEPS,
  draftTestFingerprint,
  emptyBuilderState,
  requiredSecrets,
  resolveBuilderStep,
  stateFromDefinition,
  stepHints,
  stepIssues,
  withReadOnlyChecked,
  type BuilderState,
  type BuilderStep,
  type StepOptions,
} from "@/lib/custom-api-builder";
import {
  builderOfDefinitionDraft,
  readStoredBuilder,
  writeStoredBuilder,
} from "@/lib/custom-api-storage";
import {
  goneBy,
  kept,
  SAVED,
  useSaveConflict,
} from "@/components/data/editor/use-save-conflict";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  pushPageState,
  releaseHistoryGuard,
  replacePageState,
  subscribePageState,
  useBackLeavesPage,
  useLeaveGuard,
} from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { viewerTimeZone } from "@/lib/viewer-time-zone";

import {
  afterSecretsSent,
  builderErrorMessage,
  defaultClient,
  ensureDraft,
  moveToStep,
  readOnlyChallenge,
  runTest,
  saveAndConnect,
  startSignIn,
  storeDefinitionDraft,
  syncDraft,
  testReady,
  typedSecretsFor,
  type BuilderClient,
} from "./builder-actions";

type SavedDefinition = CustomApiDefinitionResponse["definition"];
type Pending =
  "draft" | "secrets" | "test" | "save" | "saveDraft" | "discard" | null;
/**
 * What a refused request was for: a step change, the login, the sign-in,
 * a save, Save draft.
 */
type FailureKind = "draft" | "secrets" | "signIn" | "save" | "saveDraft";

/** A test waiting for "this request only reads data" (ADR 0030 §2). */
export interface PendingChallenge {
  hash: string;
  pages: number;
  /** draftTestFingerprint of the request the server hashed. */
  fingerprint: string;
}

/** The challenge is still about the request the state would send. */
export function challengeCurrent(
  challenge: PendingChallenge,
  state: BuilderState,
): boolean {
  return challenge.fingerprint === draftTestFingerprint(state);
}

/**
 * The confirmation a test sends without asking again: the last confirmed
 * one, while the request is exactly the one it was given for.
 */
export function rememberedConfirmation(
  confirmed: Pick<PendingChallenge, "hash" | "fingerprint"> | null,
  state: BuilderState,
): string | undefined {
  return confirmed && confirmed.fingerprint === draftTestFingerprint(state)
    ? confirmed.hash
    : undefined;
}

/**
 * The remembered test confirmation after an edit (ADR 0030 §2): kept while
 * the request is the same, dropped by the first request-shaping change.
 * Once dropped it stays dropped, so undoing the change asks again.
 */
export function keptTestConfirmation<
  T extends Pick<PendingChallenge, "hash" | "fingerprint">,
>(confirmed: T | null, state: BuilderState): T | null {
  return confirmed && confirmed.fingerprint === draftTestFingerprint(state)
    ? confirmed
    : null;
}

/**
 * A finished test applied to the state as it is now (#887). Without an
 * edit since the test started, the test's state; otherwise the newer
 * edits stay and only what the test learned is taken (the stored secret
 * names and the result), so neither an edit nor an invalidated
 * confirmation is overwritten by the snapshot the test was sent from.
 */
export function stateAfterTest(
  current: BuilderState,
  sent: BuilderState,
  result: BuilderState,
  original?: CustomApiDefinitionResponse["definition"]["document"],
): BuilderState {
  if (current === sent) return result;
  return withReadOnlyChecked(
    { ...current, secretsSet: result.secretsSet, lastTest: result.lastTest },
    original,
  );
}

/** Whether the request changed while a test ran (#887). */
export interface TestWatch {
  /** draftTestFingerprint of the request the test sent. */
  fingerprint: string;
  /** A request-shaping edit happened since; it stays true once set. */
  shaped: boolean;
}

/** Starts watching the edits made while a test of `sent` runs. */
export function watchTest(sent: BuilderState): TestWatch {
  return { fingerprint: draftTestFingerprint(sent), shaped: false };
}

/**
 * The watch after the state became `state`: an edit that shapes the
 * request marks it for good, so an edit that is undone still counts.
 */
export function watchEdit(watch: TestWatch, state: BuilderState): TestWatch {
  return watch.shaped || draftTestFingerprint(state) === watch.fingerprint
    ? watch
    : { ...watch, shaped: true };
}

/**
 * The test confirmation to remember after a confirmed test was sent: only
 * when no request-shaping edit happened during the test, so a confirmation
 * dropped by an edit (even one undone since) never comes back, while
 * renaming the definition keeps it (#887).
 */
export function confirmationAfterTest(
  hash: string | undefined,
  sent: BuilderState,
  watch: TestWatch,
): Pick<PendingChallenge, "hash" | "fingerprint"> | null {
  return hash && !watch.shaped
    ? { hash, fingerprint: draftTestFingerprint(sent) }
    : null;
}

/**
 * The typed secrets after a test stored `sent` on the draft (#887): those
 * still holding the value sent are cleared; one typed or changed while the
 * test ran stays, as it was never stored.
 */
export function secretInputsAfterTest(
  current: Record<string, string>,
  sent: Readonly<Record<string, string>> | null,
): Record<string, string> {
  if (!sent) return current;
  const next: Record<string, string> = {};
  for (const [name, value] of Object.entries(current))
    if (sent[name] !== value) next[name] = value;
  return next;
}

/**
 * What a builder state holds that the user edits, for comparing it with
 * where it started: the facts the server answers with (the stored secret
 * names, the last test) are not edits.
 */
export function editedPart(state: BuilderState): string {
  const { lastTest: _test, secretsSet: _secrets, ...rest } = state;
  return JSON.stringify(rest);
}

/**
 * Whether the builder holds work that leaving would lose (plan Task 22):
 * its state differs from where it started (the saved definition, or an
 * empty new builder), or a secret is typed and not sent. Typing a value
 * and putting the old one back is no work.
 */
export function unsavedWork(
  state: BuilderState,
  baseline: BuilderState,
  secretInputs: Readonly<Record<string, string>>,
): boolean {
  return (
    Object.values(secretInputs).some((value) => value) ||
    editedPart(state) !== editedPart(baseline)
  );
}

export interface CustomApiBuilderProps {
  workspaceId: string;
  /** Editing a saved definition (its current version). */
  definition?: SavedDefinition;
  /** May edit (new: connections:create; saved: connections:update). */
  canEdit: boolean;
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  /** The draft of this builder (`?draft=`), kept across a reload. */
  draftId?: string | null;
  /**
   * A saved draft of a new definition (#1188, `?resume=`): the builder
   * continues it, at its step, and "Save draft" saves over it.
   */
  savedDraft?: CustomApiDefinitionDraft | null;
  /** The `?step=` the page was loaded with (its first render's step). */
  step?: string | null;
  /** Tests: where to start. */
  initial?: { state?: BuilderState; step?: BuilderStep; baseVersion?: number };
  /** Tests: the API client. */
  api?: BuilderClient;
}

/**
 * The query string `search` with `changes` applied (null removes one),
 * as `?a=b` or "" when nothing is left.
 */
export function withQuery(
  search: string,
  changes: Record<string, string | null>,
): string {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Whether a history entry's URL shows the builder this page shows: the
 * same path, and not another tab of a saved definition's page (another
 * `?tab=` there unmounts the builder; an unknown one shows it).
 */
export function builderEntry(url: URL, pathname: string): boolean {
  return (
    url.pathname === pathname &&
    tabFromParam(
      url.searchParams.get("tab") ?? undefined,
      DEFINITION_TABS,
      DEFAULT_DEFINITION_TAB,
    ) === "builder"
  );
}

/** The path of the page a builder is on: a new custom API, or a saved one. */
export function builderPath(
  workspaceId: string,
  definitionId: string | null,
): string {
  return `/workspaces/${workspaceId}/custom-apis/${definitionId ?? "new"}`;
}

/** The page's own URL: path and query; on the server, the query only. */
const clientUrl = () => window.location.pathname + window.location.search;

/**
 * The builder's state and actions (plan Task 21), apart from rendering:
 * the definition being built, its draft (the test login on the server,
 * created on the first entry to Login, and the tab's session copy that a
 * reload or the OAuth round trip restores, `?draft=`), the test watch
 * (#887), saving, and the step in the URL.
 *
 * The step is `?step=`. A step change runs the draft's update first
 * (moveToStep), then adds a history entry (pushPageState), so browser
 * Back and Forward walk the steps; the page stays mounted and keeps what
 * was typed. A requested step is resolved when the URL asks for it
 * (resolveBuilderStep): one ahead of what is filled in opens the first
 * step that is not complete, and its URL is replaced (not pushed). The
 * step shown for a URL stays what it was resolved to, so an edit (or a
 * test's answer) never moves the page off the step it is on.
 *
 * Unsaved work: while the state differs from where the builder started
 * (the saved definition, or an empty new builder; unsavedWork) or a
 * secret is typed and not sent, until it is saved or discarded, leaving
 * by a link (the menu, a tab of the
 * definition's page, the back link), the palette, the header's Archive
 * or a reload asks once. Browser Back asks only where it would leave the
 * builder (the entry below is not the builder's: useBackLeavesPage);
 * between steps it loses nothing.
 */
export function useBuilder({
  workspaceId,
  definition,
  draftId: initialDraftId = null,
  savedDraft = null,
  step: loadedStep = null,
  initial,
  api = defaultClient,
}: CustomApiBuilderProps) {
  const t = useT("customApi");
  const data = useT("data");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  // A saved draft of a new definition (#1188): its input and step, read
  // once (a draft in an unreadable shape starts the builder empty).
  const [fromDraft] = useState(() =>
    savedDraft && !definition ? builderOfDefinitionDraft(savedDraft) : null,
  );
  const [state, setState] = useState<BuilderState>(() => {
    if (initial?.state) return initial.state;
    if (definition) {
      const state = stateFromDefinition(definition.document);
      return { ...state, projectId: definition.projectId };
    }
    if (fromDraft) return fromDraft.state;
    return emptyBuilderState(locale, "UTC");
  });
  /**
   * What is saved, for "unsaved": the saved definition, the saved draft
   * (#1188; after "Save draft", what it saved), or a new builder as it
   * opened (in the viewer's time zone). A restored session copy is
   * compared with that too, so the work from before a reload still
   * counts.
   */
  const [baseline, setBaseline] = useState<BuilderState>(state);
  const [draftId, setDraftId] = useState<string | null>(initialDraftId);
  /** The saved draft of this new definition (#1188), once there is one. */
  // One that cannot be read (#1188 review) is never saved over: the
  // builder says so and starts empty, and "Save draft" makes a new one.
  const unreadableDraft = savedDraft !== null && !definition && !fromDraft;
  const [definitionDraftId, setDefinitionDraftId] = useState<string | null>(
    fromDraft ? savedDraft!.id : null,
  );
  const [pending, setPending] = useState<Pending>(null);
  /** A request runs: a second click while it does is ignored. */
  const busyRef = useRef(false);
  const [error, setErrorText] = useState<string | null>(null);
  /** What failed last and why (a refusal's cause), with `error`. */
  const [failure, setFailure] = useState<{
    kind: FailureKind;
    cause: unknown;
  } | null>(null);
  const setError = (text: string | null) => {
    setErrorText(text);
    if (text === null) setFailure(null);
  };
  const [testError, setTestError] = useState<string | null>(null);
  /**
   * A JSON-body POST test waiting for its read-only confirmation (ADR
   * 0030): the server's hash, and the fingerprint of the request it was
   * asked for. Only the state, never a copy of it, is sent on confirm.
   */
  const [challenge, setChallenge] = useState<PendingChallenge | null>(null);
  /** The last test request confirmed and sent: its hash and fingerprint. */
  const [confirmedTest, setConfirmedTest] = useState<Pick<
    PendingChallenge,
    "hash" | "fingerprint"
  > | null>(null);
  const [secretsLost, setSecretsLost] = useState(false);
  const [testedFields, setTestedFields] = useState<string | null>(null);
  const [pagingTest, setPagingTest] = useState<CustomApiTestResponse | null>(
    null,
  );
  const [saved, setSaved] = useState<CustomApiDefinitionResponse | null>(null);
  // Editing: the version this editor's state was loaded from. A reload or
  // the OAuth round trip keeps it, so a newer save by someone else answers
  // custom_api_definition_stale instead of being overwritten.
  const [baseVersion, setBaseVersion] = useState<number | null>(
    initial?.baseVersion ?? definition?.currentVersion ?? null,
  );
  // Secrets typed but not saved yet: only here, never stored.
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  /** Saved, discarded or off to the provider's sign-in: nothing to keep. */
  const [finished, setFinished] = useState(false);
  /** The mount's restore ran (the session copy, if any, is in the state). */
  const [ready, setReady] = useState(false);
  /** The step the session copy was on, while the URL names none yet. */
  const [restoredStep, setRestoredStep] = useState<BuilderStep | null>(null);
  /** While a test runs: whether an edit shaped the request (#887). */
  const testWatch = useRef<TestWatch | null>(null);
  useEffect(() => {
    if (testWatch.current)
      testWatch.current = watchEdit(testWatch.current, state);
  }, [state]);
  const editing = definition !== undefined;
  // The document saveAndConnect saves against: the step checks use it too.
  const stepOptions: StepOptions = {
    editing,
    ...(definition ? { original: definition.document } : {}),
  };
  const definitionId = definition?.id ?? null;

  // The URL: `?step=` and `?draft=` (the server's render knows the query
  // the page was loaded with).
  const serverUrl = withQuery("", {
    ...(savedDraft && !definition ? { resume: savedDraft.id } : {}),
    ...(initialDraftId ? { draft: initialDraftId } : {}),
    ...(loadedStep ? { step: loadedStep } : {}),
  });
  const url = useSyncExternalStore(
    subscribePageState,
    clientUrl,
    () => serverUrl,
  );
  const queryAt = url.indexOf("?");
  const pathname = queryAt < 0 ? url : url.slice(0, queryAt);
  const search = queryAt < 0 ? "" : url.slice(queryAt);
  const urlStep = new URLSearchParams(search).get("step");
  const requested =
    urlStep ??
    restoredStep ??
    initial?.step ??
    fromDraft?.step ??
    ("basics" as const);
  /** A session copy is on its way: nothing of a step shows meanwhile. */
  const restoring = !ready && initialDraftId !== null && !initial?.state;
  // The step a URL opens is decided once, when the URL asks for it.
  const [shown, setShown] = useState<{
    requested: string;
    step: BuilderStep;
  } | null>(null);
  const step: BuilderStep =
    shown?.requested === requested
      ? shown.step
      : resolveBuilderStep(requested, state, stepOptions);
  useEffect(() => {
    if (ready && shown?.requested !== requested) setShown({ requested, step });
  }, [ready, shown, requested, step]);
  // The entry the builder stands on says what it shows, in place (one
  // write for both): a URL that asks for another step (ahead of what is
  // filled in) gets the step it resolves to, and an entry without the
  // draft's id gets it (one written before the draft existed, such as
  // the builder's first entry after browser Back), so a reload there
  // restores the draft; so does one without the saved draft's (#1188,
  // `?resume=`). replacePageState keeps the entry's guard marks.
  const urlDraft = new URLSearchParams(search).get("draft");
  const urlResume = new URLSearchParams(search).get("resume");
  // The builder's own path, from what it shows (never from the URL at
  // its first render, which may still be the page it was entered from):
  // while it is being left (Leave at Back, a link) the router shows the
  // next page's URL before it unmounts the builder, and that entry is
  // not the builder's to write.
  const ownPath = builderPath(workspaceId, definition?.id ?? null);
  useEffect(() => {
    if (!ready || finished || shown?.requested !== requested) return;
    if (!builderEntry(new URL(window.location.href), ownPath)) return;
    const changes: Record<string, string> = {};
    if (urlStep !== null && urlStep !== step) changes.step = step;
    if (draftId && urlDraft !== draftId) changes.draft = draftId;
    // A saved draft (#1188): a reload or a link opens it again.
    if (definitionDraftId && urlResume !== definitionDraftId)
      changes.resume = definitionDraftId;
    if (Object.keys(changes).length === 0) return;
    replacePageState(
      pathname + withQuery(search, changes) + window.location.hash,
    );
  }, [
    ready,
    finished,
    urlStep,
    step,
    shown,
    requested,
    pathname,
    search,
    draftId,
    urlDraft,
    definitionDraftId,
    urlResume,
    ownPath,
  ]);
  /** The URL of another step of this page. */
  // Every step's entry names the draft: an entry written before the draft
  // existed (below the Back guard's extra entry, which learned it) does
  // not pass its missing `?draft=` on.
  const stepHref = (target: BuilderStep) =>
    pathname +
    withQuery(search, { step: target, ...(draftId ? { draft: draftId } : {}) });

  // A new definition counts days in the viewer's time zone; a reload or
  // the OAuth round trip restores the builder from the session.
  useEffect(() => {
    setReady(true);
    if (initial?.state) return;
    const stored = initialDraftId
      ? readStoredBuilder(workspaceId, initialDraftId, definitionId)
      : null;
    const zoned = (current: BuilderState): BuilderState => ({
      ...current,
      defaults: { ...current.defaults, timeZone: viewerTimeZone() },
    });
    // A new builder starts in the viewer's time zone: that is no edit. A
    // saved draft keeps the one it was saved with.
    const fresh = !definition && !fromDraft;
    if (fresh) setBaseline(zoned);
    if (stored) {
      setState(stored.state);
      if (stored.baseVersion !== null) setBaseVersion(stored.baseVersion);
    } else if (fresh) setState(zoned);
    // The sign-in outcome was shown by the page: a reload must not show it
    // again. `?draft=` stays, so a reload keeps the test login; the step
    // the copy was on goes into the URL, so Back and Forward know it.
    const here = new URL(window.location.href);
    const restored = here.searchParams.has("step")
      ? null
      : (stored?.step ?? fromDraft?.step ?? null);
    if (restored) setRestoredStep(restored);
    // A `?draft=` with no copy in this tab (stale, bookmarked, someone
    // else's) holds nothing of this builder: it goes, in place.
    const unknownDraft = initialDraftId !== null && !stored;
    if (unknownDraft) setDraftId(null);
    if (here.searchParams.has("oauth") || restored || unknownDraft) {
      here.searchParams.delete("oauth");
      if (unknownDraft) here.searchParams.delete("draft");
      if (restored) here.searchParams.set("step", restored);
      replacePageState(here.pathname + here.search + here.hash);
    }
    // Once, on mount (the props are the page's first render).
  }, []);

  useEffect(() => {
    if (draftId && !finished && ready)
      writeStoredBuilder(workspaceId, draftId, {
        state,
        step,
        definitionId,
        baseVersion,
      });
  }, [
    workspaceId,
    draftId,
    definitionId,
    state,
    step,
    baseVersion,
    finished,
    ready,
  ]);

  // Unsaved work asks before it is lost: one question, whatever leaves.
  // Unsaved work: a state that differs from where the builder started
  // (an edit not undone, or a session copy restored from before a
  // reload), or a secret typed but not sent; not a draft id alone (a test
  // login on the server is not lost by leaving, and a stale link holds
  // nothing).
  const dirty =
    !finished && ready && unsavedWork(state, baseline, secretInputs);
  // With a test login given (secrets stored on the draft), the question
  // says what happens to it; otherwise it is about unsaved changes.
  const leaveMessage =
    state.secretsSet.length > 0 ? t("errors.leave") : common("leaveUnsaved");
  const leaveDialog = useLeaveGuard(dirty, leaveMessage);
  // Browser Back asks only where it leaves the builder: between its steps
  // nothing is lost. Read from the history as it stands, never from how
  // the builder was entered (lib/leave-guard backLeavesPage).
  const backLeaves = useBackLeavesPage((entry) =>
    builderEntry(entry, window.location.pathname),
  );
  const backGuarded = dirty && backLeaves;
  const listHref = `/workspaces/${workspaceId}/custom-apis`;
  const backDialog = useLeaveGuard(backGuarded, leaveMessage, {
    history: true,
    entryKey: backGuarded ? step : null,
    // Leave chosen with nothing of the app below (a new tab, back from
    // the provider's sign-in): to the list, not nowhere.
    onLeaveInPlace: () => router.push(listHref),
  });
  const dialogs: ReactNode = [leaveDialog, backDialog];

  // A typed value whose name the definition no longer declares (a variable
  // unticked as secret, renamed or removed) is dropped, never sent.
  const declared = requiredSecrets(state).join("\n");
  useEffect(() => {
    const names = new Set(declared.split("\n"));
    setSecretInputs((current) => {
      const stale = Object.keys(current).filter((name) => !names.has(name));
      if (stale.length === 0) return current;
      const next = { ...current };
      for (const name of stale) delete next[name];
      return next;
    });
  }, [declared]);

  // A pending read-only challenge holds only for the request it showed.
  // The question is a modal (plan Task 22), so nothing in the page can
  // change the request while it is asked; should the state change anyway
  // (another test environment restored), the question goes without a
  // word and the next test asks anew.
  const challengeHolds =
    challenge !== null && challengeCurrent(challenge, state);
  useEffect(() => {
    if (challenge && !challengeHolds) setChallenge(null);
  }, [challenge, challengeHolds]);
  // So does a remembered confirmation: the first request-shaping edit
  // drops it for good, and undoing that edit asks again.
  const testConfirmationHolds =
    keptTestConfirmation(confirmedTest, state) !== null;
  useEffect(() => {
    if (confirmedTest && !testConfirmationHolds) setConfirmedTest(null);
  }, [confirmedTest, testConfirmationHolds]);

  // Every edit drops the read-only confirmations whose request it changed.
  const update = (change: (current: BuilderState) => BuilderState) => {
    setState((current) =>
      withReadOnlyChecked(change(current), definition?.document),
    );
  };

  const message = (cause: unknown) => builderErrorMessage(cause, locale);
  /** A refused request: its words for `error`, its cause for the page. */
  const fail = (kind: FailureKind, cause: unknown) => {
    setErrorText(message(cause));
    setFailure({ kind, cause });
  };

  /** A refused draft request: an expired draft starts the login again. */
  const refused = (cause: unknown, current: BuilderState): BuilderState => {
    if (cause instanceof CustomApiRequestError) {
      if (cause.code === "custom_api_draft_not_found") {
        setDraftId(null);
        return { ...current, secretsSet: [] };
      }
      if (cause.code === "custom_api_credentials_host_changed") {
        setSecretsLost(true);
        return { ...current, secretsSet: [] };
      }
    }
    return current;
  };

  /** The draft's id into the URL, in place (`?draft=`). */
  const rememberDraft = (id: string) => {
    if (id === draftId) return;
    setDraftId(id);
    replacePageState(
      window.location.pathname +
        withQuery(window.location.search, { draft: id }) +
        window.location.hash,
    );
  };

  /** Runs one request at a time; a second one meanwhile is ignored. */
  async function once(kind: Exclude<Pending, null>, work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setPending(kind);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  }

  /**
   * To another step: the draft is brought up to date first (created on
   * the first entry to Login), then the step gets a history entry.
   */
  function goTo(target: BuilderStep) {
    return once("draft", async () => {
      setError(null);
      try {
        const entered = await moveToStep(
          api,
          {
            workspaceId,
            draftId,
            ...(definition ? { definitionId: definition.id } : {}),
            state,
            target,
            createDraft: !editing,
            secrets: secretInputs,
          },
          secretsLost,
        );
        // The state the step is resolved against is in place before the
        // URL asks for it.
        flushSync(() => {
          if (entered.draftId) rememberDraft(entered.draftId);
          // Typed replacements were stored with the move; a loss in the
          // same update still warns.
          if (entered.clearInputs) setSecretInputs({});
          setSecretsLost(entered.warning);
          setState(entered.state);
        });
        // The URL as it is now (the draft's id may have just joined it).
        if (target !== step)
          pushPageState(
            window.location.pathname +
              withQuery(window.location.search, {
                step: target,
                ...((entered.draftId ?? draftId)
                  ? { draft: (entered.draftId ?? draftId)! }
                  : {}),
              }) +
              window.location.hash,
          );
      } catch (cause) {
        setState(refused(cause, state));
        fail("draft", cause);
      }
    });
  }

  async function saveSecrets(secrets: Record<string, string>) {
    setError(null);
    setPending("secrets");
    try {
      const id = await ensureDraft(api, workspaceId, draftId, definition?.id);
      rememberDraft(id);
      const synced = await syncDraft(api, workspaceId, id, state, secrets);
      setState(synced.state);
      setSecretsLost(false);
      setSecretInputs((current) => {
        const next = { ...current };
        for (const name of Object.keys(secrets)) delete next[name];
        return next;
      });
      return true;
    } catch (cause) {
      setState((current) => refused(cause, current));
      fail("secrets", cause);
      return false;
    } finally {
      setPending(null);
    }
  }

  async function test(
    pages: number,
    from: BuilderState = state,
    confirmedNow?: string,
  ) {
    // A request confirmed before is sent again with its confirmation
    // while it is exactly the same; any change asks again.
    const readOnlyConfirmation =
      confirmedNow ?? rememberedConfirmation(confirmedTest, from);
    setTestError(null);
    setError(null);
    setChallenge(null);
    setState(from);
    if (!testReady(from)) {
      setTestError(t("issues.definitionInvalid"));
      return;
    }
    setPending("test");
    testWatch.current = watchTest(from);
    // The secrets this test stores on the draft, as typed now.
    const sentSecrets = typedSecretsFor(from, secretInputs);
    try {
      const id = await ensureDraft(api, workspaceId, draftId, definition?.id);
      rememberDraft(id);
      const result = await runTest(
        api,
        workspaceId,
        id,
        from,
        pages,
        secretInputs,
        readOnlyConfirmation,
      );
      // Edits made while the test ran stay (#887).
      const remembered = confirmationAfterTest(
        readOnlyConfirmation,
        from,
        testWatch.current ?? { ...watchTest(from), shaped: true },
      );
      setState((current) =>
        stateAfterTest(current, from, result.state, definition?.document),
      );
      if (remembered) setConfirmedTest(remembered);
      const after = afterSecretsSent(result, secretsLost);
      if (after.clearInputs)
        setSecretInputs((current) =>
          secretInputsAfterTest(current, sentSecrets),
        );
      setSecretsLost(after.secretsLost);
      setTestedFields(JSON.stringify(result.state.stream.fields));
      setPagingTest(pages > 1 ? result.state.lastTest : null);
    } catch (cause) {
      const hash = readOnlyChallenge(cause);
      if (hash !== null && hash !== readOnlyConfirmation) {
        // Nothing was sent: show the request and ask.
        setChallenge({ hash, pages, fingerprint: draftTestFingerprint(from) });
        return;
      }
      setState((current) => refused(cause, current));
      setTestError(message(cause));
    } finally {
      testWatch.current = null;
      setPending(null);
    }
  }

  async function signIn() {
    if (!draftId) return;
    setError(null);
    setPending("draft");
    try {
      const started = await startSignIn(api, { workspaceId, draftId, state });
      setState(started.state);
      if (started.kind === "secretsLost") {
        // The current settings moved the login elsewhere: nothing started.
        setSecretsLost(true);
        setError(t("login.hostChanged"));
        setPending(null);
        return;
      }
      writeStoredBuilder(workspaceId, draftId, {
        state: started.state,
        step,
        definitionId,
        baseVersion,
      });
      // Leaving on purpose: no question, and no extra history entry left
      // behind the provider's pages.
      flushSync(() => setFinished(true));
      await releaseHistoryGuard();
      window.location.assign(started.authorizationUrl);
    } catch (cause) {
      setFinished(false);
      setState((current) => refused(cause, current));
      fail("signIn", cause);
      setPending(null);
    }
  }

  // Someone else saved a newer version first (#1207): the input stays;
  // the reader loads theirs or saves this over it, naming their version.
  // The builder edits one definition for its whole mount: its id is the key.
  const conflict = useSaveConflict({
    key: definition?.id ?? "new",
    isConflict: (cause) =>
      cause instanceof CustomApiRequestError &&
      cause.code === "custom_api_definition_stale",
    errorText: message,
    // The definition itself gone; a project or environment it names is
    // an ordinary refusal.
    isGone: goneBy("custom_api_definition_not_found"),
    leave: { label: t("nav.backToList"), onLeave: () => router.push(listHref) },
    overwrite: async (signal) => {
      if (!definition) return kept();
      let ran = false;
      let sent = false;
      await once("save", async () => {
        ran = true;
        setError(null);
        const { definition: current } = await api.getDefinition(
          workspaceId,
          definition.id,
        );
        if (signal.aborted) return;
        setBaseVersion(current.currentVersion);
        await send(current.currentVersion);
        sent = true;
      });
      // Another request ran, or the key moved on: the choice stays.
      return ran && sent ? SAVED : kept();
    },
    load: async (signal) => {
      if (!definition) return;
      const { definition: theirs } = await api.getDefinition(
        workspaceId,
        definition.id,
      );
      if (signal.aborted) return;
      const next = {
        ...stateFromDefinition(theirs.document),
        projectId: theirs.projectId,
      };
      setState(next);
      setBaseline(next);
      setSecretInputs({});
      setBaseVersion(theirs.currentVersion);
      setError(null);
      notify({ kind: "success", title: data("saveConflict.loaded") });
      // The page (its header, the builder's document) on their version.
      refreshRoute();
    },
  });

  /** Saves the definition (and connects a new one); one save at a time. */
  function save() {
    return once("save", async () => {
      setError(null);
      try {
        // While the conflict's choice is open, only its Banner overwrites.
        await conflict.guard(() =>
          send(baseVersion ?? definition?.currentVersion ?? null),
        );
      } catch (cause) {
        fail("save", cause);
      }
    });
  }

  /**
   * Saves the definition naming `base` (an edit: the version it was
   * loaded at, or the one there now for "Save mine anyway"), then leaves
   * for what was saved. Rejects when it fails.
   */
  async function send(base: number | null) {
    const result = await saveAndConnect(api, {
      workspaceId,
      draftId,
      state,
      ...(definition
        ? {
            editing: {
              id: definition.id,
              currentVersion: base ?? definition.currentVersion,
              document: definition.document,
            },
          }
        : {}),
      ...(saved ? { saved } : {}),
      definitionDraftId,
    });
    if (result.kind === "promoteFailed") {
      setSaved(result.saved);
      setError(`${t("review.promoteFailed")} ${message(result.error)}`);
      return;
    }
    // Clean, then away: after a save the page only turns clean and
    // navigates (never releases the leave guard or steps back). The
    // replace takes the guard's own extra entry, so Back from the list
    // (or the connection) shows the builder's entry below it once, clean:
    // a saved definition at its new version, nothing to ask (README
    // "Known limits": a save that replaces the route).
    if (result.kind === "connected")
      router.replace(
        `/workspaces/${workspaceId}/connections/${result.connectionId}`,
      );
    else {
      router.replace(listHref);
      refreshRoute();
    }
  }

  /**
   * "Save draft" (#1188): the input as it is, on the step it is on, saved
   * as a draft on the server (no secret goes with it); from then on the
   * builder is unsaved only where it differs from what was saved, and the
   * URL (`?resume=`) opens the draft again.
   */
  function saveDraft() {
    return once("saveDraft", async () => {
      setError(null);
      const sent = state;
      try {
        const saved = await storeDefinitionDraft(api, {
          workspaceId,
          definitionDraftId,
          state: sent,
          step,
        });
        // The entry gets `?resume=` from the URL effect, as `?draft=`.
        setDefinitionDraftId(saved.id);
        setBaseline(sent);
        notify({ kind: "success", title: t("nav.draftSaved") });
      } catch (cause) {
        fail("saveDraft", cause);
      }
    });
  }

  function discard() {
    return once("discard", async () => {
      flushSync(() => setFinished(true));
      if (draftId) {
        writeStoredBuilder(workspaceId, draftId, null);
        await api.deleteDraft(workspaceId, draftId).catch(() => {});
      }
      await releaseHistoryGuard();
      router.push(listHref);
    });
  }

  const index = BUILDER_STEPS.indexOf(step);
  // Secrets typed for every missing name are saved by Continue.
  const typed = new Set(
    Object.keys(typedSecretsFor(state, secretInputs) ?? {}),
  );
  const missing = requiredSecrets(state).filter(
    (name) => !state.secretsSet.includes(name),
  );
  const typedCoversMissing =
    missing.length > 0 && missing.every((name) => typed.has(name));
  const issues = stepIssues(state, step, stepOptions).filter(
    (key) =>
      !typedCoversMissing ||
      (key !== "issues.secretMissing" && key !== "issues.secretValueMissing"),
  );
  const hints = stepHints(state, step, stepOptions);
  const setSecretInput = (name: string, value: string | undefined) =>
    setSecretInputs((current) => {
      const next = { ...current };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  const fieldsChanged =
    testedFields !== null &&
    testedFields !== JSON.stringify(state.stream.fields);

  return {
    state,
    update,
    step,
    index,
    stepHref,
    goTo,
    restoring,
    stepOptions,
    editing,
    definition,
    draftId,
    pending,
    busy: pending !== null,
    error,
    failure,
    testError,
    /** Someone else saved a newer version first: the choice (#1207). */
    conflict,
    saved,
    secretsLost,
    secretInputs,
    setSecretInput,
    missing,
    issues,
    hints,
    dirty,
    /** A test login is stored on the draft (Discard deletes it). */
    testLogin: draftId !== null && state.secretsSet.length > 0,
    fieldsChanged,
    pagingTest,
    challenge: challenge && challengeHolds ? challenge : null,
    cancelChallenge: () => setChallenge(null),
    saveSecrets,
    test,
    signIn,
    save,
    discard,
    /**
     * A new definition's input can be saved as a draft (#1188); not once
     * a save made it a definition (a promote failed after it).
     */
    canSaveDraft: !editing && saved === null,
    /** The saved draft opened could not be read (it stays as it is). */
    unreadableDraft,
    definitionDraftId,
    saveDraft,
    dialogs,
  };
}

export type BuilderController = ReturnType<typeof useBuilder>;
