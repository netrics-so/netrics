"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  ImageContentType,
  ResourceIconSource,
  WorkspaceImage,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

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
import { referencedImageIds } from "@/lib/studio-widgets";

// The editor's images (#226, #1022, #1035): the workspace's images with
// uploads and app icons joining them, and the icon store "Use app icon"
// reads in every image picker (inspector/use-image-upload.ts).

export interface ResourceIconsState {
  workspaceId: string | null;
  sources: ResourceIconSource[];
  onImage: ((image: WorkspaceImage) => void) | null;
}

// "Use app icon" (#226) for every image picker of the open studio. A small
// store rather than a context provider, so the editor only registers
// itself (one studio per page) and its layout stays as it is.
export const NO_ICONS: ResourceIconsState = {
  workspaceId: null,
  sources: [],
  onImage: null,
};

let iconsState = NO_ICONS;

const iconListeners = new Set<() => void>();

/** The store's state now (useSyncExternalStore's snapshot). */
export function currentIcons(): ResourceIconsState {
  return iconsState;
}

function setIconsState(next: ResourceIconsState) {
  iconsState = next;
  for (const listener of iconListeners) listener();
}

export function subscribeIcons(listener: () => void) {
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

export async function storeIconOf(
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
