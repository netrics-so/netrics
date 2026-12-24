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
import { reportInvalidFormat } from "@/components/data/format-editor";
import { useLocale, useT } from "@/lib/i18n/client";
import { liveUnfinished, type UnfinishedTexts } from "./unfinished-texts";

type CatalogModel = PublishedModelCatalog["models"][number];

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
  // Each answer that shows a banner of priority 1 to 3: it takes the focus.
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

  /** A failed request: the conflict, the network, or the server's word. */
  const failed = useCallback(
    (cause: unknown) => {
      if (cause instanceof ApiError && cause.code === "version_conflict")
        setConflict(true);
      else if (cause instanceof ApiError || cause instanceof ZodError)
        setRefused({ kind: "server", message: apiErrorMessage(cause, locale) });
      else setUnreachable(true);
      setAttempt((count) => count + 1);
    },
    [locale],
  );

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
      // A check of a rows widget's columns still running: its answer would
      // land on the draft the save replaces (#1022). Save says so itself
      // (disabled with its reason, the chip "Checking…").
      if (editsPending()) return;
      // A partial currency code is no format yet (review of #1019); the
      // format box reports it (kept beside the registry until Task 16).
      if (reportInvalidFormat(document)) return;
      if (
        problems.length > 0 ||
        liveUnfinished(unfinished.items, state.draft.slides).length > 0
      ) {
        setRefused({ kind: "problems" });
        setAttempt((count) => count + 1);
        return;
      }
      setSaving(true);
      setRefused(null);
      setUnreachable(false);
      setConflict(false);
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
        if (!(await onPersonalRefusal(cause, sent, "save"))) failed(cause);
      } finally {
        dispatch({ type: "freeze", frozen: false });
        setSaving(false);
      }
    },
    [
      saving,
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
      setConflict(false);
      setRefused(null);
      setUnreachable(false);
      notify({ kind: "success", title: session("reloaded") });
    } catch (cause) {
      failed(cause);
    } finally {
      setSaving(false);
    }
  }

  async function saveAsCopy() {
    if (saving || editsPending()) return;
    if (liveUnfinished(unfinished.items, draft.slides).length > 0) {
      setRefused({ kind: "problems" });
      setAttempt((count) => count + 1);
      return;
    }
    setSaving(true);
    setRefused(null);
    setUnreachable(false);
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
      if (!(await onPersonalRefusal(cause, sent, "copy"))) failed(cause);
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
