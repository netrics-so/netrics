"use client";

import { Button } from "@netrics/ui/components/button";
import { FieldLabel } from "@netrics/ui/components/field";
import { FileDrop } from "@netrics/ui/components/file-drop";
import { Icon } from "@netrics/ui/components/icon";
import { CardGrid } from "@netrics/ui/components/card-grid";
import { IconButton } from "@netrics/ui/components/icon-button";
import { MediaCard } from "@netrics/ui/components/media-card";
import { Truncate } from "@netrics/ui/components/truncate";
import {
  useEffect,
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
  required = false,
  option,
}: {
  label: string;
  value: string | null;
  onChange(id: string | null): void;
  /** Null is a choice ("None"): Remove is offered. */
  allowNone?: boolean;
  /**
   * An image is needed (an image widget): never Remove, also not for an
   * image gone from the library, which Change replaces.
   */
  required?: boolean;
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
  const removable =
    value !== null && !required && (allowNone || option || unavailable);
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <FieldLabel id={labelId} label={label} />
      <div className="flex min-w-0 items-center gap-3">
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
          // "Change, Background": two image fields on one tab.
          aria-describedby={labelId}
          onClick={() => setOpen(true)}
        >
          {t("change")}
        </Button>
        {removable ? (
          <Button
            variant="ghost"
            size="small"
            aria-describedby={labelId}
            onClick={() => {
              onChange(null);
              // Remove goes with what it removed: Change takes the focus.
              change.current?.focus();
            }}
          >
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
  // A refusal of the server (or the network) for the file sent, shown in
  // the drop field (spec "Layers": "the refusal as the drop's error").
  const [failure, setFailure] = useState<string | null>(null);
  const { problem, uploading, targets, onFile } = useImageUpload({
    target,
    onChange: (id) => {
      if (!id) return;
      notify({ kind: "success", title: t("uploaded") });
      onChoose(id);
    },
    onUpload: (file) => onUploadImage(file, setFailure),
  });
  const icons = useAppIcon({
    onChange: (id) => onChoose(id),
    liveness: () => targets.isCurrent(target),
  });
  const removal = useImageDelete(onDeleteImage);
  const ids = useId();
  // A deleted tile hands the focus on: to the tile now at its place (or
  // the last), else to the drop field's button.
  const removing = useRef<{ id: string; index: number } | null>(null);
  useEffect(() => {
    const gone = removing.current;
    if (!gone || pickable.some((image) => image.id === gone.id)) return;
    removing.current = null;
    const next = pickable[Math.min(gone.index, pickable.length - 1)];
    document
      .getElementById(next ? `${ids}tile-${next.id}` : `${ids}drop`)
      ?.focus();
  }, [pickable, ids]);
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
            onFiles={(files) => {
              setFailure(null);
              void onFile(files[0]);
            }}
            {...(failure || problem ? { error: failure ?? problem! } : {})}
            disabled={uploading}
            labels={{ wrongType: t("wrongType"), tooLarge: t("tooLarge") }}
            id={`${ids}drop`}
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
          ) : (
            <CardGrid
              label={t("libraryTitle")}
              minColumnWidth="xsmall"
              data-testid="choose-image-library"
            >
              {[
                ...(option
                  ? [
                      <MediaCard
                        key="option"
                        media={<Placeholder />}
                        title={option.label}
                        selected={value === null}
                        render={
                          <button
                            type="button"
                            aria-pressed={value === null}
                            onClick={() => onChoose(null)}
                          />
                        }
                        headingLevel={4}
                      />,
                    ]
                  : []),
                ...pickable.map((image, index) => {
                  const name = image.name || t("untitled");
                  const used = imagesInUse.has(image.id);
                  return (
                    <MediaCard
                      key={image.id}
                      media={
                        <img
                          src={image.url}
                          alt=""
                          className="aspect-square w-full rounded-small bg-fill object-contain"
                        />
                      }
                      title={name}
                      description={t("size", {
                        width: image.width,
                        height: image.height,
                      })}
                      selected={image.id === value}
                      render={
                        <button
                          type="button"
                          id={`${ids}tile-${image.id}`}
                          aria-pressed={image.id === value}
                          onClick={() => onChoose(image.id)}
                        />
                      }
                      footer={
                        <IconButton
                          icon="trash"
                          variant="ghost"
                          label={t("deleteNamed", { name })}
                          disabled={used || removal.busy !== null}
                          {...(used
                            ? { disabledReason: t("usedOnDashboard") }
                            : {})}
                          onClick={() => {
                            removing.current = { id: image.id, index };
                            void removal.remove(image.id, name);
                          }}
                        />
                      }
                      headingLevel={4}
                    />
                  );
                }),
              ]}
            </CardGrid>
          )}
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

/** The picture of a choice that is not an image ("Dashboard's logo"). */
function Placeholder() {
  return (
    <span
      aria-hidden="true"
      className="flex aspect-square w-full items-center justify-center rounded-small bg-fill text-ink-muted"
    >
      <Icon name="dashboard" size={20} />
    </span>
  );
}
