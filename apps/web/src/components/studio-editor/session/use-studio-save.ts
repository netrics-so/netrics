"use client";
import { useConfirmation } from "@/components/confirm-dialog";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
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
  pendingFormulaDrafts,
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
import { personalQuestion } from "../inspector/fields/use-rows-consent";
import { formatRatio } from "@/lib/studio-formats";
import { reportInvalidFormat } from "@/components/data/format-editor";
import { useLocale, useT } from "@/lib/i18n/client";

type CatalogModel = PublishedModelCatalog["models"][number];

/** What `useStudioSave` reads from the editor. */
export interface StudioSaveInput {
  workspaceId: string;
  state: StudioState;
  dispatch: (action: StudioAction) => void;
  /** The draft's problems: a save shows them instead. */
  problems: readonly StudioProblem[];
  formulaDrafts: Record<string, string>;
  setFormulaDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  /** The saved version's slides (format attention). */
  setSavedSlides: (slides: Dashboard["slides"]) => void;
  catalog: { models: readonly CatalogModel[] };
  tableCatalog: { tables: readonly BindableTable[] };
  dirty: boolean;
  /** The heading the focus goes to after Discard. */
  heading: RefObject<HTMLHeadingElement | null>;
}

/**
 * The Studio's session (ADR 0015 section 9; #1022, #948): save, save as a
 * copy, load the saved version, discard, the version conflict, the
 * personal-field refusal and the freeze while a save runs, with the
 * pending edits that hold them up.
 */
export function useStudioSave({
  workspaceId,
  state,
  dispatch,
  problems,
  formulaDrafts,
  setFormulaDrafts,
  setSavedSlides,
  catalog,
  tableCatalog,
  dirty,
  heading,
}: StudioSaveInput) {
  const locale = useLocale();
  const dataText = useT("data.dashboard");
  const t = useT("studio.editor");
  const rowsText = useT("data.dashboard.rows");
  const formatsT = useT("studio.formats");
  const common = useT("common");
  const router = useRouter();
  const { draft } = state;
  const pendingFormulaIds = pendingFormulaDrafts(formulaDrafts, draft.slides);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const confirmation = useConfirmation();
  // Checks and questions whose answer changes the draft (#1022): saving,
  // saving a copy, discarding and loading the saved version wait for them.
  const [pending] = useState(pendingEdits);
  // The draft as it is now, for answers that come after a request.
  const latestDraft = useRef(state.draft);
  useEffect(() => {
    latestDraft.current = state.draft;
  });
  // The "still being checked" note, shown while something is pending and
  // gone when nothing is left, beside any other error (#1022).
  const [pendingNote, setPendingNote] = useState(false);
  const pendingCount = useSyncExternalStore(
    pending.subscribe,
    () => pending.count,
    () => 0,
  );
  const showPendingNote = pendingNote && pendingCount > 0;
  useEffect(() => {
    if (pendingNote && pendingCount === 0) setPendingNote(false);
  }, [pendingNote, pendingCount]);
  const editsPending = useCallback(() => {
    if (pending.count === 0) return false;
    setPendingNote(true);
    return true;
  }, [pending]);

  /**
   * A save or a copy refused for a rows widget's personal fields (#948
   * review), for either request (#1022): the widget the server refused is
   * shown and what to confirm asked; confirmed, the fields join its
   * binding as it is now, and the next save goes through. False when the
   * refusal is another one, or names no widget of `sent`, the draft the
   * request was made from.
   */
  const onPersonalRefusal = useCallback(
    async (cause: unknown, sent: typeof state.draft): Promise<boolean> => {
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
      setError(rowsText("personalSaveAgain"));
      return true;
    },
    [tableCatalog.tables, catalog.models, confirmation, locale, rowsText],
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
      // land on the draft the save replaces (#1022).
      if (editsPending()) return;
      // A partial currency code is no format yet (review of #1019).
      if (reportInvalidFormat(document)) return;
      if (
        pendingFormulaDrafts(formulaDrafts, state.draft.slides).some(() => true)
      ) {
        setError(dataText("applyBeforeSave"));
        return;
      }
      if (problems.length > 0) {
        setShowProblems(true);
        setError(t("fixProblems"));
        return;
      }
      setSaving(true);
      setError(null);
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
        setShowProblems(false);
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
        if (cause instanceof ApiError && cause.code === "version_conflict") {
          setConflict(true);
        } else if (!(await onPersonalRefusal(cause, sent))) {
          setError(apiErrorMessage(cause, locale));
        }
      } finally {
        dispatch({ type: "freeze", frozen: false });
        setSaving(false);
      }
    },
    [
      formulaDrafts,
      dataText,
      saving,
      editsPending,
      problems,
      workspaceId,
      state,
      locale,
      t,
      formatsT,
      onPersonalRefusal,
    ],
  );

  async function reloadSaved() {
    if (editsPending()) return;
    setSaving(true);
    try {
      const { dashboard: current } = await loadDashboard(
        workspaceId,
        state.dashboardId,
      );
      dispatch({ type: "reload", dashboard: current });
      setFormulaDrafts({});
      setSavedSlides(current.slides);
      setConflict(false);
      setError(null);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setSaving(false);
    }
  }

  async function saveAsCopy() {
    if (saving || editsPending()) return;
    if (pendingFormulaIds.length) {
      setError(dataText("applyBeforeSave"));
      return;
    }
    setSaving(true);
    setError(null);
    const sent = draft;
    // As for a save: the copy is made of the draft as sent (#1022).
    dispatch({ type: "freeze", frozen: true });
    try {
      const { dashboard: copy } = await createDashboard(
        workspaceId,
        toCopyRequest(sent, copyName(sent.name, locale)),
      );
      router.push(`/workspaces/${workspaceId}/dashboards/${copy.id}/studio`);
    } catch (cause) {
      dispatch({ type: "freeze", frozen: false });
      // The copy is checked like a save: a rows widget's personal fields
      // are asked for here too (#1022).
      if (!(await onPersonalRefusal(cause, sent)))
        setError(apiErrorMessage(cause, locale));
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
      setFormulaDrafts({});
      setError(null);
      setShowProblems(false);
      // This button is disabled now: the focus goes to the
      // heading instead of being lost.
      setTimeout(() => heading.current?.focus(), 0);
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
    error,
    setError,
    conflict,
    showProblems,
    setShowProblems,
    frozen: state.frozen ?? false,
    pending,
    showPendingNote,
    editsPending,
    confirmation,
    save,
    saveAsCopy,
    reloadSaved,
    loadTheirs,
    discard,
  };
}
