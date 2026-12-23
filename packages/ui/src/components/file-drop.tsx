"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { buttonClassName } from "./button";
import { FIELD_ERROR, FieldErrorText } from "./field-message";
import { Icon } from "./icon";

export type FileDropProps = NativeAttributes & {
  /** The zone's name and its first line ("Drop an image here or choose a file"). */
  label: string;
  /** The line under it: what it takes ("PNG, JPEG or WebP, up to 1 MiB"). */
  description?: ReactNode;
  /** The words on the zone's button look ("Choose file"). */
  buttonLabel: string;
  /**
   * What it takes, as the file chooser's `accept` reads it: MIME types
   * (`image/png`), a family (`image/*`) or extensions (`.svg`).
   */
  accept: readonly string[];
  /** The largest file it takes, in bytes (1 MiB: 1,048,576). */
  maxBytes: number;
  /**
   * The file taken, as a list of one: the chooser offers one file, and
   * of a drop of several only the first counts (as the image picker
   * before it did).
   */
  onFiles(files: File[]): void;
  /** What went wrong after (an upload that failed); wins over a refusal. */
  error?: string;
  disabled?: boolean;
  /** The refusal shown as `error` when the caller passes none. */
  labels: { wrongType: string; tooLarge: string };
};

type Refusal = keyof FileDropProps["labels"];

/** Whether `file` is one of `accept`'s types, as a file chooser decides. */
function accepts(accept: readonly string[], file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.some((entry) => {
    const wanted = entry.trim().toLowerCase();
    if (wanted.startsWith(".")) return name.endsWith(wanted);
    if (wanted.endsWith("/*")) return type.startsWith(wanted.slice(0, -1));
    return type === wanted;
  });
}

/** Why `files` are refused, the first reason found; null: all taken. */
function refusal(
  files: readonly File[],
  accept: readonly string[],
  maxBytes: number,
): Refusal | null {
  if (files.some((file) => !accepts(accept, file))) return "wrongType";
  if (files.some((file) => file.size > maxBytes)) return "tooLarge";
  return null;
}

/** Whether a drag carries files (not text or a link). */
function carriesFiles(event: { dataTransfer: DataTransfer | null }): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/**
 * A drop zone for files that is also a button opening the file chooser,
 * so it works by keyboard and with a screen reader as well as by
 * dragging: a click anywhere on the zone chooses a file, and so does its
 * one native button (Enter and Space), named by `label` and its own
 * words (`buttonLabel`) and described by `description` and the error. A file of
 * another type or above `maxBytes` is refused: `onFiles` is not called
 * and the zone shows `labels.wrongType` or `labels.tooLarge` as its
 * error until a file is taken. It takes one file: the chooser offers
 * one, and of several dropped the first counts. While it is on the page, a file dropped beside it is caught
 * too (the browser would open it in place of the page and lose the
 * work); other drags keep the browser's way.
 */
export function FileDrop({
  label,
  description,
  buttonLabel,
  accept,
  maxBytes,
  onFiles,
  error,
  disabled = false,
  labels,
  ...native
}: FileDropProps) {
  const id = useId();
  const labelId = `${id}label`;
  const descriptionId = `${id}description`;
  const errorId = `${id}error`;
  const buttonId = `${id}button`;
  const input = useRef<HTMLInputElement>(null);
  // Enter and leave come for the zone's own text and icon too: the count
  // says whether the pointer is still somewhere over it.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const shown = error ?? (refused ? labels[refused] : undefined);

  useEffect(() => {
    // Files dropped where nothing takes them: the browser would open the
    // file in place of the page (and the work on it).
    const guard = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || !carriesFiles(event)) return;
      const target = event.target as Element | null;
      if (target?.closest?.('input[type="file"]')) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);

  // One file, on both paths: the first of a drop of several.
  const take = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const reason = refusal([file], accept, maxBytes);
    setRefused(reason);
    if (!reason) onFiles([file]);
  };

  const over = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
  };
  const enter = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesFiles(event)) return;
    over(event);
    depth.current += 1;
    if (!disabled) setDragging(true);
  };
  const leave = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesFiles(event)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (!disabled) take(Array.from(event.dataTransfer.files));
  };
  const chosen = (event: ChangeEvent<HTMLInputElement>) => {
    take(Array.from(event.target.files ?? []));
    // Emptied, so choosing the same file again is a change again.
    event.target.value = "";
  };

  // The caller's own description first, as Button keeps it.
  const describedBy = [
    native["aria-describedby"],
    description ? descriptionId : null,
    shown ? errorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div data-slot="file-drop" className="flex min-w-0 flex-col gap-2">
      {/* The drop target; a click anywhere on it chooses a file too (the
          button inside is the way for the keyboard and a screen reader). */}
      <div
        data-slot="file-drop-zone"
        data-dragging={dragging ? "" : undefined}
        data-invalid={shown ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
        onDragEnter={enter}
        onDragOver={over}
        onDragLeave={leave}
        onDrop={drop}
        onClick={() => {
          if (!disabled) input.current?.click();
        }}
        className={cn(
          "group/drop flex w-full min-w-0 cursor-pointer flex-col items-center gap-1 rounded-card border border-dashed border-line-strong bg-surface px-5 py-6 text-center",
          "transition-[background-color,border-color] duration-fast ease-standard",
          "hover:border-ink-faint hover:bg-subtle",
          "data-invalid:border-bad",
          "data-dragging:border-solid data-dragging:border-ink data-dragging:bg-subtle",
          // Disabled: the words stay readable (muted, 4.5:1), the rest fades.
          "data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:hover:border-line data-disabled:hover:bg-surface",
        )}
      >
        <span
          aria-hidden="true"
          className="mb-2 flex size-10 items-center justify-center rounded-full bg-fill text-ink-muted transition-[background-color,color] duration-fast ease-standard group-data-disabled/drop:opacity-45 group-data-dragging/drop:bg-ink group-data-dragging/drop:text-on-ink"
        >
          <Icon name="upload" size={18} />
        </span>
        <span
          id={labelId}
          className="max-w-full text-sm leading-5 font-semibold break-words hyphens-auto [hyphenate-limit-chars:8_4_4] text-ink group-data-disabled/drop:text-ink-muted"
        >
          {label}
        </span>
        {description ? (
          <span
            id={descriptionId}
            className="max-w-full text-xs leading-4 break-words hyphens-auto [hyphenate-limit-chars:8_4_4] text-ink-muted"
          >
            {description}
          </span>
        ) : null}
        {/* Named by the label and its own words, so the name holds what it
            shows (WCAG 2.5.3); its click reaches the zone's. */}
        <button
          type="button"
          {...native}
          data-slot="file-drop-button"
          aria-labelledby={`${labelId} ${buttonId}`}
          aria-describedby={describedBy || undefined}
          disabled={disabled}
          className={buttonClassName({
            variant: "secondary",
            size: "small",
            className: "mt-3",
          })}
        >
          <span id={buttonId} className="min-w-0 truncate">
            {buttonLabel}
          </span>
        </button>
      </div>
      {/* Always in the tree, so an error that comes later is announced. */}
      <p
        id={errorId}
        data-slot="file-drop-error"
        aria-live="polite"
        className={`${FIELD_ERROR} empty:absolute`}
      >
        {shown ? <FieldErrorText error={shown} /> : null}
      </p>
      <input
        ref={input}
        type="file"
        accept={accept.join(",")}
        hidden
        tabIndex={-1}
        disabled={disabled}
        onChange={chosen}
      />
    </div>
  );
}
