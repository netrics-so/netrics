"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  IMAGE_CONTENT_TYPES,
  IMAGE_MAX_BYTES,
  type ImageContentType,
  type ResourceIconSource,
  type WorkspaceImage,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  apiErrorMessage,
  deleteImage,
  fetchResourceIcon,
  listResourceIcons,
  uploadImage,
} from "@/lib/api";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioAction, StudioState } from "@/lib/studio-document";
import {
  applyWhileCurrent,
  liveTargets,
  useTrackEdit,
} from "@/lib/studio-pending";
import { referencedImageIds } from "@/lib/studio-widgets";

// Images in the Studio (#226, #1022, #1035), moved from the old image
// picker and studio-editor.tsx (web UI redesign, stage 5, Task 3; the
// picker itself went in Task 17, its parts live in image-field.tsx): the
// upload check, "Use app icon", uploads and deletes, and the editor's
// images.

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

interface ResourceIconsState {
  workspaceId: string | null;
  sources: ResourceIconSource[];
  onImage: ((image: WorkspaceImage) => void) | null;
}

// "Use app icon" (#226) for every image picker of the open studio. A small
// store rather than a context provider, so the editor only registers
// itself (one studio per page) and its layout stays as it is.
const NO_ICONS: ResourceIconsState = {
  workspaceId: null,
  sources: [],
  onImage: null,
};

let iconsState = NO_ICONS;

const iconListeners = new Set<() => void>();

function setIconsState(next: ResourceIconsState) {
  iconsState = next;
  for (const listener of iconListeners) listener();
}

function subscribeIcons(listener: () => void) {
  iconListeners.add(listener);
  return () => {
    iconListeners.delete(listener);
  };
}

/**
 * Registers the studio for "Use app icon": lists the resources whose icon
 * the server can fetch (App Store apps) once, and hands every icon used in
 * a picker, stored as a workspace image by the server, to `onImage`.
 */
export function useResourceIcons(
  workspaceId: string,
  onImage: (image: WorkspaceImage) => void,
): void {
  useEffect(() => {
    let active = true;
    setIconsState({ workspaceId, sources: [], onImage });
    listResourceIcons(workspaceId)
      .then(({ resources }) => {
        if (active) setIconsState({ ...iconsState, sources: resources });
      })
      .catch(() => {
        // No icons to offer; uploads still work.
      });
    return () => {
      active = false;
      setIconsState(NO_ICONS);
    };
  }, [workspaceId, onImage]);
}

async function storeIconOf(
  source: ResourceIconSource,
  locale: Locale,
): Promise<{ imageId: string } | { problem: string }> {
  const { workspaceId, onImage } = iconsState;
  if (!workspaceId) {
    return { problem: webTranslator(locale, "studio.images")("notOpen") };
  }
  try {
    const { image } = await fetchResourceIcon(
      workspaceId,
      source.connectionId,
      source.resourceId,
    );
    onImage?.(image);
    return { imageId: image.id };
  } catch (cause) {
    return { problem: apiErrorMessage(cause, locale) };
  }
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
    () => iconsState,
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
  return { problem, uploading, targets, onFile };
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

/** What `useStudioImages` reads from the editor. */
export interface StudioImagesInput {
  workspaceId: string;
  initialImages: WorkspaceImage[];
  draft: StudioState["draft"];
  dispatch: (action: StudioAction) => void;
  /** Where a failed upload is told. */
  setError: (message: string | null) => void;
}

/**
 * The editor's images (#226, #1022): the workspace's images with uploads
 * and app icons joining them, the ones the draft uses (they cannot be
 * deleted), and deleting one, each announced.
 */
export function useStudioImages({
  workspaceId,
  initialImages,
  draft,
  dispatch,
  setError,
}: StudioImagesInput) {
  const locale = useLocale();
  const t = useT("studio.editor");
  const [images, setImages] = useState(initialImages);
  const onUploadImage = useCallback(
    /**
     * `onProblem`: where a failure is told instead of the Studio's error
     * (Choose image shows it in its drop field, over the page).
     */
    async (
      file: File,
      onProblem?: (message: string) => void,
    ): Promise<string | null> => {
      try {
        const { image } = await uploadImage(workspaceId, {
          name: file.name,
          type: file.type as ImageContentType,
          body: file,
        });
        setImages((current) => [image, ...current]);
        dispatch({
          type: "announce",
          text: t("imageUploaded", { name: image.name }),
        });
        return image.id;
      } catch (cause) {
        const message = apiErrorMessage(cause, locale);
        if (onProblem) onProblem(message);
        else setError(message);
        return null;
      }
    },
    [workspaceId, locale, t],
  );

  // "Use app icon" in the pickers (#226): an icon the server stored joins
  // the editor's images like an upload.
  const onIconImage = useCallback(
    (image: WorkspaceImage) => {
      setImages((current) => [
        image,
        ...current.filter((entry) => entry.id !== image.id),
      ]);
      dispatch({
        type: "announce",
        text: t("iconAdded", { name: image.name }),
      });
    },
    [t],
  );
  useResourceIcons(workspaceId, onIconImage);

  const imagesInUse = useMemo(
    () => new Set(referencedImageIds(draft)),
    [draft],
  );
  const onDeleteImage = useCallback(
    async (imageId: string): Promise<string | null> => {
      try {
        await deleteImage(workspaceId, imageId);
        setImages((current) => current.filter((image) => image.id !== imageId));
        dispatch({ type: "announce", text: t("imageDeleted") });
        return null;
      } catch (cause) {
        return apiErrorMessage(cause, locale);
      }
    },
    [workspaceId, locale, t],
  );
  return { images, onUploadImage, onIconImage, imagesInUse, onDeleteImage };
}
