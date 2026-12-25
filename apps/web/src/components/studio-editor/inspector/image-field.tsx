"use client";

import { Button } from "@netrics/ui/components/button";
import { FieldLabel } from "@netrics/ui/components/field";
import { FileDrop } from "@netrics/ui/components/file-drop";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Truncate } from "@netrics/ui/components/truncate";
import {
  useId,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from "react";

import { IMAGE_CONTENT_TYPES, IMAGE_MAX_BYTES } from "@netrics/contracts";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

import { useStudioModelContext } from "../context/studio-model";
import type { PickableImage } from "../studio-types";
import {
  sourceKey,
  useAppIcon,
  useImageDelete,
  useImageUpload,
} from "./use-image-upload";

/** A choice besides the images, such as "Dashboard's logo" for null. */
type ImageOption = { label: string; value: "dashboard" };

/*
 * An image setting of the inspector (spec "Layers", "Choose image"; web
 * UI redesign, stage 5, Task 13): the chosen image with its name and size,
 * "Change" (the Choose image flyout) and "Remove". An id the library does
 * not hold (deleted elsewhere) shows as unavailable, never blank, and can
 * be removed (Review Focus 5). With `option`, null is that choice (a
 * slide's logo: the dashboard's); with `allowNone`, null is "None".
 *
 * The flyout: a FileDrop (one file, checked before it is sent), the app
 * icons the Studio can fetch (#226), and the library as tiles, each with
 * Delete (asked; refused while the draft uses it). An upload or an icon
 * is chosen only while the inspector still edits what it was started for
 * (`useImageUpload`, `useAppIcon`: #1022, #1035).
 */
export function ImageField({
  label,
  value,
  onChange,
  allowNone = false,
  option,
}: {
  label: string;
  value: string | null;
  onChange(id: string | null): void;
  /** Null is a choice ("None"): Remove is offered. */
  allowNone?: boolean;
  /** Null is this choice, offered first in the flyout. */
  option?: ImageOption;
}): ReactElement {
  const t = useT("studio.images");
  const labelId = useId();
  const { pickable, widget, slide } = useStudioModelContext();
  const [open, setOpen] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  const current =
    value === null
      ? null
      : (pickable.find((image) => image.id === value) ?? null);
  const unavailable = value !== null && current === null;
  // What the field edits: an upload for it lands only while it still does.
  const target = widget?.id ?? slide?.id ?? "";
  const removable = value !== null && (allowNone || option || unavailable);
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <FieldLabel id={labelId} label={label} />
      <div className="flex min-w-0 items-center gap-3 rounded-control border border-line bg-surface p-2">
        <Thumbnail image={current} unavailable={unavailable} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 text-sm font-[560] text-ink">
            <Truncate>
              {current
                ? current.name || t("untitled")
                : unavailable
                  ? t("unavailable")
                  : (option?.label ?? t("none"))}
            </Truncate>
          </span>
          {current ? (
            <span className="text-[13px] text-ink-muted tabular-nums">
              {t("size", { width: current.width, height: current.height })}
            </span>
          ) : unavailable ? (
            <span className="text-[13px] text-warn-ink">
              {t("unavailableHelp")}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          ref={change}
          variant="secondary"
          size="small"
          onClick={() => setOpen(true)}
        >
          {t("change")}
        </Button>
        {removable ? (
          <Button variant="ghost" size="small" onClick={() => onChange(null)}>
            {t("remove")}
          </Button>
        ) : null}
      </div>
      {open ? (
        <ChooseImage
          label={label}
          value={value}
          target={target}
          option={option}
          returnFocusTo={change}
          onChoose={(id) => {
            onChange(id);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** The chosen image's thumbnail, the unavailable mark, or an empty box. */
function Thumbnail({
  image,
  unavailable,
}: {
  image: PickableImage | null;
  unavailable: boolean;
}) {
  if (image)
    return (
      <img
        src={image.url}
        alt=""
        width={48}
        height={48}
        className="size-12 shrink-0 rounded-small bg-fill object-contain"
      />
    );
  return (
    <span
      aria-hidden="true"
      className={
        unavailable
          ? "flex size-12 shrink-0 items-center justify-center rounded-small bg-warn-tint text-warn-ink"
          : "flex size-12 shrink-0 items-center justify-center rounded-small bg-fill text-ink-muted"
      }
    >
      <Icon name={unavailable ? "warning" : "image"} size={20} />
    </span>
  );
}

/**
 * "Choose image" (spec "Layers"): a flyout over the Studio. Choosing a
 * tile, an uploaded file or an app icon sets it and closes the flyout.
 */
function ChooseImage({
  label,
  value,
  target,
  option,
  returnFocusTo,
  onChoose,
  onClose,
}: {
  label: string;
  value: string | null;
  target: string;
  option: ImageOption | undefined;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
  onChoose(id: string | null): void;
  onClose(): void;
}) {
  const t = useT("studio.images");
  const common = useT("common");
  const notify = useNotify();
  const { pickable, onUploadImage, onDeleteImage, imagesInUse } =
    useStudioModelContext();
  const { problem, uploading, targets, onFile } = useImageUpload({
    target,
    onChange: (id) => {
      if (!id) return;
      notify({ kind: "success", title: t("uploaded") });
      onChoose(id);
    },
    onUpload: onUploadImage,
  });
  const icons = useAppIcon({
    onChange: (id) => onChoose(id),
    liveness: () => targets.isCurrent(target),
  });
  const removal = useImageDelete(onDeleteImage);
  const ids = useId();
  return (
    <GuardedFlyout
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("chooseTitle")}
      description={t("chooseDescription", { label })}
      closeLabel={common("close")}
      returnFocusTo={returnFocusTo}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {common("cancel")}
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <FileDrop
            label={t("drop")}
            description={t("dropHint")}
            buttonLabel={t("chooseFile")}
            accept={IMAGE_CONTENT_TYPES}
            maxBytes={IMAGE_MAX_BYTES}
            onFiles={(files) => void onFile(files[0])}
            {...(problem ? { error: problem } : {})}
            disabled={uploading}
            labels={{ wrongType: t("wrongType"), tooLarge: t("tooLarge") }}
          />
          {uploading ? (
            <p role="status" className="m-0 text-[13px] text-ink-muted">
              {t("uploading")}
            </p>
          ) : null}
        </div>
        {icons.icons.sources.length > 0 ? (
          <section
            aria-labelledby={`${ids}icons`}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3
              id={`${ids}icons`}
              className="m-0 text-sm font-semibold text-ink"
            >
              {t("appIcons")}
            </h3>
            <div className="flex min-w-0 flex-wrap gap-2">
              {icons.icons.sources.map((source) => (
                <Button
                  key={sourceKey(source)}
                  variant="secondary"
                  size="small"
                  icon="image"
                  disabled={icons.busy}
                  onClick={() => icons.applyIcon(source)}
                >
                  {source.name}
                </Button>
              ))}
            </div>
            {icons.busy ? (
              <p role="status" className="m-0 text-[13px] text-ink-muted">
                {t("fetching")}
              </p>
            ) : null}
            {icons.problem ? (
              <p role="alert" className="m-0 text-[13px] text-bad">
                {icons.problem}
              </p>
            ) : null}
          </section>
        ) : null}
        <section
          aria-labelledby={`${ids}library`}
          className="flex min-w-0 flex-col gap-2"
        >
          <h3
            id={`${ids}library`}
            className="m-0 text-sm font-semibold text-ink"
          >
            {t("libraryTitle")}
          </h3>
          {pickable.length === 0 && !option ? (
            <p className="m-0 text-[13px] text-ink-muted">
              {t("libraryEmpty")}
            </p>
          ) : null}
          <ul className="m-0 grid min-w-0 list-none grid-cols-2 gap-3 p-0">
            {option ? (
              <li className="min-w-0">
                <Tile
                  name={option.label}
                  detail={null}
                  selected={value === null}
                  onChoose={() => onChoose(null)}
                />
              </li>
            ) : null}
            {pickable.map((image) => {
              const name = image.name || t("untitled");
              const used = imagesInUse.has(image.id);
              return (
                <li key={image.id} className="relative min-w-0">
                  <Tile
                    name={name}
                    image={image}
                    detail={t("size", {
                      width: image.width,
                      height: image.height,
                    })}
                    selected={image.id === value}
                    onChoose={() => onChoose(image.id)}
                  />
                  <div className="absolute top-1 right-1">
                    <IconButton
                      icon="trash"
                      variant="surface"
                      label={t("deleteNamed", { name })}
                      disabled={used || removal.busy !== null}
                      {...(used
                        ? { disabledReason: t("usedOnDashboard") }
                        : {})}
                      onClick={() => void removal.remove(image.id, name)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {removal.problem ? (
            <p role="alert" className="m-0 text-[13px] text-bad">
              {removal.problem}
            </p>
          ) : null}
        </section>
      </div>
      {removal.confirmation.dialog}
    </GuardedFlyout>
  );
}

/** A library tile: a button that chooses it, selected when it is the value. */
function Tile({
  name,
  image,
  detail,
  selected,
  onChoose,
}: {
  name: string;
  image?: PickableImage;
  detail: string | null;
  selected: boolean;
  onChoose(): void;
}) {
  const t = useT("studio.images");
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t("useImage", { name })}
      onClick={onChoose}
      className={
        selected
          ? "flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-control bg-surface p-2 text-start ring-2 ring-ink outline-none focus-visible:focus-ring"
          : "flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-control bg-surface p-2 text-start ring-1 ring-line outline-none hover:bg-background focus-visible:focus-ring"
      }
    >
      {image ? (
        <img
          src={image.url}
          alt=""
          className="aspect-square w-full rounded-small bg-fill object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex aspect-square w-full items-center justify-center rounded-small bg-fill text-ink-muted"
        >
          <Icon name="dashboard" size={20} />
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 text-[13px] font-[560] text-ink">
          <Truncate>{name}</Truncate>
        </span>
        {detail ? (
          <span className="text-xs text-ink-muted tabular-nums">{detail}</span>
        ) : null}
      </span>
    </button>
  );
}
