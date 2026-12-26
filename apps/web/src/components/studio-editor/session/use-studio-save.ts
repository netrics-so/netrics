"use client";
import { afterFocusReturn } from "@netrics/ui/lib/final-focus";
import { useConfirmation } from "@/components/confirm-dialog";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { ZodError } from "zod";
import type { Dashboard, PublishedModelCatalog } from "@netrics/contracts";
import type { ScreenFormat } from "@netrics/domain";
import {
  ApiError,
  apiErrorMessage,
  createDashboard,
  loadDashboard,
  saveDashboard,
} from "@/lib/api";
import {
  copyName,
  personalConfirmationApplies,
  toCopyRequest,
  toReplaceRequest,
  type StudioAction,
  type StudioProblem,
  type StudioState,
} from "@/lib/studio-document";
import type { BindableTable } from "@/lib/studio-tables";
import {
  refusedRowsWidget,
  rememberRowsAttribution,
  rowsRefusalConsent,
} from "@/lib/studio-rows";
import { pendingEdits } from "@/lib/studio-pending";
import { useNotify } from "@/lib/notify/notify-provider";
import { personalQuestion } from "../inspector/fields/use-rows-consent";
import { formatRatio } from "@/lib/studio-formats";
import { useLocale, useT } from "@/lib/i18n/client";
import { liveUnfinished, type UnfinishedTexts } from "./unfinished-texts";

type CatalogModel = PublishedModelCatalog["models"][number];

/** The request a refusal or a network failure answered. */
export type FailedAction = "save" | "copy" | "reload";

/** The attribute the Studio's banner carries (its focus, review B-I3). */
export const STUDIO_BANNER = "data-studio-banner";

/** Whether the focus is inside the Studio's banner (its Try again). */
function focusInBanner(): boolean {
  return (
    typeof document !== "undefined" &&
    document.activeElement?.closest(`[${STUDIO_BANNER}]`) != null
  );
}

/**
 * The control that had the focus when a save or a load began, to give it
 * back afterwards: a field or a canvas widget loses it while the regions
 * are inert (Cmd/Ctrl+S from a text field is allowed). Null for the body
 * and for the banner, whose buttons go with it.
 */
function focusBefore(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  return active.closest(`[${STUDIO_BANNER}]`) ? null : active;
}

/** Where the focus goes once a save or a load has rendered its answer. */
type Refocus = { fromBanner: boolean; before: HTMLElement | null };

/**
 * After a save or a load, once its answer is drawn (the regions no longer
 * inert, the banner gone): the focus back where it was when that control
 * is still in the page and can take it, else on the heading. Only when
 * the focus was lost (the body) or was in the banner, which is gone or
 * keeps nothing to press; a place the person chose meanwhile stands.
 */
function refocus(
  { fromBanner, before }: Refocus,
  heading: RefObject<HTMLHeadingElement | null>,
) {
  const active = document.activeElement;
  if (!fromBanner && active !== document.body && !focusInBanner()) return;
  if (before?.isConnected && !before.closest("[inert]")) {
    before.focus({ preventScroll: true });
    if (document.activeElement === before) return;
  }
  heading.current?.focus();
}

/** What `useStudioSave` reads from the editor. */
export interface StudioSaveInput {
  workspaceId: string;
  state: StudioState;
  dispatch: (action: StudioAction) => void;
  /** The draft's problems: a save shows them instead. */
  problems: readonly StudioProblem[];
  /** The unfinished texts (formula drafts among them): a save waits. */
  unfinished: UnfinishedTexts;
  /** The saved version's slides (format attention). */
  setSavedSlides: (slides: Dashboard["slides"]) => void;
  catalog: { models: readonly CatalogModel[] };
  tableCatalog: { tables: readonly BindableTable[] };
  dirty: boolean;
  /** The heading the focus goes to after Discard. */
  heading: RefObject<HTMLHeadingElement | null>;
}

/**
 * Why the last Save was refused (banner priority 2): the draft's problems
 * and unfinished texts (listed live, so the banner goes as the last is
 * fixed), or the server's message in the reader's language.
 */
export type SaveRefusal =
  { kind: "problems" } | { kind: "server"; message: string };

/**
 * The Studio's session (ADR 0015 section 9; #1022, #948; web UI redesign,
 * stage 5, Task 8): save, save as a copy, load the saved version, discard,
 * the version conflict, the personal-field refusal and the freeze while a
 * save runs, with the pending edits that hold them up. What the banner
 * says comes from here (`conflict`, `refused`, `unreachable`, and
 * `attempt`, which moves the focus to it); results are notices.
 */
export function useStudioSave({
  workspaceId,
  state,
  dispatch,
  problems,
  unfinished,
  setSavedSlides,
  catalog,
  tableCatalog,
  dirty,
  heading,
}: StudioSaveInput) {
  const locale = useLocale();
  const t = useT("studio.editor");
  const session = useT("studio.session");
  const formatsT = useT("studio.formats");
  const common = useT("common");
  const router = useRouter();
  const notify = useNotify();
  const { draft } = state;
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [refused, setRefused] = useState<SaveRefusal | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  /**
   * Which request the refusal or the network failure answered: one of the
   * conflict banner's own actions ("copy", "reload") is said inside that
   * banner, which keeps the slot (review A-I1).
   */
  const [failedAction, setFailedAction] = useState<FailedAction>("save");
  // Each answer that shows a banner of priority 1 to 3: it takes the focus
  // (not an answer to the conflict banner's own buttons: the focus stays
  // on the pressed button there).
  const [attempt, setAttempt] = useState(0);
  const confirmation = useConfirmation();
  // Checks and questions whose answer changes the draft (#1022): saving,
  // saving a copy, discarding and loading the saved version wait for them.
  const [pending] = useState(pendingEdits);
  // The draft as it is now, for answers that come after a request.
  const latestDraft = useRef(state.draft);
  useEffect(() => {
    latestDraft.current = state.draft;
  });
  const pendingCount = useSyncExternalStore(
    pending.subscribe,
    () => pending.count,
    () => 0,
  );
  const editsPending = useCallback(() => pending.count > 0, [pending]);
  // The focus after a save or a load, once its answer is drawn.
  const afterAnswer = useRef<Refocus | null>(null);
  const [answers, setAnswers] = useState(0);
  const refocusAfter = useCallback((request: Refocus) => {
    afterAnswer.current = request;
    setAnswers((count) => count + 1);
  }, []);
  useEffect(() => {
    const request = afterAnswer.current;
    if (saving || !request) return;
    afterAnswer.current = null;
    // After a question (Load theirs over unsaved changes) has closed and
    // given the focus back to its opener, which the banner took along.
    afterFocusReturn(() => refocus(request, heading));
  }, [answers, saving, heading]);

  /**
   * A failed request: the conflict, the network, or the server's word. It
   * replaces what the banner said before (cleared only now, when the answer
   * is here, so the banner and its pressed button stay meanwhile).
   */
  const failed = useCallback(
    (cause: unknown, action: FailedAction) => {
      const isConflict =
        cause instanceof ApiError && cause.code === "version_conflict";
      setFailedAction(action);
      if (isConflict) {
        setConflict(true);
        setRefused(null);
        setUnreachable(false);
      } else if (cause instanceof ApiError || cause instanceof ZodError) {
        setRefused({ kind: "server", message: apiErrorMessage(cause, locale) });
        setUnreachable(false);
      } else {
        setRefused(null);
        setUnreachable(true);
      }
      if (action === "save" || isConflict) setAttempt((count) => count + 1);
    },
    [locale],
  );

  /** A request answered well: nothing left to say in the banner. */
  const cleared = useCallback(() => {
    setConflict(false);
    setRefused(null);
    setUnreachable(false);
    setFailedAction("save");
  }, []);

  /**
   * A save or a copy refused for a rows widget's personal fields (#948
   * review), for either request (#1022): the widget the server refused is
   * shown and what to confirm asked; confirmed, the fields join its
   * binding as it is now, a notice says to try again (#1035 item 4), and
   * the next save goes through. False when the refusal is another one, or
   * names no widget of `sent`, the draft the request was made from.
   */
  const onPersonalRefusal = useCallback(
    async (
      cause: unknown,
      sent: typeof state.draft,
      request: "save" | "copy",
    ): Promise<boolean> => {
      if (
        !(cause instanceof ApiError) ||
        cause.code !== "rows_personal_field_unconfirmed"
      )
        return false;
      const refused = refusedRowsWidget(sent.slides, cause.details);
      if (!refused) return false;
      const { widget, server, slideId } = refused;
      // Its slide first, then the widget, then the question.
      if (slideId) dispatch({ type: "selectSlide", slideId });
      dispatch({ type: "selectWidget", widgetId: widget.id });
      // A pinned version is told by the refusal, not by the latest
      // output's classification (#1022).
      const consent = rowsRefusalConsent(
        widget,
        tableCatalog.tables,
        catalog.models,
        server,
      );
      // What the server refused: field ids are not qualified by their
      // table, so the answer counts only while the widget still shows
      // this source and these columns (#1022).
      const refusal = {
        source: widget.binding.source,
        columns: widget.binding.columns.map((column) => column.id),
      };
      if (
        !consent.confirm ||
        !(await confirmation.ask(personalQuestion(consent.confirm, locale))) ||
        !personalConfirmationApplies(latestDraft.current, widget.id, refusal)
      )
        return false;
      rememberRowsAttribution(
        widget.id,
        widget.binding.columns,
        consent.fields,
        server,
      );
      // Only what this question confirmed.
      const before = new Set(widget.binding.personalFields ?? []);
      dispatch({
        type: "confirmPersonalFields",
        widgetId: widget.id,
        fields: consent.personalFields.filter((id) => !before.has(id)),
        refused: refusal,
      });
      // Handled: what the banner said about an earlier attempt (netrics
      // out of reach, the server's word) is no longer true (Task 8
      // re-review N1). A conflict stays: only Load theirs or a save
      // settles it.
      setRefused(null);
      setUnreachable(false);
      notify({
        kind: "success",
        title: session(request === "save" ? "confirmedSave" : "confirmedCopy"),
      });
      return true;
    },
    [
      tableCatalog.tables,
      catalog.models,
      confirmation,
      locale,
      dispatch,
      notify,
      session,
    ],
  );

  /**
   * Saves the draft; with `rebaseTo`, also makes that format the primary
   * (ADR 0017 section 4), which the server refuses with 409
   * format_has_overflow or format_has_hidden_widgets.
   */
  const save = useCallback(
    async (rebaseTo?: ScreenFormat) => {
      if (saving) return;
      // As Save's own reasons say (its key too): nothing to save, or no
      // network to save it over (review A-M3). Make primary saves a
      // clean draft.
      if (!dirty && !rebaseTo) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      // A check of a rows widget's columns still running: its answer would
      // land on the draft the save replaces (#1022). Save says so itself
      // (disabled with its reason, the chip "Checking…").
      if (editsPending()) return;
      if (
        problems.length > 0 ||
        liveUnfinished(unfinished.items, state.draft.slides).length > 0
      ) {
        setRefused({ kind: "problems" });
        setFailedAction("save");
        setAttempt((count) => count + 1);
        return;
      }
      setSaving(true);
      // The banner's Try again keeps its banner until the answer (review
      // B-I3); on success the focus goes to the heading, not the body.
      const fromBanner = focusInBanner();
      const before = focusBefore();
      const sent = state.draft;
      // The draft waits for the answer: the server's copy (its ids, the
      // field types it recorded, a re-based primary) replaces it, and no
      // edit made meanwhile is lost to it (#1022).
      dispatch({ type: "freeze", frozen: true });
      try {
        const { dashboard: saved } = await saveDashboard(
          workspaceId,
          state.dashboardId,
          toReplaceRequest(state, rebaseTo ? { primaryFormat: rebaseTo } : {}),
        );
        dispatch({ type: "saved", dashboard: saved });
        setSavedSlides(saved.slides);
        cleared();
        refocusAfter({ fromBanner, before });
        notify({ kind: "success", title: session("saved") });
        if (rebaseTo && saved.primaryFormat === rebaseTo) {
          dispatch({
            type: "announce",
            text: formatsT("primaryChanged", { ratio: formatRatio(rebaseTo) }),
          });
        }
      } catch (cause) {
        // Refused: the draft is the user's again, and the answer to a
        // question may change it.
        dispatch({ type: "freeze", frozen: false });
        if (!(await onPersonalRefusal(cause, sent, "save")))
          failed(cause, "save");
      } finally {
        dispatch({ type: "freeze", frozen: false });
        setSaving(false);
      }
    },
    [
      saving,
      dirty,
      editsPending,
      problems,
      unfinished,
      workspaceId,
      state,
      dispatch,
      setSavedSlides,
      notify,
      session,
      formatsT,
      onPersonalRefusal,
      failed,
      cleared,
      refocusAfter,
    ],
  );

  /** Clears the unfinished texts (Discard, the saved version loaded). */
  const clearUnfinished = () => {
    for (const item of unfinished.items) unfinished.clear(item.key);
  };

  async function reloadSaved() {
    if (editsPending()) return;
    setSaving(true);
    try {
      const { dashboard: current } = await loadDashboard(
        workspaceId,
        state.dashboardId,
      );
      dispatch({ type: "reload", dashboard: current });
      clearUnfinished();
      setSavedSlides(current.slides);
      cleared();
      // The banner and its Load theirs go: the focus to the heading.
      refocusAfter({ fromBanner: false, before: null });
      notify({ kind: "success", title: session("reloaded") });
    } catch (cause) {
      failed(cause, conflict ? "reload" : "save");
    } finally {
      setSaving(false);
    }
  }

  async function saveAsCopy() {
    if (saving || editsPending()) return;
    if (liveUnfinished(unfinished.items, draft.slides).length > 0) {
      setRefused({ kind: "problems" });
      setUnreachable(false);
      setFailedAction("copy");
      return;
    }
    setSaving(true);
    const sent = draft;
    // As for a save: the copy is made of the draft as sent (#1022).
    dispatch({ type: "freeze", frozen: true });
    try {
      const { dashboard: copy } = await createDashboard(
        workspaceId,
        toCopyRequest(sent, copyName(sent.name, locale)),
      );
      router.push(`/workspaces/${workspaceId}/dashboards/${copy.id}/studio`);
      notify({ kind: "success", title: session("savedCopy") });
    } catch (cause) {
      dispatch({ type: "freeze", frozen: false });
      // The copy is checked like a save: a rows widget's personal fields
      // are asked for here too (#1022).
      if (!(await onPersonalRefusal(cause, sent, "copy")))
        failed(cause, "copy");
      setSaving(false);
    }
  }

  async function discard() {
    if (editsPending()) return;
    const confirmed = await confirmation.ask({
      title: t("discardConfirm"),
      confirm: t("discard"),
      cancel: common("cancel"),
      destructive: true,
    });
    if (confirmed) {
      dispatch({ type: "discard" });
      clearUnfinished();
      setRefused(null);
      setUnreachable(false);
      notify({ kind: "success", title: session("discarded") });
      // Discard is disabled now: once the question (and the menu it came
      // from) has given the focus back, it goes on to the heading.
      afterFocusReturn(() => heading.current?.focus());
    }
  }

  async function loadTheirs() {
    const confirmed =
      !dirty ||
      (await confirmation.ask({
        title: t("loadTheirsConfirm"),
        text: t("loadTheirsConfirmText"),
        confirm: t("loadTheirs"),
        cancel: common("cancel"),
        destructive: true,
      }));
    if (confirmed) void reloadSaved();
  }

  return {
    saving,
    conflict,
    refused,
    unreachable,
    failedAction,
    attempt,
    frozen: state.frozen ?? false,
    pending,
    /** A check or upload whose answer changes the draft is running. */
    waiting: pendingCount > 0,
    editsPending,
    confirmation,
    save,
    saveAsCopy,
    reloadSaved,
    loadTheirs,
    discard,
  };
}

export type StudioSession = ReturnType<typeof useStudioSave>;
