"use client";
import { useEffect, useState } from "react";
import type {
  CompareMeasurePreview,
  CompareMeasureRequest,
  PublishedModelCatalog,
  WorkspaceMetric,
} from "@netrics/contracts";
import type { CompareMeasureRefusal } from "@netrics/domain";
import { useCompareMeasureData } from "@/components/studio/use-widget-data";
import { ApiError, apiErrorMessage } from "@/lib/api";
import {
  boundErrorKey,
  boundMeasureOf,
  compareMeasureRequestOf,
  compareMeasureSource,
  compareRefusalOf,
  createCompareMeasure,
  defaultMeasureName,
  previewCompareMeasure,
  readSavedMeasure,
  savedMeasureOf,
  unpinnedSides,
  forgetSavedMeasure,
  writeSavedMeasure,
  type CompareWidget,
  type SavedCompareMeasure,
} from "@/lib/compare-measure";
import { dataErrorCodeKey } from "@/lib/data-errors";
import { useLocale, useT } from "@/lib/i18n/client";
import { useCurrencies } from "./use-metric-choices";
import type {
  CompareMeasureBoundViewProps,
  CompareMeasureSaveViewProps,
} from "../../compare-measure-fields";

/** Where saving a compare widget as a measure stands. */
export type SaveFlow =
  | { step: "idle" }
  | { step: "checking"; currency: string | null }
  | {
      step: "preview";
      currency: string | null;
      /** The request previewed: creating sends exactly this. */
      request: CompareMeasureRequest;
      preview: CompareMeasurePreview;
      creating?: boolean;
    }
  | { step: "refused"; code: CompareMeasureRefusal; currency: string | null }
  | { step: "failed"; message: string }
  | {
      step: "draft";
      saved: SavedCompareMeasure;
      /** The author asked whether it is published, and it was not. */
      stillDraft?: boolean;
    };

/**
 * Whether a refusal offers the currency picker: an unpinned amount, or a
 * pinned retry that was refused (another currency may fit).
 */
export function offersPin(flow: Extract<SaveFlow, { step: "refused" }>) {
  return flow.code === "compare_currency_unpinned" || flow.currency !== null;
}

/** The props of `CompareMeasureSave`: an unbound compare widget. */
export interface CompareMeasureSaveInput {
  widget: CompareWidget;
  numerator: WorkspaceMetric | undefined;
  denominator: WorkspaceMetric | undefined;
  workspaceId: string;
  canPublish: boolean;
  models: PublishedModelCatalog["models"];
  onRefreshModels: () => void;
  onBind: (saved: SavedCompareMeasure) => void;
}

/**
 * The flow of an unbound compare widget's "Save as measure" (#508): check,
 * preview, create, open the model, check again, start over and bind, with
 * the refusals and the currency to pin.
 */
export function useCompareMeasureSave({
  widget,
  numerator,
  denominator,
  workspaceId,
  canPublish,
  models,
  onRefreshModels,
  onBind,
}: CompareMeasureSaveInput): CompareMeasureSaveViewProps {
  const locale = useLocale();
  const [name, setName] = useState(() =>
    defaultMeasureName(widget, numerator, denominator),
  );
  const [flow, setFlow] = useState<SaveFlow>({ step: "idle" });
  // A draft compiled earlier in this tab, for this widget's sides.
  const source = compareMeasureSource(widget);
  useEffect(() => {
    const saved = readSavedMeasure(workspaceId, widget);
    setFlow(saved ? { step: "draft", saved } : { step: "idle" });
    // The widget's sides decide; the widget object changes on every edit.
  }, [workspaceId, source]);
  const [pin, setPin] = useState("");
  const unpinned = unpinnedSides(widget, numerator, denominator)[0];
  const [currencyRevision, setCurrencyRevision] = useState(0);
  const currencies = useCurrencies(
    workspaceId,
    flow.step === "refused" && offersPin(flow) ? unpinned?.metric : undefined,
    widget.period,
    unpinned?.resourceId ?? null,
    currencyRevision,
  );
  const options = currencies.totals?.map((total) => total.currency) ?? null;
  useEffect(() => {
    if (options && options.length > 0 && !options.includes(pin))
      setPin(options[0]!);
  }, [options?.join(","), pin]);

  const draftModelId = flow.step === "draft" ? flow.saved.modelId : null;
  const publishedModel = draftModelId
    ? models.find((model) => model.modelId === draftModelId)
    : undefined;
  // Back from publishing in the other tab: look again.
  useEffect(() => {
    if (!draftModelId || publishedModel) return;
    const refresh = () => onRefreshModels();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [draftModelId, publishedModel, onRefreshModels]);

  const fail = (cause: unknown, currency: string | null) => {
    const refusal =
      cause instanceof ApiError ? compareRefusalOf(cause.code) : null;
    setFlow(
      refusal
        ? { step: "refused", code: refusal, currency }
        : { step: "failed", message: apiErrorMessage(cause, locale) },
    );
  };
  const preview = (currency: string | null) => {
    const request = compareMeasureRequestOf(widget, name, currency);
    setFlow({ step: "checking", currency });
    previewCompareMeasure(workspaceId, request)
      .then((result) =>
        setFlow({ step: "preview", currency, request, preview: result }),
      )
      .catch((cause: unknown) => fail(cause, currency));
  };
  const create = () => {
    if (flow.step !== "preview") return;
    const { currency, request } = flow;
    setFlow({ ...flow, creating: true });
    createCompareMeasure(workspaceId, request)
      .then((result) => {
        const saved = savedMeasureOf(result, widget, request.name);
        writeSavedMeasure(workspaceId, saved);
        setFlow({ step: "draft", saved });
      })
      .catch((cause: unknown) => fail(cause, currency));
  };

  return {
    flow,
    name,
    canPublish,
    workspaceId,
    published: publishedModel ? { modelName: publishedModel.modelName } : null,
    currencies: options,
    currencyError: currencies.error,
    onReloadCurrencies: () => setCurrencyRevision((value) => value + 1),
    pin,
    onName: setName,
    onPreview: preview,
    onPin: setPin,
    onCreate: create,
    onBack: () => setFlow({ step: "idle" }),
    onStartOver: () => {
      forgetSavedMeasure(workspaceId, source);
      setFlow({ step: "idle" });
    },
    onCheckAgain: () => {
      if (flow.step === "draft") setFlow({ ...flow, stillDraft: true });
      onRefreshModels();
    },
    onBind: () => {
      if (flow.step === "draft") onBind(flow.saved);
    },
  };
}

/** The props of `CompareMeasureBound`: a bound compare widget. */
export interface CompareMeasureBoundInput {
  widget: CompareWidget & {
    measure: NonNullable<CompareWidget["measure"]>;
  };
  workspaceId: string;
  models: PublishedModelCatalog["models"];
  numerator: WorkspaceMetric | undefined;
  denominator: WorkspaceMetric | undefined;
  onUnbind: () => void;
}

/**
 * A bound compare widget (#508): which measure of which model, and the
 * reading's typed error, worded; the way back to the inline definition.
 */
export function useCompareMeasureBound({
  widget,
  workspaceId,
  models,
  numerator,
  denominator,
  onUnbind,
}: CompareMeasureBoundInput): CompareMeasureBoundViewProps {
  const t = useT("studio.compareMeasure");
  const tData = useT("data");
  const reading = useCompareMeasureData(workspaceId, widget);
  const code = reading.data?.error ?? null;
  const key = code ? boundErrorKey(code) : null;
  const error = code
    ? key
      ? t(`errors.${key}`)
      : tData(`errors.${dataErrorCodeKey(code)}`)
    : reading.error;
  return {
    workspaceId,
    modelId: widget.measure.modelId,
    bound: boundMeasureOf(widget.measure, models),
    error,
    kept: {
      numerator: numerator?.name ?? widget.metricKey,
      denominator: denominator?.name ?? widget.denominator.metricKey,
    },
    onUnbind,
  };
}
