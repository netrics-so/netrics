"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  IMAGE_CONTENT_TYPES,
  IMAGE_MAX_BYTES,
  type ResourceIconSource,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { useConfirmation } from "@/components/confirm-dialog";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  applyWhileCurrent,
  liveTargets,
  useTrackEdit,
} from "@/lib/studio-pending";

import {
  NO_ICONS,
  currentIcons,
  storeIconOf,
  subscribeIcons,
} from "../shared/use-studio-images";

// Images in the Studio's pickers (#226, #1022, #1035; the pickers' parts
// live in image-field.tsx): the upload check, "Use app icon", uploads and
// deletes. The editor's images and the icon store are shared
// (shared/use-studio-images.ts).

/**
 * Why a file cannot be uploaded, checked before it is sent (the server
 * checks again, strictly), or null.
 */
export function uploadProblem(
  file: { type: string; size: number },
  locale: Locale,
) {
  const t = webTranslator(locale, "studio.images");
  if (!(IMAGE_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    return t("wrongType");
  }
  if (file.size > IMAGE_MAX_BYTES) {
    return t("tooLarge");
  }
  return null;
}

export function sourceKey(source: ResourceIconSource): string {
  return `${source.connectionId}|${source.resourceId}`;
}

/**
 * "Use app icon" (#226): the icons the open studio offers, and fetching
 * one, which a save waits for (#1022) and which is chosen only while the
 * picker still edits what it was asked for.
 */
export function useAppIcon({
  onChange,
  liveness,
}: {
  onChange: (imageId: string) => void;
  /** Whether a fetch started now may still choose its icon later. */
  liveness: () => () => boolean;
}) {
  const locale = useLocale();
  const icons = useSyncExternalStore(
    subscribeIcons,
    currentIcons,
    () => NO_ICONS,
  );
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Until the icon is chosen, a save waits (#1022).
  const track = useTrackEdit();
  const applyIcon = (chosen: ResourceIconSource) => {
    setBusy(true);
    setProblem(null);
    // Only for the widget or slide it was asked for (#1022).
    void applyWhileCurrent(
      track,
      storeIconOf(chosen, locale),
      liveness(),
      (result) => {
        if ("imageId" in result) onChange(result.imageId);
        else setProblem(result.problem);
      },
    ).finally(() => setBusy(false));
  };
  return { icons, choice, setChoice, busy, problem, setProblem, applyIcon };
}

/**
 * An upload in an image picker (#1022): checked before it is sent, a
 * pending edit until it answers, and chosen only while the picker still
 * edits `target` (the widget or slide it was asked for).
 */
export function useImageUpload({
  target,
  onChange,
  onUpload,
}: {
  target: string;
  onChange: (imageId: string | null) => void;
  onUpload?: (file: File) => Promise<string | null>;
}) {
  const locale = useLocale();
  const [problem, setProblem] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // Until the uploaded image is chosen, a save waits (#1022), while the
  // picker still edits what it was asked for.
  const track = useTrackEdit();
  const [targets] = useState(liveTargets);
  useEffect(() => {
    targets.show(target);
  });
  useEffect(() => () => targets.show(null), [targets]);

  async function onFile(file: File | undefined) {
    if (!file || !onUpload) return;
    const local = uploadProblem(file, locale);
    setProblem(local);
    if (local) return;
    setUploading(true);
    try {
      await applyWhileCurrent(
        track,
        onUpload(file),
        targets.isCurrent(target),
        (uploaded) => {
          if (uploaded) onChange(uploaded);
        },
      );
    } finally {
      setUploading(false);
    }
  }
  /** Forgets the last file's problem (another file is being taken). */
  const clearProblem = () => setProblem(null);
  return { problem, uploading, targets, onFile, clearProblem };
}

/**
 * Deleting a workspace image from the library: asked first; the server
 * refuses one a saved dashboard still uses (409 image_in_use, with their
 * names), which `onDelete` resolves to.
 */
export function useImageDelete(
  /** Resolves to null when deleted, else why not. */
  onDelete: (imageId: string) => Promise<string | null>,
) {
  const t = useT("studio.images");
  const common = useT("common");
  const confirmation = useConfirmation();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async (imageId: string, name: string) => {
    const confirmed = await confirmation.ask({
      title: t("deleteConfirm", { name }),
      confirm: common("delete"),
      cancel: common("cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(imageId);
    setProblem(null);
    void onDelete(imageId)
      .then(setProblem)
      .finally(() => setBusy(null));
  };
  return { confirmation, busy, problem, remove };
}
