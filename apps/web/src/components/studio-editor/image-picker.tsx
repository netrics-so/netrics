"use client";
import { useState, type DragEvent } from "react";
import { IMAGE_CONTENT_TYPES } from "@netrics/contracts";
import { useT } from "@/lib/i18n/client";
import {
  sourceKey,
  useAppIcon,
  useImageDelete,
  useImageUpload,
} from "./inspector/use-image-upload";
import type { PickableImage } from "./studio-types";

/** Picks an app and uses its icon; hidden when there is none to offer. */
function AppIconChooser({
  id,
  onChange,
  disabled,
  liveness,
}: {
  id: string;
  onChange: (imageId: string) => void;
  disabled: boolean;
  /** Whether a fetch started now may still choose its icon later. */
  liveness: () => () => boolean;
}) {
  const t = useT("studio.images");
  const { icons, choice, setChoice, busy, problem, setProblem, applyIcon } =
    useAppIcon({ onChange, liveness });
  if (icons.sources.length === 0) return null;
  const several =
    new Set(icons.sources.map((source) => source.connectionId)).size > 1;
  const chosen = icons.sources.find((source) => sourceKey(source) === choice);
  return (
    <div className="image-picker-icon">
      <label htmlFor={`${id}-icon`} className="visually-hidden">
        {t("appIcon")}
      </label>
      <select
        id={`${id}-icon`}
        value={choice}
        disabled={disabled || busy}
        onChange={(event) => {
          setChoice(event.target.value);
          setProblem(null);
        }}
      >
        <option value="">{t("appIconChoose")}</option>
        {icons.sources.map((source) => (
          <option key={sourceKey(source)} value={sourceKey(source)}>
            {source.name}
            {several ? ` (${source.connectionName})` : ""}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!chosen || disabled || busy}
        onClick={() => {
          if (!chosen) return;
          applyIcon(chosen);
        }}
      >
        {busy ? t("fetching") : t("useAppIcon")}
      </button>
      {problem ? (
        <span className="error" role="alert">
          {problem}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Picks one of the workspace's images (logo, slide background, image
 * widget), with a preview, and uploads a new one in place when `onUpload`
 * is given. `onUpload` resolves to the new image's id, or null after an
 * error it reports itself.
 */
export function ImagePicker({
  id,
  label,
  noneLabel,
  images,
  value,
  onChange,
  onUpload,
  target = id,
}: {
  id: string;
  /**
   * What it edits (a widget's or a slide's id): an upload or icon that
   * answers after another target is shown, or the picker is gone, is not
   * chosen (#1022). Default: the picker's id.
   */
  target?: string;
  label: string;
  /** Offered as the empty choice; without it an image is required. */
  noneLabel?: string;
  images: PickableImage[];
  value: string | null;
  onChange: (imageId: string | null) => void;
  onUpload?: (file: File) => Promise<string | null>;
}) {
  const t = useT("studio.images");
  const { problem, uploading, targets, onFile } = useImageUpload({
    target,
    onChange,
    ...(onUpload ? { onUpload } : {}),
  });
  const current = images.find((image) => image.id === value) ?? null;

  const [dragging, setDragging] = useState(false);

  return (
    <div className="field image-picker">
      <label htmlFor={id}>{label}</label>
      <div className="image-picker-row">
        {current ? (
          <img
            className="image-picker-preview"
            src={current.url}
            alt=""
            width={current.width}
            height={current.height}
          />
        ) : null}
        <select
          id={id}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
        >
          {noneLabel !== undefined || !current ? (
            <option value="">{noneLabel ?? t("choose")}</option>
          ) : null}
          {images.map((image) => (
            <option key={image.id} value={image.id}>
              {t("option", {
                name: image.name || t("untitled"),
                width: image.width,
                height: image.height,
              })}
            </option>
          ))}
        </select>
      </div>
      {onUpload ? (
        <AppIconChooser
          id={id}
          onChange={onChange}
          disabled={uploading}
          liveness={() => targets.isCurrent(target)}
        />
      ) : null}
      {onUpload ? (
        <div
          className={
            dragging
              ? "image-picker-upload image-picker-upload--drop"
              : "image-picker-upload"
          }
          onDragOver={(event: DragEvent<HTMLDivElement>) => {
            if (uploading) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event: DragEvent<HTMLDivElement>) => {
            event.preventDefault();
            setDragging(false);
            if (!uploading) void onFile(event.dataTransfer.files[0]);
          }}
        >
          <label htmlFor={`${id}-file`}>
            {t("upload")} <span className="help">{t("uploadHint")}</span>
          </label>
          <input
            id={`${id}-file`}
            type="file"
            accept={IMAGE_CONTENT_TYPES.join(",")}
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onFile(file);
            }}
          />
          {uploading ? (
            <p className="help" role="status">
              {t("uploading")}
            </p>
          ) : null}
        </div>
      ) : null}
      {problem ? (
        <p className="error" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The workspace's images with a delete button for each one this draft
 * does not use. The server refuses images a saved dashboard still uses
 * (409 image_in_use, with their names), so a delete is always safe.
 */
export function ImageLibrary({
  images,
  inUse,
  onDelete,
}: {
  images: PickableImage[];
  /** Images the draft uses (logo, backgrounds, image widgets). */
  inUse: ReadonlySet<string>;
  /** Resolves to null when deleted, else why not. */
  onDelete: (imageId: string) => Promise<string | null>;
}) {
  const t = useT("studio.images");
  const common = useT("common");
  const { confirmation, busy, problem, remove } = useImageDelete(onDelete);
  if (images.length === 0) return null;
  return (
    <details className="image-library">
      <summary>{t("library", { count: images.length })}</summary>
      <ul>
        {images.map((image) => {
          const used = inUse.has(image.id);
          const name = image.name || t("untitled");
          return (
            <li key={image.id}>
              <img src={image.url} alt="" width={48} height={48} />
              <span>
                {name}
                <span className="help">
                  {" "}
                  {image.width} × {image.height}
                  {used ? ` · ${t("usedHere")}` : ""}
                </span>
              </span>
              <button
                type="button"
                className="danger"
                disabled={used || busy !== null}
                title={used ? t("usedByDashboard") : undefined}
                aria-label={t("deleteNamed", { name })}
                onClick={() => void remove(image.id, name)}
              >
                {busy === image.id ? common("deleting") : common("delete")}
              </button>
            </li>
          );
        })}
      </ul>
      {problem ? (
        <p className="error" role="alert">
          {problem}
        </p>
      ) : null}
      {confirmation.dialog}
    </details>
  );
}
