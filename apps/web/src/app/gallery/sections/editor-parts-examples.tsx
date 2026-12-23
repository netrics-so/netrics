"use client";

import { FileDrop } from "@netrics/ui/components/file-drop";
import { useEffect, useId, useState } from "react";

import { useLocale, useT } from "@/lib/i18n/client";

import { GalleryState } from "../section";

/** The Choose image flyout's limits (spec "Layers"): PNG, JPEG or WebP, up to 1 MiB. */
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 1024 * 1024;

/*
 * FileDrop's states. Client components: the zone takes files, and the
 * "dragging over" example is put in that state as a browser would, by a
 * dragenter of files sent to its button after it shows (found by the id
 * it is given, a native attribute).
 */

function Example({
  draggingOver = false,
  error,
  disabled,
}: {
  draggingOver?: boolean;
  error?: string;
  disabled?: boolean;
}) {
  const t = useT("gallery.editorParts");
  const locale = useLocale();
  const id = useId();
  const [taken, setTaken] = useState<File | null>(null);
  useEffect(() => {
    const zone = document.getElementById(id);
    if (!draggingOver || !zone) return;
    const enter = new Event("dragenter", { bubbles: true, cancelable: true });
    Object.defineProperty(enter, "dataTransfer", {
      value: { types: ["Files"], files: [], dropEffect: "none" },
    });
    zone.dispatchEvent(enter);
  }, [draggingOver, id]);
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <FileDrop
        id={id}
        label={t("dropLabel")}
        description={t("dropDescription")}
        buttonLabel={t("dropButton")}
        accept={IMAGE_TYPES}
        maxBytes={MAX_BYTES}
        onFiles={(files) => setTaken(files[0] ?? null)}
        labels={{ wrongType: t("wrongType"), tooLarge: t("tooLarge") }}
        {...(error ? { error } : {})}
        {...(disabled ? { disabled } : {})}
        data-testid={draggingOver ? "gallery-file-drop-dragging" : undefined}
      />
      {taken ? (
        <p className="m-0 text-xs text-ink-muted" aria-live="polite">
          {t("taken", {
            name: taken.name,
            size: new Intl.NumberFormat(locale, {
              maximumFractionDigits: 0,
            }).format(taken.size / 1024),
          })}
        </p>
      ) : null}
    </div>
  );
}

/** Idle, dragging over, refused (the refusal as its error) and disabled. */
export function FileDropStates() {
  const t = useT("gallery.editorParts");
  return (
    <div className="grid min-w-0 gap-6 compact:grid-cols-2">
      <GalleryState caption={t("idle")}>
        <Example />
      </GalleryState>
      <GalleryState caption={t("draggingOver")}>
        <Example draggingOver />
      </GalleryState>
      <GalleryState caption={t("refused")}>
        <Example error={t("wrongType")} />
      </GalleryState>
      <GalleryState caption={t("disabled")}>
        <Example disabled />
      </GalleryState>
    </div>
  );
}
