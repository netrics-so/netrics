import type { NativeAttributes } from "#lib/native";

export type RatioGlyphProps = (
  | {
      /** Width over height: 16 / 9, 9 / 16, 4 / 3, 3 / 4, 21 / 9, 1. */
      aspectRatio: number;
      scroll?: undefined;
    }
  | {
      /** The scroll view: a tall page with a downward arrow, no ratio. */
      scroll: true;
      aspectRatio?: undefined;
    }
) & {
  /**
   * Names the glyph ("16:9") when nothing next to it does. Without it the
   * glyph is decorative (aria-hidden): the CardOption or row it sits in
   * says the format in words.
   */
  label?: string;
} & NativeAttributes;

/** The glyph's box and the room its outline may take inside it. */
const BOX = 24;
const ROOM = 20;
const STROKE = 1.75;
/** The scroll view's page: half as wide as tall. */
const SCROLL_RATIO = 1 / 2;

const round = (n: number) => Number(n.toFixed(3));

/**
 * A screen format as a shape: a rounded outline of `aspectRatio` in the
 * current text colour, centred in a 20 px box (as Icon at size 20, for a
 * CardOption's `icon`). Its longer side fills the box, so 16:9 and 9:16
 * (4:3 and 3:4) are the same rectangle turned; the corners stay small on
 * a flat shape (21:9 is no capsule). `scroll` draws the scroll view: a
 * tall page with a downward arrow. A ratio that is not a positive number
 * draws a square. Decorative unless it has a `label`. A server component.
 */
export function RatioGlyph({
  aspectRatio,
  scroll,
  label,
  ...native
}: RatioGlyphProps) {
  const ratio = scroll
    ? SCROLL_RATIO
    : aspectRatio !== undefined &&
        Number.isFinite(aspectRatio) &&
        aspectRatio > 0
      ? aspectRatio
      : 1;
  // The stroke is centred on the outline: keep all of it inside the box.
  const room = ROOM - STROKE;
  const width = ratio >= 1 ? room : room * ratio;
  const height = ratio >= 1 ? room / ratio : room;
  const radius = Math.min(scroll ? 3 : 2, Math.min(width, height) / 4);
  return (
    <svg
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true })}
      {...native}
      data-slot="ratio-glyph"
      data-scroll={scroll ? "" : undefined}
      viewBox={`0 0 ${BOX} ${BOX}`}
      width={20}
      height={20}
      className="shrink-0"
    >
      <rect
        x={round((BOX - width) / 2)}
        y={round((BOX - height) / 2)}
        width={round(width)}
        height={round(height)}
        rx={round(radius)}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {scroll ? (
        <path
          d="M12 8.5v7M9.25 12.75 12 15.5l2.75-2.75"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
}
