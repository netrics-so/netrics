import {
  DeviceFrame,
  type DeviceKind,
  type DeviceOrientation,
} from "@netrics/ui/components/device-frame";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  AddTileExamples,
  BarTitleExamples,
  ListRowExamples,
} from "./editor-parts-chrome";
import { FileDropStates } from "./editor-parts-examples";

type DeviceKey =
  | "tv"
  | "tvPortrait"
  | "monitor"
  | "monitorPortrait"
  | "tablet"
  | "tabletPortrait"
  | "phone"
  | "phoneLandscape";

/**
 * The devices of the Studio's previews, each with a placeholder screen
 * of its shape (CSS px), small enough for the narrowest phone's column (320 px). The ratio is
 * code, not a word. Phones and tablets round the screen's own corner, as
 * the Studio's screens do (60 % of the frame's corner).
 */
const DEVICES: {
  kind: DeviceKind;
  orientation: DeviceOrientation;
  key: DeviceKey;
  ratio: string;
  width: number;
  height: number;
}[] = [
  {
    kind: "tv",
    orientation: "landscape",
    key: "tv",
    ratio: "16:9",
    width: 240,
    height: 135,
  },
  {
    kind: "tv",
    orientation: "portrait",
    key: "tvPortrait",
    ratio: "9:16",
    width: 117,
    height: 208,
  },
  {
    kind: "monitor",
    orientation: "landscape",
    key: "monitor",
    ratio: "4:3",
    width: 224,
    height: 168,
  },
  {
    kind: "monitor",
    orientation: "portrait",
    key: "monitorPortrait",
    ratio: "3:4",
    width: 126,
    height: 168,
  },
  {
    kind: "tablet",
    orientation: "landscape",
    key: "tablet",
    ratio: "4:3",
    width: 208,
    height: 156,
  },
  {
    kind: "tablet",
    orientation: "portrait",
    key: "tabletPortrait",
    ratio: "3:4",
    width: 141,
    height: 188,
  },
  {
    kind: "phone",
    orientation: "portrait",
    key: "phone",
    ratio: "9:19.5",
    width: 112,
    height: 242,
  },
  {
    kind: "phone",
    orientation: "landscape",
    key: "phoneLandscape",
    ratio: "19.5:9",
    width: 220,
    height: 102,
  },
];

/** The screen's own corner: 60 % of the frame's (0.14 of the short side for a phone, 0.07 for a tablet). */
function screenRadius(kind: DeviceKind, short: number): number {
  if (kind === "phone") return Math.round(0.6 * 0.14 * short * 100) / 100;
  if (kind === "tablet") return Math.round(0.6 * 0.07 * short * 100) / 100;
  return 0;
}

/**
 * The Studio's parts in the package: FileDrop (idle, dragging over,
 * refused, disabled), DeviceFrame, each kind standing and turned, with
 * a placeholder screen in place of the Studio's real one, and its chrome:
 * the bar title, the add tiles and review mode's list rows.
 */
export async function EditorPartsSection() {
  const t = await getT("gallery.editorParts");
  return (
    <GallerySection name="editor-parts" heading={t("heading")}>
      <GalleryGroup label={t("fileDrop")}>
        <FileDropStates />
      </GalleryGroup>
      <GalleryGroup label={t("deviceFrame")}>
        <ul className="m-0 flex list-none flex-wrap items-end gap-x-10 gap-y-8 p-0">
          {DEVICES.map((device) => (
            <li key={device.key} className="flex max-w-full min-w-0">
              <DeviceFrame
                kind={device.kind}
                orientation={device.orientation}
                label={t(`devices.${device.key}`, { ratio: device.ratio })}
              >
                <div
                  aria-hidden="true"
                  className="flex items-center justify-center bg-surface font-mono text-xs text-ink-muted"
                  style={{
                    width: device.width,
                    height: device.height,
                    borderRadius: screenRadius(
                      device.kind,
                      Math.min(device.width, device.height),
                    ),
                  }}
                >
                  {device.ratio}
                </div>
              </DeviceFrame>
            </li>
          ))}
        </ul>
      </GalleryGroup>
      <GalleryGroup label={t("barTitle")}>
        <BarTitleExamples />
      </GalleryGroup>
      <GalleryGroup label={t("addTile")}>
        <AddTileExamples />
      </GalleryGroup>
      <GalleryGroup label={t("listRow")}>
        <ListRowExamples />
      </GalleryGroup>
    </GallerySection>
  );
}
